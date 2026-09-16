// Ground-pad plasma towers: one-shot proximity rewards, swept collection and bounded terrain-aware placement.
import * as THREE from 'three';
import { CONFIG } from './constants';
import { choosePlasmaSite } from './PlasmaPlacement';

// ─── Module state ────────────────────────────────────────────────────────────

const PR = CONFIG.plasmaRecharger;

/** Shared beam/glow color — sky-blue plasma matching the ship's engine exhaust. */
const BEAM_COLOR = 0x66ccff;

/** Tracks total collections across all rechargers. Drives the difficulty ramp. */
let globalCollectCount = 0;

// ─── PlasmaRecharger (single station) ────────────────────────────────────────
//
// One ground pad + beam cone + point light. Handles its own lifetime,
// collection detection, and cleanup.

export class PlasmaRecharger {
  /** Root group containing all meshes — add this to the scene. */
  public group: THREE.Group;

  /** Whether this recharger has been collected by the player. */
  public used = false;

  /** Whether this recharger timed out without being collected. */
  public expired = false;

  /** World-space position of the ground pad (set once on construction). */
  public worldPos = new THREE.Vector3();

  /** Seconds since this recharger was spawned (drives shimmer animation + lifetime). */
  public age = 0;

  private beamMesh: THREE.Mesh;
  private beamMaterial: THREE.ShaderMaterial;
  private baseMesh: THREE.Mesh;
  private beamLight: THREE.PointLight;
  private beamRange: number;
  private glowRing: THREE.Mesh;
  private collectPoint = new THREE.Vector3();

  constructor(x: number, groundY: number, z: number, beamRange = PR.beamRange) {
    this.beamRange = beamRange;
    this.group = new THREE.Group();

    this.baseMesh = this.buildBasePad();
    this.group.add(this.baseMesh);
    this.glowRing = this.buildGlowRing();
    this.group.add(this.glowRing);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(PR.baseRadius * 1.15, PR.baseRadius * 1.3, .45, 8), new THREE.MeshStandardMaterial({color:0x273442,metalness:.55,roughness:.65,flatShading:true}));
    plinth.position.y=.22;this.group.add(plinth);

    this.beamMaterial = this.buildBeamMaterial();
    this.beamMesh = this.buildBeamCone(this.beamMaterial);
    this.group.add(this.beamMesh);

    this.beamLight = this.buildBeamLight();
    this.group.add(this.beamLight);

