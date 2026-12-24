import * as THREE from 'three';
import { ParticleShape, SURFACE_MATERIALS, SurfaceMaterialId } from './SurfaceMaterials';

export interface GroundEffectSample {
  /** World-space surface Y (including terrain groupYOffset). */
  height: number;
  materialId: SurfaceMaterialId;
  color: THREE.Color;
  /** Optional local terrain slopes (dY/dX, dY/dZ) so particles skim/bounce along hills. */
  slopeX?: number;
  slopeZ?: number;
  /** Optional sky horizon color used to lift airborne dust readability on dark/night worlds. */
  hazeColor?: THREE.Color;
}

export interface GroundEffectConfig {
  poolSize?: number;
  /** Clearance (world units) where subtle downwash kicks start. */
  maxClearance?: number;
  /** Clearance (world units) where downwash hits full intensity. */
  intenseClearance?: number;
  /** Minimum world-unit/s speed required before emitting spray. */
  minSpeed?: number;
  /** Speed (world-units/s) mapped to full velocity intensity. */
  maxSpeed?: number;
}

const DEFAULT_CONFIG = {
  poolSize: 144,
  maxClearance: 22,
  intenseClearance: 10,
  minSpeed: 12,
  maxSpeed: 180,
};

/** Half-span from centerline to wingtip vortex source (ship wingspan is ±8.8 units). */
const WING_VORTEX_SPAN = 6.2;

function createShapeGeometry(shape: ParticleShape): THREE.BufferGeometry {
  switch (shape) {
    case 'puff':
      return new THREE.IcosahedronGeometry(1, 0);
    case 'droplet':
      return new THREE.OctahedronGeometry(1, 0);
    case 'shard':
    case 'flake':
    default:
      return new THREE.TetrahedronGeometry(1, 0);
  }
}

interface ShapePool {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  mesh: THREE.InstancedMesh;
  active: Uint8Array;
  /** 0 = large slow-rolling dust billow / mist, 1 = small fast grit shard / droplet */
  tier: Uint8Array;
  pos: Float32Array;
  vel: Float32Array;
  rot: Float32Array;
  rotVel: Float32Array;
  /** Per-particle slope plane anchor (refX, refY, refZ) + (slopeX, slopeZ) */
  planeRef: Float32Array;
  planeSlope: Float32Array;
  age: Float32Array;
  life: Float32Array;
  scale: Float32Array;
  gravity: Float32Array;
  cursor: number;
}

/**
 * Low-poly, single-draw-call (per active particle shape) ground-effect spray system.
 * Features:
 *   1. Lifted airborne dust color matched to terrain + subtle horizon haze contrast.
 *   2. Twin V-wake geometry + bank-aware wingtip kicks when one wing dips low.
 *   3. Two-tier dust hierarchy: big slow-rolling billows (~65%) + small fast grit (~35%).
 *   4. NOS / boost blast surge when thrusting near terrain.
 *   5. Slope-aligned ground plane clamping & bounce so particles skim over hills.
 */
export class GroundEffectParticles {
  public readonly group = new THREE.Group();
  private readonly cfg: Required<GroundEffectConfig>;
  private readonly pools = new Map<ParticleShape, ShapePool>();
  private emitAccumulator = 0;

  // Scratch math objects — zero per-frame allocations
  private readonly dummy = new THREE.Object3D();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly shipRightWorld = new THREE.Vector3();
  private readonly tintColor = new THREE.Color();
  private readonly finalColor = new THREE.Color();
  private readonly liftTarget = new THREE.Color();
  private readonly hideMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private lastEmitSide = 1;

  constructor(config: GroundEffectConfig = {}) {
    this.cfg = {
      poolSize: config.poolSize ?? DEFAULT_CONFIG.poolSize,
      maxClearance: config.maxClearance ?? DEFAULT_CONFIG.maxClearance,
      intenseClearance: config.intenseClearance ?? DEFAULT_CONFIG.intenseClearance,
      minSpeed: config.minSpeed ?? DEFAULT_CONFIG.minSpeed,
      maxSpeed: config.maxSpeed ?? DEFAULT_CONFIG.maxSpeed,
    };
  }

