import * as THREE from 'three';
import { speedBuffetEnvelope, easeSpeedBuffet } from './SpeedBuffet';
import { FlightRecord } from './FlightRecord';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SimulationClock } from './Simulation';
import { CONFIG } from './constants';
import { Upgrades } from './PersistenceService';
import { TerrainManager } from './TerrainManager';
import { ShipController } from './ShipController';
import { PlasmaRechargerManager, TowerTelemetry } from './PlasmaRecharger';
import { LightingManager } from './LightingManager';
import { SkyManager } from './SkyManager';
import { createWorld, WorldProfile } from './WorldProfile';
import { createParticleTexture } from './ParticleTexture';
import { CrashEffect } from './CrashEffect';
import { RechargeSound } from './RechargeSound';
import { GroundEffectParticles } from './GroundEffectParticles';
import type { NosSnapshot } from './NosCapacitor';
import crashSound from '../../music/crash-explosion.wav';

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
  nos: NosSnapshot;
  heading: number;
  entryProgress: number;
  tower: TowerTelemetry | null;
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

  // Ground-effect spray: Low-poly material-driven downwash particles when skimming terrain
  private groundEffect: GroundEffectParticles;
  private _surfaceColor = new THREE.Color();
  private _hazeColor = new THREE.Color();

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
  public readonly flightRecord = new FlightRecord();
  private isGameOver = false;
  private isCrashing = false;
  private crashReason = "";
  private crashTimer = 0;
  private crashEffect?: CrashEffect;
  private crashCameraQuaternion = new THREE.Quaternion();
  private shakeTimer = 0;
  private speedEffectTime = 0;
  private effectsIntensity = 1;
  private boostWasActive = false;
  private boostKick = 0;
  private hullBuffet = 0;
  public setEffectsIntensity(value: number) { this.effectsIntensity = THREE.MathUtils.clamp(value, 0, 1); }
  public setInvertWSPitch(enabled: boolean): void { this.ship.setInvertWSPitch(enabled); }
  private readonly reducedMotion = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  private distance = 0;
  private previousPosition = new THREE.Vector3();
  private previousQuaternion = new THREE.Quaternion();
  private renderPosition = new THREE.Vector3();
  private renderQuaternion = new THREE.Quaternion();
  private lastRenderPosition = new THREE.Vector3();
  private cameraTravel = new THREE.Vector3();
  private physicalPosition = new THREE.Vector3();
  private physicalQuaternion = new THREE.Quaternion();
  private physicalCameraPosition = new THREE.Vector3();
  private physicalCameraQuaternion = new THREE.Quaternion();
  private simulation = new SimulationClock();
  private statsTimer = 0;
  private aimPoint = new THREE.Vector3();
  private collisionPoint = new THREE.Vector3();
  private paused = false;
  private outputPass = new OutputPass();
  private crashAudio: HTMLAudioElement;
  private rechargeSound = new RechargeSound();
  private readonly baseFogDensity: number;
  private readonly entryDuration = 3.6;
  private entryTimer = 3.6;
  private entryCompleted = false;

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
  public onEntryComplete?: () => void;

  constructor(
    container: HTMLElement,
    upgrades: Upgrades,
    public readonly world: WorldProfile = createWorld(),
    options?: { invertWSPitch?: boolean },
  ) {
    this.crashAudio = new Audio(crashSound);
    this.crashAudio.preload = 'auto';
    this.crashAudio.volume = .48;
    this.upgrades = upgrades;
    this.maxHealth = CONFIG.health.max + (this.upgrades.maxHealth * CONFIG.health.upgradeBonus);
    const effIndex = Math.max(0, Math.min(CONFIG.upgrades.efficiencyByLevel.length - 1, this.upgrades.fuelEfficiency));
    this.fuelDrainRate = CONFIG.fuel.drainRate * (1 - CONFIG.upgrades.efficiencyByLevel[effIndex]);
    this.health = this.maxHealth;

    const { camera, visuals, terrain } = CONFIG;

    // 1. Core Rendering Setup
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(camera.fov, window.innerWidth / window.innerHeight, camera.near, camera.far);
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, camera.pixelRatioCap));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    // 2. Atmospheric & Environmental Effects
    // Start inside dense upper-atmosphere cloud fog and smoothly break through over ~3.4s on launch.
    this.baseFogDensity = world.sky.hazeDensity;
    if (this.reducedMotion?.matches) {
      this.entryTimer = 0;
      this.entryCompleted = false;
    }
    const entryFogDensity = this.entryTimer > 0 ? Math.max(0.015, this.baseFogDensity * 5.2) : this.baseFogDensity;
    const fog = new THREE.FogExp2(world.sky.horizon, entryFogDensity);
    this.scene.fog = fog;
    this.renderer.setClearColor(0x000002);

    // 3. Lighting + System Managers
    this.lighting = new LightingManager(this.scene, world, this.renderer);
    this.renderer.toneMappingExposure = this.lighting.recommendedExposure;
    this.terrain = new TerrainManager(world);
    this.terrain.onBiomeChange = (name) => this.onBiomeChange?.(name);

    this.plasmaManager = new PlasmaRechargerManager(
      this.scene,
      (x, z) => this.terrain.getHeight(x, z)
    );

    this.ship = new ShipController(this.upgrades, options?.invertWSPitch ?? false);
    this.ship.setInputLocked(this.entryTimer > 0);
    this.scene.add(this.ship.group);

    // 4. Initial Spawn Positioning
    const spawnTerrainY = this.terrain.getHeight(0, 0) + terrain.groupYOffset;
    const { spawnClearance, spawnMinY, spawnMaxY } = CONFIG.altitude;
    this.ship.group.position.y = THREE.MathUtils.clamp(spawnTerrainY + spawnClearance, spawnMinY, spawnMaxY);
    this.camera.position.copy(CONFIG.cameraOffset).add(this.ship.group.position);
    this.previousPosition.copy(this.ship.group.position);
    this.previousQuaternion.copy(this.ship.group.quaternion);
    this.lastRenderPosition.copy(this.ship.group.position);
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
    this.particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0x82d5f0, map: createParticleTexture(), size: particleCfg.size, sizeAttenuation: false, alphaTest: .01, depthWrite: false, transparent: true, opacity: particleCfg.opacity, blending: THREE.AdditiveBlending }));
    this.scene.add(this.particles);

    this.groundEffect = new GroundEffectParticles();
    this._hazeColor.set(world.sky.horizon);
    this.scene.add(this.groundEffect.group);

    this.clock = new THREE.Clock();

    // 7. Post-Processing Pipeline
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    const bloomCfg = visuals.bloom;
    // Half-res bloom cuts fragment fillrate ~4x with visually identical soft glow.
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth / 2)), Math.max(1, Math.floor(window.innerHeight / 2))),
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
        color: 0xb8cbd5,
        map: createParticleTexture(),
        sizeAttenuation: false, // Pixel-sized: cannot explode into squares near the camera.
        alphaTest: .01,
        depthWrite: false,
        size: slCfg.size,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending
      })
    );
    this.scene.add(this.speedLines);
    this.speedLines.frustumCulled = false; // Dynamic local particles can move beyond their initial bounds.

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
    let dirty = false;
    for(let i=0; i<this.particleActive.length; i++) {
        if(this.particleActive[i]) {
            dirty = true;
            const px = this.particlePositions[i * 3];
            const py = this.particlePositions[i * 3 + 1];
            const pz = this.particlePositions[i * 3 + 2];
            this.particlePositions[i * 3] = px + (target.x - px) * particleCfg.lerp;
            this.particlePositions[i * 3 + 1] = py + (target.y - py) * particleCfg.lerp;
            this.particlePositions[i * 3 + 2] = pz + (target.z - pz) * particleCfg.lerp;
            if(Math.abs(target.x - px) < particleCfg.collectionThreshold && Math.abs(target.y - py) < particleCfg.collectionThreshold && Math.abs(target.z - pz) < particleCfg.collectionThreshold) {
                this.particleActive[i] = false;
                this.particlePositions[i * 3 + 1] = -1000;
            }
        }
    }
    if (dirty) attr.needsUpdate = true;
  }

  /**
   * Updates speed lines based on current ship motion.
   * Higher motion intensity = more visible and faster lines.
   */
  private updateSpeedLines(motionIntensity: number, dtScale: number) {
    const slCfg = CONFIG.visuals.speedLines;
    const attr = this.speedLines.geometry.attributes.position as THREE.BufferAttribute;
    const material = this.speedLines.material as THREE.PointsMaterial;

    material.opacity = THREE.MathUtils.lerp(material.opacity, Math.min(1, motionIntensity) * slCfg.maxOpacity, 1 - Math.pow(.9, dtScale));

    if (material.opacity > 0.05) {

      for (let i = 0; i < this.speedLinePositions.length / 3; i++) {
        const px = attr.getX(i);
        const py = attr.getY(i);
        const pz = attr.getZ(i);

        const newX = px + this.speedLineVelocities[i * 3] * motionIntensity * dtScale;
        const newY = py + this.speedLineVelocities[i * 3 + 1] * motionIntensity * dtScale;
        const newZ = pz + this.speedLineVelocities[i * 3 + 2] * motionIntensity * 2 * dtScale;

        const dist = Math.sqrt(
          newX * newX + newY * newY + newZ * newZ
        );

        // Respawn line if it gets too far or behind the ship
        if (dist > slCfg.respawnDistance || newZ < -slCfg.zCullOffset) {
          const spreadX = (Math.random() - 0.5) * slCfg.spreadX;
          const spreadY = (Math.random() - 0.5) * slCfg.spreadY;
          const spreadZ = (Math.random() - 0.5) * slCfg.spreadZ;

          attr.setX(i, spreadX);
          attr.setY(i, spreadY);
          attr.setZ(i, 20 + spreadZ);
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
    this.crashCameraQuaternion.copy(this.camera.quaternion);
    if (reason === 'CRASHED INTO TERRAIN') {
      this.crashAudio.currentTime = 0;
      this.crashAudio.play().catch(() => {});
      this.terrain.deformImpact(this.collisionPoint.x, this.collisionPoint.z, 28, 12);
      this.crashEffect = new CrashEffect(this.collisionPoint, this.ship.group.quaternion.clone(), {
        hullColor: this.upgrades.skin,
        accentColor: this.upgrades.accentColor,
        terrainColor: this.world.terrain.colors[1],
      });
      this.scene.add(this.crashEffect.group);
      this.ship.group.visible = false;
    }
    this.speedLines.visible = false;
    this.particles.visible = false;
    this.groundEffect.group.visible = false;
    this.ship.resetInputs();
  }

  // Bound resize handler — stored so the same reference can be removed in dispose()
  private onResizeBound = this.onResize.bind(this);

  private onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.setSize(Math.max(1, Math.floor(window.innerWidth / 2)), Math.max(1, Math.floor(window.innerHeight / 2)));
  }

  /**
   * Tear down the entire engine: remove listeners, dispose all sub-systems,
   * free every geometry/material/texture, and release the WebGL context.
   * MUST be called when a game session ends — otherwise each new session leaks
   * a WebGL context (the browser kills the canvas after ~16) plus GPU memory.
   */
  public dispose() {
    this.crashAudio.pause();
    this.crashAudio.currentTime = 0;
    this.rechargeSound.dispose();
    this.crashEffect?.dispose();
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
    this.groundEffect.dispose();
    this.scene.remove(this.groundEffect.group);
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
    this.previousPosition.copy(this.ship.group.position);
    this.previousQuaternion.copy(this.ship.group.quaternion);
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
        const elapsed = crashCfg.timerDuration - this.crashTimer;
        this.crashEffect?.update(elapsed, !!this.reducedMotion?.matches || this.effectsIntensity === 0);
        this.camera.quaternion.copy(this.crashCameraQuaternion);
        if (this.crashEffect && !this.reducedMotion?.matches) {
          // Slight upward & back pull on impact gives a dramatic view of the broken terrain crater & wreckage.
          this.camera.position.y += dt * 7.5;
          this.camera.lookAt(this.collisionPoint);
          this.camera.rotateZ(Math.sin(elapsed * 38) * .018 * Math.exp(-elapsed * 5.2) * this.effectsIntensity);
          this.camera.rotateX(Math.sin(elapsed * 29) * .013 * Math.exp(-elapsed * 5.2) * this.effectsIntensity);
        } else if (this.crashReason === 'PLASMA DEPLETED') {
          // Dead-stick flameout: engines die and ship slowly dips nose-down with a gentle roll.
          const p = Math.min(1, elapsed / crashCfg.timerDuration);
          this.ship.group.rotateX(dt * 0.45 * p);
          this.ship.group.rotateZ(dt * 0.28);
          this.ship.group.position.y -= dt * 4.5 * p;
        } else if (this.crashReason === 'LOST IN UPPER ATMOSPHERE') {
          // Thin-air stall: weak tumble and slight drift upward/back as control fades.
          const p = Math.min(1, elapsed / crashCfg.timerDuration);
          this.ship.group.rotateX(-dt * 0.35 * p);
          this.ship.group.rotateY(dt * 0.42);
          this.ship.group.rotateZ(dt * 0.30 * p);
        }

        if (this.crashTimer <= 0) {
          this.isGameOver = true;
          this.onGameOver?.(this.crashReason);
          return;
        }
        // Impact is presentation-only: freeze physics, collection and scoring until the report.
        this.composer.render();
        return;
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
          this.previousQuaternion.copy(this.ship.group.quaternion);
          this.ship.update(step * 60);
          this.checkCollisions();
          if (this.isCrashing) return;
          const isEntryGlide = this.entryTimer > 0;
          const traveled = this.previousPosition.distanceTo(this.ship.group.position);
          const trueSpeedKmh = this.ship.currentSpeed * CONFIG.shipControls.forwardScale * 60 * 3.6;
          if (!isEntryGlide) {
            this.flightRecord.advance(step, traveled, trueSpeedKmh, this.ship.group.position.y - CONFIG.terrain.groupYOffset);
            this.distance += traveled;
            this.points += traveled * CONFIG.economy.creditsPerMeter;
            if (CONFIG.fuel.enabled) {
              this.fuel -= currentFuelDrain * step * 60 * (this.ship.isThrusting ? CONFIG.fuel.boostDrainMultiplier : 1);
              if (this.fuel <= 0) this.triggerDeath('PLASMA DEPLETED');
            }
          }
        });

        const motionIntensity = this.ship.motionIntensity;

        // Boost is communicated by FOV, exhaust and trails, not stacked random shake.

        // Visual juice: Bloom intensity matches speed
        const bloomCfg = CONFIG.visuals.bloom;
        const speedRatio = (this.ship.currentSpeed - speed.min) / (speed.max - speed.min);
        this.bloomPass.strength = bloomCfg.baseStrength + (speedRatio * bloomCfg.speedBoost);

        this.updateSpeedLines(motionIntensity, dtScale);
    }

    // --- 5. CAMERA ORCHESTRATION ---
    // Smooth camera following with lerp
    const alpha = this.isCrashing ? 1 : this.simulation.alpha;
    this.renderPosition.lerpVectors(this.previousPosition, this.ship.group.position, alpha);
    this.renderQuaternion.slerpQuaternions(this.previousQuaternion, this.ship.group.quaternion, alpha);
    // Carry world translation directly; smooth only the chase offset, not forward travel.
    this.cameraTravel.subVectors(this.renderPosition, this.lastRenderPosition);
    this.camera.position.add(this.cameraTravel);
    this.lastRenderPosition.copy(this.renderPosition);
    this._idealCamPos.copy(CONFIG.cameraOffset).applyQuaternion(this.renderQuaternion).add(this.renderPosition);
    this.speedEffectTime += dt;
    const speedShakeOnset = motionCfg.speedBuffetOnsetSpeed ?? speed.cruise;
    const speedShakeFactor = THREE.MathUtils.smoothstep(this.ship.currentSpeed, speedShakeOnset, speed.max);
    const speedBuffet = speedShakeFactor * motionCfg.speedBuffetAmplitude * this.effectsIntensity;
    if (this.shakeTimer > 0 && !this.reducedMotion?.matches) {
      const shakeStrength = this.shakeTimer * motionCfg.shakeStrengthMultiplier * this.effectsIntensity;
      this._idealCamPos.x += Math.sin(this.speedEffectTime * 23) * shakeStrength * .5;
      this._idealCamPos.y += Math.sin(this.speedEffectTime * 31) * shakeStrength * .3;
      this.shakeTimer -= dt;
    }
    if (this.reducedMotion?.matches) this.shakeTimer = 0;
    const cameraBlend = 1 - Math.pow(1 - CONFIG.camera.lerp, dtScale);
    this.camera.position.lerp(this._idealCamPos, cameraBlend);
    const targetFov = THREE.MathUtils.lerp(CONFIG.camera.fov, CONFIG.camera.maxFov, (this.ship.currentSpeed - speed.min) / (speed.max - speed.min) * (this.reducedMotion?.matches ? 0 : this.effectsIntensity));
    const nextFov = THREE.MathUtils.lerp(this.camera.fov, targetFov, cameraBlend);
    if (Math.abs(this.camera.fov - nextFov) > 0.001) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Safety: Prevent camera from clipping into terrain
    const terrainHeightAtCamera = this.terrain.getHeight(this.camera.position.x, this.camera.position.z) + CONFIG.terrain.groupYOffset;
    if (this.camera.position.y < terrainHeightAtCamera + CONFIG.camera.terrainClearance) {
      this.camera.position.y = terrainHeightAtCamera + CONFIG.camera.terrainClearance;
    }

    // Maintain camera 'up' relative to ship for smooth rolls
    this._shipUpVec.set(0, 1, 0).applyQuaternion(this.renderQuaternion);
    this.camera.up.lerp(this._shipUpVec, cameraBlend);

    this._camLookAt.copy(CONFIG.cameraLookAtOffset).applyQuaternion(this.renderQuaternion).add(this.renderPosition);
    this.camera.lookAt(this._camLookAt);
    if (this.ship.isThrusting && !this.boostWasActive) this.boostKick = .24;
    this.boostWasActive = this.ship.isThrusting;
    this.boostKick = Math.max(0, this.boostKick - dt);
    if (!this.reducedMotion?.matches && !this.isCrashing && this.boostKick > 0) {
      this.camera.rotateX(Math.sin((1 - this.boostKick / .24) * Math.PI) * .008 * this.effectsIntensity);
    }
    this.camera.updateMatrixWorld();
    this.aimPoint.set(0, 0, CONFIG.camera.aimDistance).applyQuaternion(this.renderQuaternion).add(this.renderPosition).project(this.camera);
    this.onAim?.((this.aimPoint.x + 1) * 50, (1 - this.aimPoint.y) * 50, Math.abs(this.aimPoint.x) < 1 && Math.abs(this.aimPoint.y) < 1 && Math.abs(this.aimPoint.z) < 1);

    // --- 6. PLASMA RECHARGE SYSTEM ---
    const plasmaResult = CONFIG.fuel.enabled && !this.isCrashing ? this.plasmaManager.update(
      this.ship.group.position,
      this.ship.group.quaternion,
      this.fuel / CONFIG.fuel.max * 100,
      dt,
      this.ship.currentSpeed * CONFIG.shipControls.forwardScale * 60
    ) : { fuel: 0, points: 0 };
    if (plasmaResult.fuel > 0) {
      this.flightRecord.recharges++;
      this.fuel = Math.min(CONFIG.fuel.max, this.fuel + plasmaResult.fuel);
      this.points += plasmaResult.points;
      this.triggerFuelEffect(this.ship.group.position);
      this.rechargeSound.play(plasmaResult.fuel / CONFIG.plasmaRecharger.maxFuelReplenish);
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
    if (this.entryTimer > 0 && this.scene.fog instanceof THREE.FogExp2) {
      this.entryTimer = Math.max(0, this.entryTimer - dt);
      const t = 1 - this.entryTimer / this.entryDuration;
      const ease = t * t * (3 - 2 * t);
      const startDensity = Math.max(0.015, this.baseFogDensity * 5.2);
      this.scene.fog.density = THREE.MathUtils.lerp(startDensity, this.baseFogDensity, ease);
    }
    if (this.entryTimer <= 0 && !this.entryCompleted) {
      this.entryCompleted = true;
      this.ship.setInputLocked(false);
      this.onEntryComplete?.();
    }
    this.terrain.update(this.ship.group.position, this.scene, dist2D);
    this.lighting.update(this.renderPosition);
    this.updateParticles();
    const surfaceAtShip = this.terrain.getSurfaceAt(this.renderPosition.x, this.renderPosition.z, this._surfaceColor);
    const slopeProbeDist = 4;
    const hSlopeX = this.terrain.getHeight(this.renderPosition.x + slopeProbeDist, this.renderPosition.z) + CONFIG.terrain.groupYOffset;
    const hSlopeZ = this.terrain.getHeight(this.renderPosition.x, this.renderPosition.z + slopeProbeDist) + CONFIG.terrain.groupYOffset;
    const speedWorld = this.ship.currentSpeed * CONFIG.shipControls.forwardScale * 60;
    this.groundEffect.update(
      dt,
      this.renderPosition,
      this.renderQuaternion,
      speedWorld,
      {
        ...surfaceAtShip,
        slopeX: (hSlopeX - surfaceAtShip.height) / slopeProbeDist,
        slopeZ: (hSlopeZ - surfaceAtShip.height) / slopeProbeDist,
        hazeColor: this._hazeColor,
      },
      this.effectsIntensity,
      !!this.reducedMotion?.matches,
      this.ship.isThrusting,
    );

    // Lock background objects to camera/ship to simulate infinite space
    this.sky.update(this.camera.position, dt);
    this.speedLines.position.copy(this.renderPosition);
    this.speedLines.quaternion.copy(this.renderQuaternion);

    // --- 8. UI STATE DISPATCH ---
    this.statsTimer -= dt;
    if (this.statsTimer <= 0 || this.isCrashing) {
    this.statsTimer = 0.1;
    const hFwd = this._fwd.set(0, 0, 1).applyQuaternion(this.ship.group.quaternion);
    const heading = ((Math.atan2(-hFwd.x, hFwd.z) * 180) / Math.PI + 360) % 360;
    this.onUpdateStats?.({
      health: Math.round(Math.max(0, this.health)), maxHealth: this.maxHealth,
      fuel: Math.round(Math.max(0, Math.min(this.fuel, CONFIG.fuel.max))), maxFuel: CONFIG.fuel.max,
      points: Math.floor(this.points),
      speed: Math.round(this.ship.currentSpeed * CONFIG.shipControls.forwardScale * 60 * 3.6),
      alt: Math.round(alt),
      dist: Math.round(this.distance),
      clearance: Math.round(this.ship.group.position.y - this._terrainHeightAtShip),
      boosting: this.ship.isThrusting,
      nos: this.ship.getNosSnapshot(),
      heading,
      entryProgress: this.entryCompleted ? 1 : Math.max(0, Math.min(1, 1 - this.entryTimer / this.entryDuration)),
      warning: this.altWarning,
      isCrashing: this.isCrashing,
      statusMessage: this.statusMessage,
      tower: this.plasmaManager.getActiveTelemetry(this.ship.group.position, this.ship.group.quaternion),
    });
    }

    // Final render pass
    this.physicalPosition.copy(this.ship.group.position);
    this.physicalQuaternion.copy(this.ship.group.quaternion);
    this.ship.group.position.copy(this.renderPosition);
    this.ship.group.quaternion.copy(this.renderQuaternion);

    // Pre-flight cloud-break choreography (render-only, zero physics/collision distortion):
    // 1) t 0.00→0.42: ship sweeps in from behind/under the chase camera into frame
    // 2) t 0.42→0.68: holds steady in frame as the cloud fog parts to reveal terrain
    // 3) t 0.68→1.00: slowly dips down into level handover as HUD boots & control unlocks
    if (this.entryTimer > 0 && !this.reducedMotion?.matches) {
      const t = THREE.MathUtils.clamp(1 - this.entryTimer / this.entryDuration, 0, 1);
      let zOffset = 0;
      let yOffset = 1.6;
      let pitchOffset = 0;

      if (t < 0.42) {
        const p = t / 0.42;
        const easeOut = 1 - Math.pow(1 - p, 3);
        zOffset = THREE.MathUtils.lerp(-30, 0, easeOut);
        yOffset = THREE.MathUtils.lerp(-1.8, 1.6, easeOut);
        // Subtle nose-up arrival flare settling level as it locks into hold
        pitchOffset = -Math.sin(p * Math.PI) * 0.045;
      } else if (t < 0.68) {
        // Hold position calmly while the fog clears
        const p = (t - 0.42) / 0.26;
        yOffset = 1.6 + Math.sin(p * Math.PI) * 0.14;
      } else {
        // Slowly dip into live flight altitude & hand over smoothly at t = 1
        const p = (t - 0.68) / 0.32;
        const dipEase = p * p * (3 - 2 * p);
        yOffset = THREE.MathUtils.lerp(1.6, 0, dipEase);
        pitchOffset = Math.sin(p * Math.PI) * 0.055;
      }

      this._fwd.set(0, yOffset, zOffset).applyQuaternion(this.renderQuaternion);
      this.ship.group.position.add(this._fwd);
      if (pitchOffset !== 0) this.ship.group.rotateX(pitchOffset);
    }

    const buffetAllowed = !this.reducedMotion?.matches && !this.isCrashing && this.effectsIntensity > 0;
    this.hullBuffet = buffetAllowed ? easeSpeedBuffet(this.hullBuffet, speedBuffetEnvelope(this.ship.currentSpeed, speed.max, motionCfg.hullBuffetOnset), dt) : 0;
    // Escalate steeply near redline (600→729 km/h) so airframe feels alive right on the edge of control.
    const tRattle = this.speedEffectTime;
    const hullCurve = this.hullBuffet * (0.38 + 0.62 * this.hullBuffet);
    const gustPulse = 0.72 + 0.28 * Math.sin(tRattle * 6.7) * Math.cos(tRattle * 11.3);
    const hullAmplitude = hullCurve * motionCfg.hullBuffetAmplitude * this.effectsIntensity * gustPulse;
    const hullShift = hullCurve * motionCfg.hullBuffetOffset * this.effectsIntensity * gustPulse;
    // Render-only airframe rattle: roll + pitch + local lateral/vertical shudder (zero physics/collision feedback).
    this.ship.group.rotateZ((Math.sin(tRattle * 37) * 0.62 + Math.sin(tRattle * 59) * 0.38) * hullAmplitude);
    this.ship.group.rotateX((Math.sin(tRattle * 43) * 0.65 + Math.sin(tRattle * 67) * 0.35) * hullAmplitude * 0.55);
    this._fwd.set(
      (Math.sin(tRattle * 41) * 0.6 + Math.sin(tRattle * 73) * 0.4) * hullShift,
      (Math.sin(tRattle * 49) * 0.6 + Math.sin(tRattle * 83) * 0.4) * hullShift * 0.72,
      0,
    ).applyQuaternion(this.renderQuaternion);
    this.ship.group.position.add(this._fwd);

    // Unfiltered render-only camera tremor (applied AFTER chase lerp so high-frequency shake isn't swallowed).
    this.physicalCameraPosition.copy(this.camera.position);
    this.physicalCameraQuaternion.copy(this.camera.quaternion);
    if (buffetAllowed && speedBuffet > 0.001) {
      const camX = (Math.sin(tRattle * 31) * 0.6 + Math.sin(tRattle * 53) * 0.4) * speedBuffet * gustPulse;
      const camY = (Math.sin(tRattle * 39) * 0.6 + Math.sin(tRattle * 61) * 0.4) * speedBuffet * 0.68 * gustPulse;
      this._fwd.set(camX, camY, 0).applyQuaternion(this.physicalCameraQuaternion);
      this.camera.position.add(this._fwd);
      this.camera.rotateZ((Math.sin(tRattle * 29) * 0.65 + Math.sin(tRattle * 47) * 0.35) * speedShakeFactor * motionCfg.speedBuffetRoll * this.effectsIntensity * gustPulse);
    }
    try { this.composer.render(); }
    finally {
      this.camera.position.copy(this.physicalCameraPosition);
      this.camera.quaternion.copy(this.physicalCameraQuaternion);
      this.camera.updateMatrixWorld(true);
      this.ship.group.position.copy(this.physicalPosition);
      this.ship.group.quaternion.copy(this.physicalQuaternion);
      this.ship.group.updateMatrixWorld(true);
    }
  }
}