    this.group.position.set(x, groundY, z);
    this.worldPos.set(x, groundY, z);
  }

  // ── Per-frame update ───────────────────────────────────────────────────────

  /**
   * Advance the recharger's lifetime and animate the beam shimmer.
   * @returns true if the recharger just expired this frame.
   */
  public tick(dt: number): boolean {
    if (this.used || this.expired) return false;

    this.age += dt;
    this.beamMaterial.uniforms.uTime.value = this.age;

    if (this.age >= PR.lifetime) {
      this.deactivate();
      this.expired = true;
      return true;
    }
    return false;
  }

  // ── Collection ─────────────────────────────────────────────────────────────
  public expire() { this.deactivate(); this.expired = true; }

  /**
   * Sweep the ship segment through the beam and return its one-shot proximity reward.
   *
   * Fuel scales with proximity on two axes:
   *   - Vertical: 100% at ground level → 20% at beam top
   *   - Horizontal: 100% at beam center → 50% at collection edge
   *
   * @returns Fuel amount (0 if out of range or already used)
   */
  public tryCollect(shipPos: THREE.Vector3, previousPos = shipPos): number {
    if (this.used || this.expired) return 0;
    // Clip the flight segment to the beam's vertical slab, then find the nearest XZ point.
    const dy = shipPos.y - previousPos.y;
    let enter = 0, exit = 1;
    if (Math.abs(dy) < 1e-9) {
      if (previousPos.y < this.worldPos.y || previousPos.y > this.worldPos.y + this.beamRange) return 0;
    } else {
      const a = (this.worldPos.y - previousPos.y) / dy;
      const b = (this.worldPos.y + this.beamRange - previousPos.y) / dy;
      enter = Math.max(0, Math.min(a,b)); exit = Math.min(1, Math.max(a,b));
      if (enter > exit) return 0;
    }
    const sx = shipPos.x - previousPos.x, sz = shipPos.z - previousPos.z;
    const length = sx*sx + sz*sz;
    const t = length > 1e-9 ? THREE.MathUtils.clamp(((this.worldPos.x-previousPos.x)*sx+(this.worldPos.z-previousPos.z)*sz)/length,enter,exit) : enter;
    this.collectPoint.lerpVectors(previousPos,shipPos,t);
    shipPos = this.collectPoint;

    // Horizontal distance check (XZ plane)
    const dx = shipPos.x - this.worldPos.x;
    const dz = shipPos.z - this.worldPos.z;
    const horizDist = Math.sqrt(dx * dx + dz * dz);
    if (horizDist > PR.collectionRadius) return 0;

    // Vertical range check — must be above the pad and below beam top
    const shipAlt = shipPos.y - this.worldPos.y;
    if (shipAlt < 0 || shipAlt > this.beamRange) return 0;

    // Fuel scales inversely with distance on both axes
    const verticalFactor = 1.0 - (shipAlt / this.beamRange) * 0.8;
    const horizFactor = 1.0 - (horizDist / PR.collectionRadius) * 0.5;
    const fuel = PR.maxFuelReplenish * verticalFactor * horizFactor;

    this.deactivate();
    globalCollectCount++;
    return fuel;
  }

  // ── Cleanup ────────────────────────────────────────────────────────────────

  /** Remove all meshes from the scene and dispose GPU resources. */
  public dispose(scene: THREE.Scene) {
    scene.remove(this.group);
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    this.group.traverse(child => {
      if (child instanceof THREE.Mesh) {
        geometries.add(child.geometry);
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(m => materials.add(m));
      }
    });
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  }

  // ── Internal helpers ───────────────────────────────────────────────────────

  /** Turn off the beam visuals and dim the base pad. */
  private deactivate() {
    this.used = true;
    this.beamMesh.visible = false;
    this.beamLight.visible = false;
    this.glowRing.visible = false;
    (this.baseMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
  }

  // ── Mesh builders ──────────────────────────────────────────────────────────
  // Each returns a positioned mesh ready to add to this.group.

  /** Flat metallic cylinder sitting on the ground — the recharger's landing pad. */
  private buildBasePad(): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(PR.baseRadius, PR.baseRadius, PR.baseHeight, 12);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x526474,
      metalness: 0.65,
      roughness: 0.45,
      emissive: BEAM_COLOR,
      emissiveIntensity: 0.3,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = PR.baseHeight / 2;
    return mesh;
  }

  /** Glowing torus ring sitting on top of the base pad. */
  private buildGlowRing(): THREE.Mesh {
    const geo = new THREE.TorusGeometry(PR.baseRadius * 0.6, 0.15, 8, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: BEAM_COLOR,
      transparent: true,
      opacity: 0.6,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = PR.baseHeight + 0.05;
    return mesh;
  }

  /**
   * Truncated cone (frustum) that forms the visible beam.
   * Uses a custom ShaderMaterial for animated shimmer + vertical fade.
   */
  private buildBeamCone(material: THREE.ShaderMaterial): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(
      PR.beamConeSpread,  // wide end (top)
      PR.beamBaseRadius,  // base end (bottom) — wider than a point for a searchlight look
      this.beamRange,
      20, 8, true,        // soft shader, modest geometry budget
    );
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = PR.baseHeight + this.beamRange / 2;
    return mesh;
  }

  /** Short-range emitter spill near the pad; no shadow map. */
  private buildBeamLight(): THREE.PointLight {
    const light = new THREE.PointLight(BEAM_COLOR, 3, 35, 2);
    light.position.y = PR.baseHeight + 5;
    return light;
  }

  /**
   * Custom shader for the beam cone.
   *
   * Vertex shader:
   *   - Passes UV coords and a normalized height (0 = base, 1 = top) to the fragment.
   *
   * Fragment shader:
   *   - baseFade: beam is bright at the base and fades toward the top.
   *   - shimmer: two layers of scrolling hash-noise create a plasma swirl effect.
   *   - pulse: slow sine wave adds a breathing glow.
   *   - Final alpha = baseFade × shimmer × pulse, kept subtle (× 0.35).
   */
  private buildBeamMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(BEAM_COLOR) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vHeight;
        void main() {
          vUv = uv;
          // Normalized height: 0 at bottom, 1 at top
          vHeight = position.y / ${this.beamRange.toFixed(1)} + 0.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vHeight;

        // Fast hash-based noise for shimmer effect
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f); // smoothstep
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          // Fade out toward the top of the beam
          float baseFade = (1.0 - vHeight * 0.6) * (1.0-smoothstep(.75,1.0,vHeight));

          // Two layers of scrolling noise — simulates rising plasma
          float n1 = noise(vec2(vUv.x * 6.0, vUv.y * 4.0 - uTime * 1.5));
          float n2 = noise(vec2(vUv.x * 12.0, vUv.y * 8.0 - uTime * 2.5));
          float shimmer = 0.5 + 0.3 * n1 + 0.2 * n2;

          // Slow breathing pulse
          float pulse = 0.9 + 0.1 * sin(uTime * 3.0);

          float filaments = .8 + .2 * pow(.5+.5*sin(vUv.x*75.4-uTime*.4),8.0);
          float alpha = baseFade * shimmer * pulse * filaments * 0.28;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }
}