  private getOrCreatePool(shape: ParticleShape): ShapePool {
    const existing = this.pools.get(shape);
    if (existing) return existing;

    const count = this.cfg.poolSize;
    const geometry = createShapeGeometry(shape);
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: shape === 'droplet' ? 0.2 : 0.86,
      metalness: shape === 'droplet' ? 0.08 : 0.0,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, this.hideMatrix);
      mesh.setColorAt(i, this.finalColor.setHex(0xffffff));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);

    const pool: ShapePool = {
      geometry,
      material,
      mesh,
      active: new Uint8Array(count),
      tier: new Uint8Array(count),
      pos: new Float32Array(count * 3),
      vel: new Float32Array(count * 3),
      rot: new Float32Array(count * 3),
      rotVel: new Float32Array(count * 3),
      planeRef: new Float32Array(count * 3),
      planeSlope: new Float32Array(count * 2),
      age: new Float32Array(count),
      life: new Float32Array(count),
      scale: new Float32Array(count),
      gravity: new Float32Array(count),
      cursor: 0,
    };
    this.pools.set(shape, pool);
    return pool;
  }

  private spawn(
    shipPos: THREE.Vector3,
    shipQuat: THREE.Quaternion,
    speedWorld: number,
    proximity: number,
    speedFactor: number,
    surface: GroundEffectSample,
    boosting: boolean,
    leftClearance: number,
    rightClearance: number,
  ) {
    const mat = SURFACE_MATERIALS[surface.materialId];
    const pool = this.getOrCreatePool(mat.particleShape);
    const i = pool.cursor;
    pool.cursor = (pool.cursor + 1) % this.cfg.poolSize;

    const slopeX = surface.slopeX ?? 0;
    const slopeZ = surface.slopeZ ?? 0;

    // Derive horizontal forward & right vectors from ship heading
    this.fwd.set(0, 0, 1).applyQuaternion(shipQuat);
    this.fwd.y = 0;
    if (this.fwd.lengthSq() < 1e-4) this.fwd.set(0, 0, 1);
    this.fwd.normalize();
    this.right.set(-this.fwd.z, 0, this.fwd.x);

    // 2. Twin V-wake side selection with bank-aware bias toward the lower wingtip
    const wingDiff = THREE.MathUtils.clamp((rightClearance - leftClearance) / 10, -1, 1);
    // wingDiff > 0 means left wing is closer to ground -> favor side = -1
    const leftProb = THREE.MathUtils.clamp(0.5 + wingDiff * 0.36, 0.14, 0.86);
    const useBankBias = Math.abs(wingDiff) > 0.12;
    const side = useBankBias
      ? (Math.random() < leftProb ? -1 : 1)
      : (this.lastEmitSide = -this.lastEmitSide);

    // 3. Two-tier dust hierarchy: ~65% big slow billows (0), ~35% small fast grit (1)
    const isGrit = Math.random() < 0.35;
    pool.tier[i] = isGrit ? 1 : 0;

    // Lateral offset forms twin expanding V-wake behind the wings/nacelles
    const boostMult = boosting ? 1.32 : 1.0;
    const lateralSpan = (2.1 + Math.random() * (WING_VORTEX_SPAN - 1.2)) * side;
    const aftOffset = -(1.8 + Math.random() * 4.2);

    const dx = this.right.x * lateralSpan + this.fwd.x * aftOffset;
    const dz = this.right.z * lateralSpan + this.fwd.z * aftOffset;
    const groundAtSpawn = surface.height + dx * slopeX + dz * slopeZ;

    const i3 = i * 3;
    const i2 = i * 2;
    pool.pos[i3] = shipPos.x + dx;
    pool.pos[i3 + 1] = groundAtSpawn + (isGrit ? 0.28 : 0.55) + Math.random() * 0.35;
    pool.pos[i3 + 2] = shipPos.z + dz;

    // 5. Anchor local slope plane so particles skim/bounce cleanly across hills
    pool.planeRef[i3] = pool.pos[i3];
    pool.planeRef[i3 + 1] = groundAtSpawn;
    pool.planeRef[i3 + 2] = pool.pos[i3 + 2];
    pool.planeSlope[i2] = slopeX;
    pool.planeSlope[i2 + 1] = slopeZ;

    // Outward V-wake velocity: billows drift wide & linger; grit rockets sideways & arcs down
    const wingCloseBoost = (side < 0 ? leftClearance : rightClearance) < 10 ? 1.2 : 1.0;
    const intensity = (0.5 + 0.5 * proximity) * wingCloseBoost;
    const baseOut = (11 + speedFactor * 22) * intensity * mat.speedMultiplier * boostMult;
    const outwardSpeed = baseOut * (isGrit ? 1.32 : 0.92) * (0.78 + Math.random() * 0.44);
    const backWake = -Math.min(26, speedWorld * 0.18) * (boosting ? 1.28 : 1.0) * (isGrit ? 0.85 : 1.1);
    const fanJitter = (Math.random() - 0.5) * (0.35 + mat.spread * 0.4);

    const dirX = this.right.x * side + this.fwd.x * fanJitter;
    const dirZ = this.right.z * side + this.fwd.z * fanJitter;

    pool.vel[i3] = dirX * outwardSpeed + this.fwd.x * backWake;
    pool.vel[i3 + 1] =
      mat.buoyancy *
      (isGrit ? 1.12 : 0.82) *
      (0.7 + Math.random() * 0.6) *
      (0.55 + 0.45 * speedFactor) *
      (boosting ? 1.18 : 1.0);
    pool.vel[i3 + 2] = dirZ * outwardSpeed + this.fwd.z * backWake;

    pool.rot[i3] = Math.random() * Math.PI * 2;
    pool.rot[i3 + 1] = Math.random() * Math.PI * 2;
    pool.rot[i3 + 2] = Math.random() * Math.PI * 2;
    const spin = isGrit ? 10 : 4.2;
    pool.rotVel[i3] = (Math.random() - 0.5) * spin;
    pool.rotVel[i3 + 1] = (Math.random() - 0.5) * spin;
    pool.rotVel[i3 + 2] = (Math.random() - 0.5) * spin;

    pool.age[i] = 0;
    pool.life[i] = mat.lifetime * (isGrit ? 0.72 : 1.18) * (0.78 + Math.random() * 0.44);
    const tierScale = isGrit ? (0.38 + Math.random() * 0.27) : (1.12 + Math.random() * 0.48);
    pool.scale[i] =
      THREE.MathUtils.lerp(mat.scaleMin, mat.scaleMax, Math.random()) *
      tierScale *
      (0.62 + 0.52 * intensity) *
      (boosting && !isGrit ? 1.18 : 1.0);
    pool.gravity[i] = mat.gravity * (isGrit ? 1.45 : 0.55);
    pool.active[i] = 1;

    // 1. Brighter airborne dust contrast (never darken below dark/night terrain)
    this.tintColor.set(mat.colorTint);
    this.finalColor.copy(surface.color);
    if (isGrit) {
      // Grit reads as crisp solid fragments slightly tinted toward the material preset
      this.finalColor.lerp(this.tintColor, 0.28).multiplyScalar(0.88 + Math.random() * 0.2);
    } else {
      // Billows catch backlit/scattered light — lift brightness gently toward material tint & horizon haze
      this.liftTarget.copy(this.tintColor);
      if (surface.hazeColor) this.liftTarget.lerp(surface.hazeColor, 0.35);
      this.finalColor.lerp(this.liftTarget, 0.48);
      // Ensure dark volcanic/night dust stays legible without blowing out bloom
      this.finalColor.offsetHSL(0, -0.05, 0.1 + Math.random() * 0.06);
      this.finalColor.r = Math.min(0.95, this.finalColor.r);
      this.finalColor.g = Math.min(0.95, this.finalColor.g);
      this.finalColor.b = Math.min(0.95, this.finalColor.b);
    }
    pool.mesh.setColorAt(i, this.finalColor);
    if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
  }

  public update(
    dt: number,
    shipPos: THREE.Vector3,
    shipQuat: THREE.Quaternion,
    speedWorld: number,
    surface: GroundEffectSample,
    effectsIntensity = 1,
    reducedMotion = false,
    boosting = false,
  ) {
    const safeDt = Math.max(0, Math.min(dt, 0.1));
    const slopeX = surface.slopeX ?? 0;
    const slopeZ = surface.slopeZ ?? 0;

    // Compute world-space left/right wing clearances relative to the local ground slope
    this.shipRightWorld.set(1, 0, 0).applyQuaternion(shipQuat);
    const wx = this.shipRightWorld.x * WING_VORTEX_SPAN;
    const wy = this.shipRightWorld.y * WING_VORTEX_SPAN;
    const wz = this.shipRightWorld.z * WING_VORTEX_SPAN;
    const rightClearance = (shipPos.y + wy) - (surface.height + wx * slopeX + wz * slopeZ);
    const leftClearance = (shipPos.y - wy) - (surface.height - wx * slopeX - wz * slopeZ);
    const centerClearance = shipPos.y - surface.height;
    // Allow bank-dipping wingtips to trigger dust slightly earlier than center height alone
    const effectiveClearance = Math.min(centerClearance, leftClearance, rightClearance);

    const canEmit =
      !reducedMotion &&
      effectsIntensity > 0.01 &&
      effectiveClearance >= -2 &&
      effectiveClearance < this.cfg.maxClearance &&
      speedWorld >= this.cfg.minSpeed;

    if (canEmit) {
      const proximity = 1 - THREE.MathUtils.smoothstep(effectiveClearance, this.cfg.intenseClearance, this.cfg.maxClearance);
      const speedFactor = THREE.MathUtils.clamp((speedWorld - this.cfg.minSpeed) / (this.cfg.maxSpeed - this.cfg.minSpeed), 0, 1);
      // 4. NOS / boost blast surge boosts emission rate and intensity near terrain
      const boostRate = boosting ? 1.55 : 1.0;
      const rate = (22 + 78 * proximity * (0.35 + 0.65 * speedFactor)) * boostRate * effectsIntensity;
      this.emitAccumulator = Math.min(14, this.emitAccumulator + rate * safeDt);
      const toSpawn = Math.floor(this.emitAccumulator);
      this.emitAccumulator -= toSpawn;
      for (let s = 0; s < toSpawn; s++) {
        this.spawn(shipPos, shipQuat, speedWorld, proximity, speedFactor, surface, boosting, leftClearance, rightClearance);
      }
    } else {
      this.emitAccumulator = 0;
    }

    for (const pool of this.pools.values()) {
      let dirty = false;
      for (let i = 0; i < this.cfg.poolSize; i++) {
        if (!pool.active[i]) continue;
        dirty = true;
        pool.age[i] += safeDt;
        const life = pool.life[i];
        if (pool.age[i] >= life) {
          pool.active[i] = 0;
          pool.mesh.setMatrixAt(i, this.hideMatrix);
          continue;
        }
        const i3 = i * 3;
        const i2 = i * 2;
        const isGrit = pool.tier[i] === 1;

        pool.vel[i3 + 1] -= pool.gravity[i] * safeDt;
        // Billows experience more air drag so they curl outward and hang softly behind the wing
        const drag = Math.max(0, 1 - (isGrit ? 0.9 : 2.1) * safeDt);
        pool.vel[i3] *= drag;
        pool.vel[i3 + 2] *= drag;

        pool.pos[i3] += pool.vel[i3] * safeDt;
        pool.pos[i3 + 1] += pool.vel[i3 + 1] * safeDt;
        pool.pos[i3 + 2] += pool.vel[i3 + 2] * safeDt;

        // 5. Clamp & gently bounce along the local ground slope plane so nothing sinks into hills
        const floorY =
          pool.planeRef[i3 + 1] +
          (pool.pos[i3] - pool.planeRef[i3]) * pool.planeSlope[i2] +
          (pool.pos[i3 + 2] - pool.planeRef[i3 + 2]) * pool.planeSlope[i2 + 1] +
          (isGrit ? 0.16 : 0.32);
        if (pool.pos[i3 + 1] < floorY) {
          pool.pos[i3 + 1] = floorY;
          if (pool.vel[i3 + 1] < 0) {
            pool.vel[i3 + 1] = Math.abs(pool.vel[i3 + 1]) * (isGrit ? 0.32 : 0.08);
            pool.vel[i3] *= isGrit ? 0.84 : 0.92;
            pool.vel[i3 + 2] *= isGrit ? 0.84 : 0.92;
          }
        }

        pool.rot[i3] += pool.rotVel[i3] * safeDt;
        pool.rot[i3 + 1] += pool.rotVel[i3 + 1] * safeDt;
        pool.rot[i3 + 2] += pool.rotVel[i3 + 2] * safeDt;

        const t = pool.age[i] / life;
        // Billows swell softly before dissipating; grit pops sharp and shrinks down quickly
        const envelope = isGrit
          ? (t < 0.08 ? t / 0.08 : Math.max(0, 1 - (t - 0.08) / 0.92))
          : (t < 0.2 ? 0.35 + 0.65 * (t / 0.2) : Math.max(0, 1 - (t - 0.2) / 0.8));
        const s = pool.scale[i] * envelope;

        this.dummy.position.set(pool.pos[i3], pool.pos[i3 + 1], pool.pos[i3 + 2]);
        this.dummy.rotation.set(pool.rot[i3], pool.rot[i3 + 1], pool.rot[i3 + 2]);
        this.dummy.scale.setScalar(Math.max(0.001, s));
        this.dummy.updateMatrix();
        pool.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      if (dirty) pool.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public getActiveCount(): number {
    let count = 0;
    for (const pool of this.pools.values()) {
      for (let i = 0; i < this.cfg.poolSize; i++) count += pool.active[i];
    }
    return count;
  }

  public getPoolCount(): number {
    return this.pools.size;
  }

  public dispose() {
    for (const pool of this.pools.values()) {
      this.group.remove(pool.mesh);
      pool.geometry.dispose();
      pool.material.dispose();
    }
    this.pools.clear();
  }
}
