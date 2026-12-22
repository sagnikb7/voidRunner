// Ground-pad plasma towers: one-shot proximity rewards, swept collection and bounded terrain-aware placement.
import * as THREE from 'three';
import { CONFIG } from './constants';
import { choosePlasmaSite } from './PlasmaPlacement';

// ─── Module state ────────────────────────────────────────────────────────────

const PR = CONFIG.plasmaRecharger;

/** Shared beam/glow color — sky-blue plasma matching the ship's engine exhaust. */
const BEAM_COLOR = 0x66ccff;

/** Live radar telemetry for the active plasma tower. */
export interface TowerTelemetry {
  active: boolean;
  bearingDeg: number; // ship-up relative azimuth in [-180, 180]; + = right, - = left
  distance: number;   // horizontal XZ distance in world units
  timeLeft: number;   // seconds until expiry
  expiring: boolean;  // true in the final 6 seconds
}

/** Tracks total collections across all rechargers. Drives the difficulty ramp (legacy export compatibility). */
const EXPIRY_WARN_SECONDS = 6;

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
  private glowEmissives: THREE.MeshStandardMaterial[] = [];
  private collectPoint = new THREE.Vector3();

  constructor(x: number, groundY: number, z: number, beamRange = PR.beamRange, foundationDepth = 4.0) {
    this.beamRange = beamRange;
    this.group = new THREE.Group();

    const safeDepth = THREE.MathUtils.clamp(foundationDepth, 2.5, 18);
    this.buildFoundationAndStructure(safeDepth);

    this.baseMesh = this.buildBasePad();
    this.group.add(this.baseMesh);
    this.glowRing = this.buildGlowRing();
    this.group.add(this.glowRing);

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
    const timeLeft = Math.max(0, PR.lifetime - this.age);
    this.beamMaterial.uniforms.uExpiring.value = timeLeft <= EXPIRY_WARN_SECONDS ? 1 - timeLeft / EXPIRY_WARN_SECONDS : 0;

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
    return this.tryCollectWithReward(shipPos, previousPos).fuel;
  }

  public tryCollectWithReward(shipPos: THREE.Vector3, previousPos = shipPos): { fuel: number; points: number } {
    if (this.used || this.expired) return { fuel: 0, points: 0 };
    // Clip the flight segment to the beam's vertical slab, then find the nearest XZ point.
    const dy = shipPos.y - previousPos.y;
    let enter = 0, exit = 1;
    if (Math.abs(dy) < 1e-9) {
      if (previousPos.y < this.worldPos.y || previousPos.y > this.worldPos.y + this.beamRange) return { fuel: 0, points: 0 };
    } else {
      const a = (this.worldPos.y - previousPos.y) / dy;
      const b = (this.worldPos.y + this.beamRange - previousPos.y) / dy;
      enter = Math.max(0, Math.min(a,b)); exit = Math.min(1, Math.max(a,b));
      if (enter > exit) return { fuel: 0, points: 0 };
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
    if (horizDist > PR.collectionRadius) return { fuel: 0, points: 0 };

    // Vertical range check — must be above the pad and below beam top
    const shipAlt = shipPos.y - this.worldPos.y;
    if (shipAlt < 0 || shipAlt > this.beamRange) return { fuel: 0, points: 0 };

    // Fuel & precision bonus scale inversely with distance on both axes.
    // Floors guarantee even rim passes cover a normal cruising leg.
    const verticalFactor = 1.0 - (shipAlt / this.beamRange) * 0.65;      // [0.35, 1.00]
    const horizFactor = 1.0 - (horizDist / PR.collectionRadius) * 0.35;  // [0.65, 1.00]
    const precision = verticalFactor * horizFactor;
    const fuel = Math.max(18, PR.maxFuelReplenish * precision);
    const points = CONFIG.economy.pickupBaseCredits + Math.round(CONFIG.economy.pickupPrecisionBonus * precision);

    this.deactivate();
    return { fuel, points };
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

  /** Turn off the beam visuals and dim the base pad and pylon indicators. */
  private deactivate() {
    this.used = true;
    this.beamMesh.visible = false;
    this.beamLight.visible = false;
    this.glowRing.visible = false;
    (this.baseMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    for (const mat of this.glowEmissives) mat.emissiveIntensity = 0;
  }

  // ── Mesh builders ──────────────────────────────────────────────────────────
  // Each returns a positioned mesh ready to add to this.group.

  /** Deep tapered foundation skirt, buttress pylons, and focusing vanes anchored into slopes. */
  private buildFoundationAndStructure(foundationDepth: number): void {
    const r = PR.baseRadius;
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x222e3a,
      metalness: 0.25,
      roughness: 0.85,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x394b5c,
      metalness: 0.62,
      roughness: 0.48,
      flatShading: true,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x718596,
      metalness: 0.72,
      roughness: 0.36,
      flatShading: true,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x131c25,
      metalness: 0.2,
      roughness: 0.9,
      flatShading: true,
    });
    const indicatorMat = new THREE.MeshStandardMaterial({
      color: BEAM_COLOR,
      emissive: BEAM_COLOR,
      emissiveIntensity: 1.8,
      flatShading: true,
    });
    this.glowEmissives.push(indicatorMat);

    // 1. Ground-anchored tapered octagonal pier extending well below the center terrain height.
    const skirtTopY = 0.50;
    const skirtHeight = skirtTopY + foundationDepth;
    const skirtTopR = r * 1.24;
    const skirtBotR = r * (1.58 + foundationDepth * 0.10);
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(skirtTopR, skirtBotR, skirtHeight, 8),
      concreteMat,
    );
    skirt.position.y = skirtTopY - skirtHeight * 0.5;
    this.group.add(skirt);

    // 2. Beveled upper armored deck collar (y: 0.48 → 0.96, zero coplanar overlap with skirt/pad)
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.06, r * 1.25, 0.48, 8),
      armorMat,
    );
    collar.position.y = 0.72;
    this.group.add(collar);

    // 3. Recessed dark inner emitter dish (clearly above basePad top at 1.18 → dish top at 1.32)
    const well = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.72, r * 0.74, 0.14, 16),
      darkMat,
    );
    well.position.y = 1.25;
    this.group.add(well);

    // 4. Outer metallic rim bezel around emitter dish (matching 16-sided profile — no sawtooth!)
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.80, 0.14, 8, 16),
      metalMat,
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 1.28;
    this.group.add(rim);

    // 5. Four angled structural buttresses + inward-leaning plasma focusing vanes
    const strutHeight = 1.9 + Math.min(foundationDepth * 0.55, 3.8);
    const strutGeo = new THREE.BoxGeometry(0.95, strutHeight, 1.35);
    const capGeo = new THREE.BoxGeometry(0.72, 0.32, 0.95);
    const lightGeo = new THREE.BoxGeometry(0.46, 0.24, 0.16);
    const vaneGeo = new THREE.CylinderGeometry(0.11, 0.28, 2.05, 5);

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;

      const pylonGroup = new THREE.Group();
      pylonGroup.rotation.y = angle;

      // Angled concrete/armor buttress leg anchoring down into the slope
      const strut = new THREE.Mesh(strutGeo, armorMat);
      strut.position.set(0, 0.65 - strutHeight * 0.36, r * 1.16);
      strut.rotation.x = -0.34;
      pylonGroup.add(strut);

      // Metallic shoulder block atop buttress
      const cap = new THREE.Mesh(capGeo, metalMat);
      cap.position.set(0, PR.baseHeight + 0.12, r * 0.98);
      pylonGroup.add(cap);

      // Outer indicator beacon strip (dims after collection)
      const beacon = new THREE.Mesh(lightGeo, indicatorMat);
      beacon.position.set(0, PR.baseHeight + 0.12, r * 1.43);
      pylonGroup.add(beacon);

      // Low-poly focusing vane angled inward toward beam base
      const vane = new THREE.Mesh(vaneGeo, metalMat);
      vane.position.set(0, PR.baseHeight + 1.05, r * 0.72);
      vane.rotation.x = -0.28;
      pylonGroup.add(vane);

      this.group.add(pylonGroup);
    }
  }

  /** Metallic core emitter pad sitting cleanly between collar (0.96) and well (1.18). */
  private buildBasePad(): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(PR.baseRadius * 0.96, PR.baseRadius * 1.06, 0.22, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x526474,
      metalness: 0.65,
      roughness: 0.42,
      emissive: BEAM_COLOR,
      emissiveIntensity: 0.32,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 1.07; // bottom 0.96 → top 1.18 (zero z-fighting!)
    return mesh;
  }

  /** Glowing plasma emitter ring seated clearly above the emitter dish (y = 1.40). */
  private buildGlowRing(): THREE.Mesh {
    const geo = new THREE.TorusGeometry(PR.baseRadius * 0.54, 0.11, 8, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: BEAM_COLOR,
      transparent: true,
      opacity: 0.78,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 1.40;
    return mesh;
  }

  /**
   * Truncated cone (frustum) that forms the visible beam.
   * Uses a custom ShaderMaterial for animated shimmer + vertical fade.
   */
  private buildBeamCone(material: THREE.ShaderMaterial): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(
      PR.beamConeSpread,  // wide end (top)
      PR.beamBaseRadius * 0.92,  // base end slightly inside emitter ring
      this.beamRange,
      20, 8, true,        // soft shader, modest geometry budget
    );
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = 1.38 + this.beamRange / 2;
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
        uExpiring: { value: 0 },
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
        uniform float uExpiring;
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
          // Soft bottom feather prevents zig-zag seam where beam meets emitter dish; fades toward top.
          float bottomFade = smoothstep(0.0, 0.035, vHeight);
          float baseFade = bottomFade * (1.0 - vHeight * 0.6) * (1.0 - smoothstep(0.75, 1.0, vHeight));

          // Two layers of scrolling noise — simulates rising plasma
          float n1 = noise(vec2(vUv.x * 6.0, vUv.y * 4.0 - uTime * 1.5));
          float n2 = noise(vec2(vUv.x * 12.0, vUv.y * 8.0 - uTime * 2.5));
          float shimmer = 0.5 + 0.3 * n1 + 0.2 * n2;

          // Slow breathing pulse
          float pulse = 0.9 + 0.1 * sin(uTime * 3.0);

          float filaments = .8 + .2 * pow(.5+.5*sin(vUv.x*75.4-uTime*.4),8.0);
          float expirePulse = mix(1.0, 0.55 + 0.45 * sin(uTime * 11.0), uExpiring);
          vec3 beamCol = mix(uColor, vec3(0.95, 0.68, 0.28), uExpiring * 0.72);
          float alpha = baseFade * shimmer * pulse * filaments * expirePulse * 0.28;
          gl_FragColor = vec4(beamCol, alpha);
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
  private collectCount = 0;
  private lastSpawnSide: -1 | 1 = 1;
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
    this.collectCount = 0;
  }

  /** Compute ship-up bearing & distance to the active plasma tower for the HUD radar. */
  public getActiveTelemetry(shipPos: THREE.Vector3, shipQuaternion: THREE.Quaternion): TowerTelemetry | null {
    const active = this.rechargers.find(r => !r.used && !r.expired);
    if (!active) return null;
    const dx = active.worldPos.x - shipPos.x;
    const dz = active.worldPos.z - shipPos.z;
    const distance = Math.hypot(dx, dz);
    const forward = this.passedDirection.set(0, 0, 1).applyQuaternion(shipQuaternion);
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, 1);
    forward.normalize();
    // Right-hand basis in XZ looking down from +Y: right = forward × up = (-forward.z, 0, forward.x)
    const rightX = -forward.z;
    const rightZ = forward.x;
    const fwdDot = dx * forward.x + dz * forward.z;
    const rightDot = dx * rightX + dz * rightZ;
    const bearingDeg = Math.atan2(rightDot, fwdDot) * (180 / Math.PI);
    const timeLeft = Math.max(0, PR.lifetime - active.age);
    return {
      active: true,
      bearingDeg,
      distance,
      timeLeft,
      expiring: timeLeft <= EXPIRY_WARN_SECONDS,
    };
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
      const reward = recharger.tryCollectWithReward(shipPos, this.hasPreviousPosition ? this.previousShipPos : shipPos);
      if (reward.fuel > 0) {
        this.collectCount++;
        totalFuel += reward.fuel;
        totalPoints += reward.points;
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
    this.collectCount = 0;
    this.lastSpawnSide = 1;
    this.hasPreviousPosition = false;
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
    const isFirst = this.firstSpawn;
    const difficulty = isFirst ? 0 : Math.max(0.25, this.collectCount / PR.difficultyRampCount);
    // Flip left/right side ~75% of the time so consecutive towers weave naturally.
    this.lastSpawnSide = Math.random() < 0.75 ? (this.lastSpawnSide === 1 ? -1 : 1) : this.lastSpawnSide;
    const targetDist = isFirst ? PR.spawning.firstDistance : this.calculateSpawnDistance(fuelPercent);
    const groundAt = (x: number, z: number) => this.getTerrainHeight(x, z) + CONFIG.terrain.groupYOffset;
    let site = choosePlasmaSite(
      shipPos, shipQuaternion, fuelPercent, speed, targetDist, difficulty,
      groundAt, Math.random, this.constrainSpawnX, this.lastSpawnSide,
    );
    // Fair emergency fallback straight ahead if candidate search returned nothing.
    if (!site) {
      const fwd = this.passedDirection.set(0, 0, 1).applyQuaternion(shipQuaternion);
      fwd.y = 0;
      if (fwd.lengthSq() < 0.001) fwd.set(0, 0, 1);
      fwd.normalize();
      const fx = shipPos.x + fwd.x * Math.max(160, Math.min(targetDist, 320));
      const fz = shipPos.z + fwd.z * Math.max(160, Math.min(targetDist, 320));
      site = { x: fx, y: groundAt(fx, fz), z: fz, score: 0, feasible: false };
    }
    this.firstSpawn = false;
    const sampleRadius = PR.baseRadius * 1.65;
    let lowestY = site.y;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const y = groundAt(site.x + Math.cos(a) * sampleRadius, site.z + Math.sin(a) * sampleRadius);
      if (y < lowestY) lowestY = y;
    }
    const foundationDepth = Math.max(3.0, (site.y - lowestY) + 2.0);
    const recharger = new PlasmaRecharger(site.x, site.y, site.z, PR.beamRange, foundationDepth);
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