// ─── PlasmaRechargerManager ──────────────────────────────────────────────────
//
// Owns the lifecycle of all PlasmaRecharger instances:
//   - Ensures exactly one active recharger exists at all times
//   - Spawns the next recharger when the current one is collected or expires
//   - Cleans up distant used/expired rechargers to free GPU memory
//   - Exposes shipGlowTimer so GameEngine can pulse the ship hull on collection

export class PlasmaRechargerManager {
  private scene: THREE.Scene;
  private rechargers: PlasmaRecharger[] = [];
  private getTerrainHeight: (x: number, z: number) => number;
  private firstSpawn = true;
  private previousShipPos = new THREE.Vector3();
  private hasPreviousPosition = false;
  private passedDirection = new THREE.Vector3();
  private toTower = new THREE.Vector3();

  /**
   * Optional callback set by GameEngine to constrain the spawn X coordinate.
   * Used for CANYON terrain so rechargers only appear inside the gorge.
   * Receives the candidate (x, z) and returns the adjusted X.
   */
  public constrainSpawnX?: (x: number, z: number) => number;

  /**
   * Countdown timer for the ship hull glow effect after collecting plasma.
   * GameEngine reads this each frame to set emissive intensity on ship meshes.
   */
  public shipGlowTimer = 0;

  constructor(scene: THREE.Scene, getTerrainHeight: (x: number, z: number) => number) {
    this.scene = scene;
    this.getTerrainHeight = getTerrainHeight;
    // Reset the module-global difficulty counter so each new game starts at
    // baseline difficulty (rechargers spawn directly ahead again).
    globalCollectCount = 0;
  }

  // ── Per-frame update ───────────────────────────────────────────────────────

