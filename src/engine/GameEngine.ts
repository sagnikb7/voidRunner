import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SimulationClock } from './Simulation';
import { CONFIG } from './constants';
import { Upgrades } from './PersistenceService';
import { TerrainManager } from './TerrainManager';
import { ShipController } from './ShipController';
import { PlasmaRechargerManager } from './PlasmaRecharger';
import { LightingManager } from './LightingManager';
import { SkyManager } from './SkyManager';
import { createWorld, WorldProfile } from './WorldProfile';

export interface GameStats {
  health: number;
  maxHealth: number;
  fuel: number;
  maxFuel: number;
  points: number;
  speed: number;
  alt: number;
  dist: number;
  warning: string;
  isCrashing: boolean;
  statusMessage: string;
  clearance: number;
  boosting: boolean;
}

/**
 * GameEngine: The central orchestrator of the flight simulator.
 * 
 * This class manages the entire Three.js lifecycle, including:
 * - Scene setup (Lighting, Fog, Camera)
 * - Sub-system initialization (Terrain, Ship, Plasma, Music)
 * - Game state management (Fuel, Score, Health, Collisions)
 * - Visual effects (Particles, Speed lines, Stars, Post-processing)
 * - The core animation loop
 */
export class GameEngine {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private clock: THREE.Clock;
  private bloomPass: UnrealBloomPass;
  private terrain: TerrainManager;
  private ship: ShipController;
  private sky: SkyManager;
  private lighting: LightingManager;
  private plasmaManager: PlasmaRechargerManager;

  // Ship glow materials cache for plasma charge effect
  private shipOriginalMaterials: Map<THREE.Mesh, THREE.Material> = new Map();

  // Particles: Used for fuel/plasma collection effects
  private particles: THREE.Points;
  private particlePositions: Float32Array;
  private particleActive: boolean[] = [];

  // Speed lines: Visual feedback for high-speed motion
  private speedLines: THREE.Points;
  private speedLinePositions: Float32Array;
  private speedLineVelocities: Float32Array;

  // Gameplay State
  private upgrades: Upgrades;
  private maxHealth: number;
  private fuelDrainRate: number;
  private health: number;
  private fuel = CONFIG.fuel.max;
  public points = 0;
  private isGameOver = false;
  private isCrashing = false;
  private crashReason = "";
  private crashTimer = 0;
  private shakeTimer = 0;
  private distance = 0;
  private previousPosition = new THREE.Vector3();
  private simulation = new SimulationClock();
  private statsTimer = 0;
  private aimPoint = new THREE.Vector3();
  private collisionPoint = new THREE.Vector3();
  private paused = false;
  private outputPass = new OutputPass();

  // Altitude Guardrails: Logic for high-altitude penalties
  private altWarning = "";
  private altGameOverTimer = 0;

  // Status message: Transient UI notifications (e.g. "+35 PLASMA")
  private statusMessage = "";
  private statusMessageTimer = 0;


  // Cached per-frame vectors — allocated once, mutated each frame to avoid GC pressure
  private _fwd          = new THREE.Vector3(); // ship look-ahead direction
  private _lookAheadPos = new THREE.Vector3(); // ship position + look-ahead
  private _idealCamPos  = new THREE.Vector3(); // target camera position
  private _shipUpVec    = new THREE.Vector3(); // ship local up for camera roll
  private _camLookAt    = new THREE.Vector3(); // camera lookAt target
  private _glowColor    = new THREE.Color(0x66ccff); // constant ship glow emissive

  // Cached terrain height at ship position — computed once per frame, reused by checkCollisions
  private _terrainHeightAtShip = 0;

  public onBiomeChange?: (name: string) => void;
  public onUpdateStats?: (stats: GameStats) => void;
  public onGameOver?: (reason: string) => void;
  public onAim?: (x: number, y: number, visible: boolean) => void;

  constructor(container: HTMLElement, upgrades: Upgrades, public readonly world: WorldProfile = createWorld()) {
    this.upgrades = upgrades;
    this.maxHealth = CONFIG.health.max + (this.upgrades.maxHealth * CONFIG.health.upgradeBonus);
    this.fuelDrainRate = CONFIG.fuel.drainRate * (1 - (this.upgrades.fuelEfficiency * CONFIG.fuel.upgradeEfficiency));
    this.health = this.maxHealth;

    const { camera, visuals, terrain } = CONFIG;

    // 1. Core Rendering Setup
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(camera.fov, window.innerWidth / window.innerHeight, camera.near, camera.far);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, camera.pixelRatioCap));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    // 2. Atmospheric & Environmental Effects
    const fog = new THREE.FogExp2(world.sky.horizon, world.sky.hazeDensity);
    this.scene.fog = fog;
    this.renderer.setClearColor(0x000002);

    // 3. Lighting + System Managers
    this.lighting = new LightingManager(this.scene, world);
    this.terrain = new TerrainManager(world);
    this.terrain.onBiomeChange = (name) => this.onBiomeChange?.(name);

    this.plasmaManager = new PlasmaRechargerManager(
      this.scene,
      (x, z) => this.terrain.getHeight(x, z)
    );

    this.ship = new ShipController(this.upgrades);
    this.scene.add(this.ship.group);

    // 4. Initial Spawn Positioning
    const spawnTerrainY = this.terrain.getHeight(0, 0) + terrain.groupYOffset;
    const { spawnClearance, spawnMinY, spawnMaxY } = CONFIG.altitude;
    this.ship.group.position.y = THREE.MathUtils.clamp(spawnTerrainY + spawnClearance, spawnMinY, spawnMaxY);
    this.camera.position.copy(CONFIG.cameraOffset).add(this.ship.group.position);
    this.camera.lookAt(this.ship.group.position);
    this.terrain.update(this.ship.group.position, this.scene, 0);

    // 5. Background Visuals
    this.sky = new SkyManager(this.scene, world);
    this.sky.update(this.camera.position, 0);

    // 6. Particle System Initialization
    const particleCfg = visuals.particles;
    const pCount = particleCfg.count;
    const pGeo = new THREE.BufferGeometry();
    this.particlePositions = new Float32Array(pCount * 3);
    for(let i=0; i<pCount; i++) {
        this.particlePositions[i*3] = 0;
        this.particlePositions[i*3+1] = -1000;
        this.particlePositions[i*3+2] = 0;
        this.particleActive.push(false);
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0x00ffff, size: particleCfg.size, transparent: true, opacity: particleCfg.opacity, blending: THREE.AdditiveBlending }));
    this.scene.add(this.particles);

    this.clock = new THREE.Clock();

    // 7. Post-Processing Pipeline
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    const bloomCfg = visuals.bloom;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      bloomCfg.baseStrength,
      bloomCfg.radius,
      bloomCfg.threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // 8. Motion FX: Speed lines for high-speed flight
    const slCfg = visuals.speedLines;
    const speedLineCount = slCfg.count;
    const speedGeo = new THREE.BufferGeometry();
    this.speedLinePositions = new Float32Array(speedLineCount * 3);
    this.speedLineVelocities = new Float32Array(speedLineCount * 3);

    for(let i = 0; i < speedLineCount; i++) {
      this.speedLinePositions[i * 3] = 0;
      this.speedLinePositions[i * 3 + 1] = -1000;
      this.speedLinePositions[i * 3 + 2] = 0;
      this.speedLineVelocities[i * 3] = (Math.random() - 0.5) * 2;
      this.speedLineVelocities[i * 3 + 1] = (Math.random() - 0.5) * 2;
      this.speedLineVelocities[i * 3 + 2] = Math.random() * -5 - 5;
    }

    speedGeo.setAttribute('position', new THREE.BufferAttribute(this.speedLinePositions, 3));
    this.speedLines = new THREE.Points(
      speedGeo,
      new THREE.PointsMaterial({
        color: 0x00ffff,
        size: slCfg.size,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending
      })
    );
    this.scene.add(this.speedLines);

    window.addEventListener('resize', this.onResizeBound);
  }


  /**
   * Spawns "collection" particles when the ship gathers plasma.
   * Particles fly from a spawn radius toward the ship.
   */
  private triggerFuelEffect(pos: THREE.Vector3) {
    const particleCfg = CONFIG.visuals.particles;
    let activated = 0;
    for(let i=0; i<this.particleActive.length && activated < particleCfg.activateCount; i++) {
        if(!this.particleActive[i]) {
            this.particleActive[i] = true;
            const angle = Math.random() * Math.PI * 2;
            const dist = particleCfg.minSpawnRadius + Math.random() * (particleCfg.maxSpawnRadius - particleCfg.minSpawnRadius);
            this.particlePositions[i*3] = pos.x + Math.cos(angle) * dist;
            this.particlePositions[i*3+1] = pos.y + (Math.random() - 0.5) * particleCfg.heightSpread;
            this.particlePositions[i*3+2] = pos.z + Math.sin(angle) * dist;
            activated++;
        }
    }
  }

  /**
   * Manages the visual emissive glow of the ship during plasma recharge.
   */
  private updateShipGlow() {
    const glowTimer = this.plasmaManager.shipGlowTimer;
    const glowCfg = CONFIG.visuals.shipGlow;
    if (glowTimer > 0) {
      if (this.shipOriginalMaterials.size === 0) {
        this.ship.group.traverse(obj => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
            this.shipOriginalMaterials.set(obj, obj.material.clone());
          }
        });
      }
      const intensity = glowTimer * glowCfg.intensityMultiplier;
      this.ship.group.traverse(obj => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material.emissive.copy(this._glowColor);
          obj.material.emissiveIntensity = intensity;
        }
      });
    } else if (this.shipOriginalMaterials.size > 0) {
      this.shipOriginalMaterials.forEach((origMat, mesh) => {
        if (mesh.material instanceof THREE.MeshStandardMaterial) {
          mesh.material.emissive.copy((origMat as THREE.MeshStandardMaterial).emissive);
          mesh.material.emissiveIntensity = (origMat as THREE.MeshStandardMaterial).emissiveIntensity;
        }
      });
      this.shipOriginalMaterials.forEach(material => material.dispose());
      this.shipOriginalMaterials.clear();
    }
  }

  /**
   * Animates active collection particles toward the ship.
   */
  private updateParticles() {
    const particleCfg = CONFIG.visuals.particles;
    const attr = this.particles.geometry.attributes.position as THREE.BufferAttribute;
    const target = this.ship.group.position;
    for(let i=0; i<this.particleActive.length; i++) {
        if(this.particleActive[i]) {
            const px = attr.getX(i);
            const py = attr.getY(i);
            const pz = attr.getZ(i);
            attr.setX(i, px + (target.x - px) * particleCfg.lerp);
            attr.setY(i, py + (target.y - py) * particleCfg.lerp);
            attr.setZ(i, pz + (target.z - pz) * particleCfg.lerp);
            if(Math.abs(target.x - px) < particleCfg.collectionThreshold && Math.abs(target.y - py) < particleCfg.collectionThreshold && Math.abs(target.z - pz) < particleCfg.collectionThreshold) {
                this.particleActive[i] = false;
                attr.setY(i, -1000);
            }
        }
    }
    attr.needsUpdate = true;
  }

  /**
   * Updates speed lines based on current ship motion.
   * Higher motion intensity = more visible and faster lines.
   */
  private updateSpeedLines(motionIntensity: number) {
    const slCfg = CONFIG.visuals.speedLines;
    const attr = this.speedLines.geometry.attributes.position as THREE.BufferAttribute;
    const material = this.speedLines.material as THREE.PointsMaterial;

    material.opacity = THREE.MathUtils.lerp(material.opacity, motionIntensity * slCfg.maxOpacity, 0.1);

    if (material.opacity > 0.05) {
      const shipPos = this.ship.group.position;
      const shipForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.ship.group.quaternion);

      for (let i = 0; i < this.speedLinePositions.length / 3; i++) {
        const px = attr.getX(i);
        const py = attr.getY(i);
        const pz = attr.getZ(i);

        const newX = px + this.speedLineVelocities[i * 3] * motionIntensity;
        const newY = py + this.speedLineVelocities[i * 3 + 1] * motionIntensity;
        const newZ = pz + this.speedLineVelocities[i * 3 + 2] * motionIntensity * 2;

        const dist = Math.sqrt(
          Math.pow(newX - shipPos.x, 2) +
          Math.pow(newY - shipPos.y, 2) +
          Math.pow(newZ - shipPos.z, 2)
        );

        // Respawn line if it gets too far or behind the ship
        if (dist > slCfg.respawnDistance || newZ < shipPos.z - slCfg.zCullOffset) {
          const spreadX = (Math.random() - 0.5) * slCfg.spreadX;
          const spreadY = (Math.random() - 0.5) * slCfg.spreadY;
          const spreadZ = (Math.random() - 0.5) * slCfg.spreadZ;

          attr.setX(i, shipPos.x + shipForward.x * 20 + spreadX);
          attr.setY(i, shipPos.y + shipForward.y * 20 + spreadY);
          attr.setZ(i, shipPos.z + shipForward.z * 20 + spreadZ);
        } else {
          attr.setX(i, newX);
          attr.setY(i, newY);
          attr.setZ(i, newZ);
        }
      }

      attr.needsUpdate = true;
    }
  }

  /**
   * Basic AABB/Height check for terrain collision.
   */
  private checkCollisions() {
    // At maximum speed each fixed substep travels only 1.25 world units.
    for (const x of [0, -7.8, 7.8]) {
      this.collisionPoint.set(x, 0, 0).applyQuaternion(this.ship.group.quaternion).add(this.ship.group.position);
      const ground = this.terrain.getHeight(this.collisionPoint.x, this.collisionPoint.z) + CONFIG.terrain.groupYOffset;
      if (this.collisionPoint.y < ground + CONFIG.altitude.collisionOffset) {
        this.triggerDeath('CRASHED INTO TERRAIN');
        return;
      }
    }
  }

  /**
   * Initiates the game over sequence with a crash animation.
   */
  private triggerDeath(reason: string) {
    if (this.isGameOver || this.isCrashing) return;
    this.isCrashing = true;
    this.crashReason = reason;
    this.crashTimer = CONFIG.crash.timerDuration;
    this.shakeTimer = CONFIG.crash.shakeTimerInitial;

    this.ship.resetInputs();
  }

  // Bound resize handler — stored so the same reference can be removed in dispose()
  private onResizeBound = this.onResize.bind(this);

  private onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  /**
   * Tear down the entire engine: remove listeners, dispose all sub-systems,
   * free every geometry/material/texture, and release the WebGL context.
   * MUST be called when a game session ends — otherwise each new session leaks
   * a WebGL context (the browser kills the canvas after ~16) plus GPU memory.
   */
  public dispose() {
    window.removeEventListener('resize', this.onResizeBound);

    // Sub-systems own their own GPU resources + listeners
    this.ship.dispose();
    this.terrain.dispose(this.scene);
    this.plasmaManager.reset(); // disposes rechargers + resets difficulty counter

    // Background visual groups + particle systems
    const disposeGroup = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Points || obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            // Free any canvas/nebula textures bound to the material
            const map = (m as THREE.MeshBasicMaterial).map;
            if (map) map.dispose();
            m.dispose();
          });
        }
      });
    };
    this.sky.dispose();
    [this.particles, this.speedLines]
      .forEach((root) => { disposeGroup(root); this.scene.remove(root); });

    // Restore cached ship materials map (harmless if already empty)
    this.shipOriginalMaterials.forEach(material => material.dispose());
    this.shipOriginalMaterials.clear();
    this.lighting.dispose();

    // Post-processing + renderer + WebGL context
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.parentNode?.removeChild(this.renderer.domElement);
  }

  /**
   * The core game loop, called ~60 times per second.
   */
  public setPaused(paused: boolean) {
    this.paused = paused;
    this.ship.resetInputs();
    this.simulation.reset();
    this.clock.getDelta();
  }

  public animate() {
    const rawDt = this.clock.getDelta();
    if (this.paused) return;
    const dt = Math.min(rawDt, 0.1);
    const dtScale = dt * 60;

    if (this.isGameOver) {
      this.composer.render();
      return;
    }

    // --- 1. CRASH ANIMATION ---
    const crashCfg = CONFIG.crash;
    if (this.isCrashing) {
        this.crashTimer -= dt;
        this.shakeTimer = Math.max(this.shakeTimer, crashCfg.shakeMinimum);

        this.camera.rotation.z += crashCfg.cameraRollSpeed * dtScale;
        this.ship.group.position.y -= crashCfg.shipFallSpeed * dtScale;

        if (this.crashTimer <= 0) {
          this.isGameOver = true;
          this.onGameOver?.(this.crashReason);
          return;
        }
    }

    // --- 2. PROGRESSION & SCORING ---
    const dist2D = Math.sqrt(this.ship.group.position.x ** 2 + this.ship.group.position.z ** 2);
    const alt = this.ship.group.position.y - CONFIG.terrain.groupYOffset;

    // --- 3. PROXIMITY & ALTITUDE LOGIC ---
    // Ray-like "look ahead" for collision warnings
    this._fwd.set(0, 0, 10).applyQuaternion(this.ship.group.quaternion);
    this._lookAheadPos.copy(this.ship.group.position).add(this._fwd);
    // Cache ship terrain height — reused by checkCollisions() this frame (no second noise eval)
    this._terrainHeightAtShip = this.terrain.getHeight(this.ship.group.position.x, this.ship.group.position.z) + CONFIG.terrain.groupYOffset;
    const terrainHeightAtShip = this._terrainHeightAtShip;
    const terrainHeightAhead = this.terrain.getHeight(this._lookAheadPos.x, this._lookAheadPos.z) + CONFIG.terrain.groupYOffset;

    let currentFuelDrain = this.fuelDrainRate;
    this.altWarning = "";

    const altCfg = CONFIG.altitude;
    const isCloseToGround = this.ship.group.position.y < terrainHeightAtShip + altCfg.groundWarningOffset;
    const isApproachingObstacle = this.ship.group.position.y < terrainHeightAhead + altCfg.groundWarningOffset;

    if (alt >= altCfg.criticalThreshold) {
        // Punish flying too high (leaving the atmosphere)
        currentFuelDrain *= CONFIG.fuel.criticalAltMultiplier;
        this.altGameOverTimer += dt;
        this.altWarning = `PULL BACK IMMEDIATELY! ${Math.max(0, altCfg.criticalTimeout - this.altGameOverTimer).toFixed(1)}s`;
        if (this.altGameOverTimer >= altCfg.criticalTimeout) this.triggerDeath("LOST IN UPPER ATMOSPHERE");
    } else if (alt >= altCfg.warningThreshold) {
        currentFuelDrain *= CONFIG.fuel.highAltMultiplier;
        this.altWarning = "WARNING: HIGH ALTITUDE - PLASMA DRAIN INCREASED";
        this.altGameOverTimer = 0;
    } else {
        this.altGameOverTimer = 0;
    }

    // --- 4. SHIP & MOVEMENT UPDATES ---
    if ((isCloseToGround || isApproachingObstacle) && alt < altCfg.criticalThreshold) {
      this.altWarning = 'PULL UP!';
      this.shakeTimer = Math.max(this.shakeTimer, CONFIG.motion.warningShakeTimer);
    }
    const { speed } = CONFIG;
    const motionCfg = CONFIG.motion;

    if (!this.isCrashing) {
        this.simulation.advance(dt, step => {
          if (this.isCrashing) return;
          this.previousPosition.copy(this.ship.group.position);
          this.ship.update(step * 60);
          this.checkCollisions();
          if (this.isCrashing) return;
          const traveled = this.previousPosition.distanceTo(this.ship.group.position);
          this.distance += traveled;
          this.points += traveled * 0.1;
          if (CONFIG.fuel.enabled) {
            this.fuel -= currentFuelDrain * step * 60 * (this.ship.isThrusting ? CONFIG.fuel.boostDrainMultiplier : 1);
            if (this.fuel <= 0) this.triggerDeath('PLASMA DEPLETED');
          }
        });

        const motionIntensity = this.ship.motionIntensity;

        // Dynamic camera shake based on speed/turn intensity
        const shakeSpeedThreshold = (speed.cruise + speed.max) / 2;
        if (motionIntensity > motionCfg.shakeThreshold && this.shakeTimer < 0.2 && this.ship.currentSpeed > shakeSpeedThreshold) {
          this.shakeTimer = Math.max(this.shakeTimer, motionIntensity * 0.5);
        }

        // Visual juice: Bloom intensity matches speed
        const bloomCfg = CONFIG.visuals.bloom;
        const speedRatio = (this.ship.currentSpeed - speed.min) / (speed.max - speed.min);
        this.bloomPass.strength = bloomCfg.baseStrength + (speedRatio * bloomCfg.speedBoost);

        this.updateSpeedLines(motionIntensity);
    }

    // --- 5. CAMERA ORCHESTRATION ---
    // Smooth camera following with lerp
    this._idealCamPos.copy(CONFIG.cameraOffset).applyQuaternion(this.ship.group.quaternion).add(this.ship.group.position);
    if (this.shakeTimer > 0) {
      const shakeStrength = this.shakeTimer * motionCfg.shakeStrengthMultiplier;
      this._idealCamPos.x += (Math.random() - 0.5) * shakeStrength;
      this._idealCamPos.y += (Math.random() - 0.5) * shakeStrength;
      this._idealCamPos.z += (Math.random() - 0.5) * shakeStrength;
      this.shakeTimer -= dt;
    }
    const cameraBlend = 1 - Math.pow(1 - CONFIG.camera.lerp, dtScale);
    this.camera.position.lerp(this._idealCamPos, cameraBlend);
    const targetFov = THREE.MathUtils.lerp(CONFIG.camera.fov, CONFIG.camera.maxFov, (this.ship.currentSpeed - speed.min) / (speed.max - speed.min));
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, cameraBlend);
    this.camera.updateProjectionMatrix();

    // Safety: Prevent camera from clipping into terrain
    const terrainHeightAtCamera = this.terrain.getHeight(this.camera.position.x, this.camera.position.z) + CONFIG.terrain.groupYOffset;
    if (this.camera.position.y < terrainHeightAtCamera + CONFIG.camera.terrainClearance) {
      this.camera.position.y = terrainHeightAtCamera + CONFIG.camera.terrainClearance;
    }

    // Maintain camera 'up' relative to ship for smooth rolls
    this._shipUpVec.set(0, 1, 0).applyQuaternion(this.ship.group.quaternion);
    this.camera.up.lerp(this._shipUpVec, cameraBlend);

    this._camLookAt.copy(CONFIG.cameraLookAtOffset).applyQuaternion(this.ship.group.quaternion).add(this.ship.group.position);
    this.camera.lookAt(this._camLookAt);
    this.camera.updateMatrixWorld();
    this.aimPoint.set(0, 0, CONFIG.camera.aimDistance).applyQuaternion(this.ship.group.quaternion).add(this.ship.group.position).project(this.camera);
    this.onAim?.((this.aimPoint.x + 1) * 50, (1 - this.aimPoint.y) * 50, Math.abs(this.aimPoint.x) < 1 && Math.abs(this.aimPoint.y) < 1 && Math.abs(this.aimPoint.z) < 1);

    // --- 6. PLASMA RECHARGE SYSTEM ---
    const plasmaResult = CONFIG.fuel.enabled && !this.isCrashing ? this.plasmaManager.update(
      this.ship.group.position,
      this.ship.group.quaternion,
      this.fuel,
      dt
    ) : { fuel: 0, points: 0 };
    if (plasmaResult.fuel > 0) {
      this.fuel = Math.min(CONFIG.fuel.max, this.fuel + plasmaResult.fuel);
      this.points += plasmaResult.points;
      this.triggerFuelEffect(this.ship.group.position.clone());
      this.statusMessage = `+${Math.round(plasmaResult.fuel)} PLASMA`;
      this.statusMessageTimer = CONFIG.timing.statusMessageDuration;
    }

    // Transient UI message decay
    if (this.statusMessageTimer > 0) {
      this.statusMessageTimer -= dt;
      if (this.statusMessageTimer <= 0) this.statusMessage = "";
    }

    this.updateShipGlow();

    // --- 7. ENVIRONMENT & BACKGROUND SYNC ---
    this.terrain.update(this.ship.group.position, this.scene, dist2D);
    this.lighting.update(this.ship.group.position);
    this.updateParticles();

    // Lock background objects to camera/ship to simulate infinite space
    this.sky.update(this.camera.position, dt);
    this.speedLines.position.copy(this.ship.group.position);

    // --- 8. UI STATE DISPATCH ---
    this.statsTimer -= dt;
    if (this.statsTimer <= 0 || this.isCrashing) {
    this.statsTimer = 0.1;
    this.onUpdateStats?.({
      health: Math.round(Math.max(0, this.health)), maxHealth: this.maxHealth,
      fuel: Math.round(Math.max(0, Math.min(this.fuel, CONFIG.fuel.max))), maxFuel: CONFIG.fuel.max,
      points: Math.floor(this.points),
      speed: Math.round(this.ship.currentSpeed * 3.6),
      alt: Math.round(alt),
      dist: Math.round(this.distance),
      clearance: Math.round(this.ship.group.position.y - this.terrain.getHeight(this.ship.group.position.x, this.ship.group.position.z) - CONFIG.terrain.groupYOffset),
      boosting: this.ship.isThrusting,
      warning: this.altWarning,
      isCrashing: this.isCrashing,
      statusMessage: this.statusMessage
    });
    }

    // Final render pass
    this.composer.render();
  }
}