  /**
   * Main update loop — called once per frame by GameEngine.
   *
   * Steps:
   *   1. Tick all rechargers (advance lifetime, animate)
   *   2. Check each recharger for collection against the ship position
   *   3. Decay the ship glow timer
   *   4. Spawn a new recharger if none are active
   *   5. Clean up old rechargers that are far behind the player
   *
   * @returns Total fuel collected and points earned this frame
   */
  public update(
    shipPos: THREE.Vector3,
    shipQuaternion: THREE.Quaternion,
    fuelPercent: number,
    dt: number,
    speed = CONFIG.speed.cruise * CONFIG.shipControls.forwardScale * 60,
  ): { fuel: number; points: number } {
    let totalFuel = 0;
    let totalPoints = 0;
    this.passedDirection.set(0,0,1).applyQuaternion(shipQuaternion);
    this.passedDirection.y = 0; this.passedDirection.normalize();

    // Tick and check collection for all rechargers
    for (const recharger of this.rechargers) {
      this.toTower.subVectors(recharger.worldPos,shipPos); this.toTower.y=0;
      if (!recharger.used && !recharger.expired && this.toTower.dot(this.passedDirection) < -PR.spawning.passedDistance) recharger.expire();
      recharger.tick(dt);
      const fuel = recharger.tryCollect(shipPos, this.hasPreviousPosition ? this.previousShipPos : shipPos);
      if (fuel > 0) {
        totalFuel += fuel;
        totalPoints += PR.collectPoints;
        this.shipGlowTimer = PR.shipGlowDuration;
      }
    }

    // Decay the hull glow
    if (this.shipGlowTimer > 0) {
      this.shipGlowTimer -= dt;
    }

    // Always keep one active recharger in the world
    if (!this.hasActiveRecharger()) {
      this.spawnNext(shipPos, shipQuaternion, fuelPercent, speed);
    }

    this.cleanupDistant(shipPos);
    this.previousShipPos.copy(shipPos); this.hasPreviousPosition = true;

    return { fuel: totalFuel, points: totalPoints };
  }

  /** Reset all state for a new game session. */
  public reset() {
    for (const r of this.rechargers) {
      r.dispose(this.scene);
    }
    this.rechargers = [];
    this.shipGlowTimer = 0;
    this.firstSpawn = true;
    this.hasPreviousPosition = false;
    globalCollectCount = 0;
  }

  // ── Spawning ───────────────────────────────────────────────────────────────

  /**
   * Spawn the next recharger ahead of the ship.
   *
   * Placement logic:
   *   - Distance scales with fuel: low fuel → closer spawn, full fuel → further
   *   - Angle offset increases with difficulty (globalCollectCount):
   *     early game = directly ahead, angle range is reduced by speed and low fuel; terrain-safe candidates are preferred
   *   - The first spawn is always at a fixed distance so the player sees it immediately
   */
  private spawnNext(shipPos: THREE.Vector3, shipQuaternion: THREE.Quaternion, fuelPercent: number, speed: number) {
    const site = choosePlasmaSite(shipPos, shipQuaternion, fuelPercent, speed,
      this.firstSpawn ? PR.spawning.firstDistance : this.calculateSpawnDistance(fuelPercent),
      globalCollectCount / PR.difficultyRampCount,
      (x,z)=>this.getTerrainHeight(x,z)+CONFIG.terrain.groupYOffset, Math.random, this.constrainSpawnX);
    if (!site) return;
    this.firstSpawn = false;
    const recharger = new PlasmaRecharger(site.x, site.y, site.z);
    this.rechargers.push(recharger);
    this.scene.add(recharger.group);
  }

  /** How far ahead to place the next recharger (closer when fuel is low). */
  private calculateSpawnDistance(fuelPercent: number): number {
    if (this.firstSpawn) {
      this.firstSpawn = false;
      return PR.spawning.firstDistance;
    }
    const fuelT = THREE.MathUtils.clamp(fuelPercent / 100, 0, 1);
    return PR.spawning.minDistance + (PR.spawning.maxDistance - PR.spawning.minDistance) * fuelT;
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /** True if at least one recharger in the world hasn't been used or expired. */
  private hasActiveRecharger(): boolean {
    return this.rechargers.some(r => !r.used && !r.expired);
  }

  /** Remove used/expired rechargers that are far behind the player. */
  private cleanupDistant(shipPos: THREE.Vector3) {
    const maxDist = CONFIG.terrain.chunkSize * CONFIG.terrain.renderDist * 2;
    this.rechargers = this.rechargers.filter(r => {
      if ((r.used || r.expired) && (shipPos.distanceTo(r.worldPos) > maxDist || this.rechargers.length > 8)) {
        r.dispose(this.scene);
        return false;
      }
      return true;
    });
  }
}
