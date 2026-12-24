// Seeded, chunked heightfield. WorldProfile chooses coherent landforms and colors.
// Domain-warped spatial regions blend continuously, independent of flight direction.
// Only the safe launch clearing is radial. getHeight interpolates rendered triangles
// and remains authoritative for collision and placement, even before chunks load.

import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { CONFIG } from './constants';
import { createWorld, WorldProfile } from './WorldProfile';
import { randomStream } from './Simulation';
import { resolveTerrainSurfaceMaterial, SurfaceMaterialId } from './SurfaceMaterials';

// ─── Helpers ─────────────────────────────────────────────────────────────────


/**
 * Deterministic pseudo-random from an integer seed.
 * Used so craters are placed identically every time a chunk is regenerated.
 */
function seededRandom(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface Crater {
  x: number;      // world-space X
  z: number;      // world-space Z
  radius: number; // radius of the bowl
  depth: number;  // depth at the center
}

export interface SurfaceSample {
  /** World-space surface Y (including terrain groupYOffset). */
  height: number;
  materialId: SurfaceMaterialId;
  color: THREE.Color;
}

// ─── TerrainManager ──────────────────────────────────────────────────────────

export class TerrainManager {
  // Simplex noise instance — shared across all height queries
  public readonly seed: number;
  private noise2D: ReturnType<typeof createNoise2D>;

  // Active chunks keyed by "cx,cz" string
  private chunks: Map<string, THREE.Group> = new Map();

  // Shared material & rock GPU assets reused across all streamed chunks.
  private terrainMaterial: THREE.MeshStandardMaterial;
  private rockGeometry: THREE.DodecahedronGeometry;
  private rockMaterial: THREE.MeshStandardMaterial;
  private readonly rockTransform = new THREE.Object3D();
  private readonly rockTint = new THREE.Color();
  private lastChunkX = Number.NaN;
  private lastChunkZ = Number.NaN;
  private hasPendingChunks = true;

  // Crater storage per chunk (deterministic, so re-creating a chunk is consistent)
  private craters: Map<string, Crater[]> = new Map();

  private currentRegion = -1;
  private regionNoise: ReturnType<typeof createNoise2D>;
  private heightCache = new Map<string, number>();
  public readonly world: WorldProfile;
  public onBiomeChange?: (name: string) => void;

  // ── Constructor ──────────────────────────────────────────────────────────

  constructor(world: WorldProfile | number = createWorld()) {
    this.world = typeof world === 'number' ? createWorld(world) : world;
    this.seed = this.world.seed;
    this.noise2D = createNoise2D(randomStream(this.seed));
    this.regionNoise = createNoise2D(randomStream(this.seed ^ 0xabcdef));

    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xffffff,  // neutral tint — vertex colours drive everything
      flatShading: true,
      roughness: CONFIG.terrain.material.roughness,
      metalness: CONFIG.terrain.material.metalness,
    });
    this.rockGeometry = new THREE.DodecahedronGeometry(1, 0);
    this.rockMaterial = new THREE.MeshStandardMaterial({ color: this.world.terrain.colors[1], flatShading: true, roughness: 0.95 });
  }

  // ── Public API ───────────────────────────────────────────────────────────

  /**
   * Called every frame by GameEngine.
   * Loads nearby chunks, unloads distant ones, and advances the biome transition.
   *
   * @param playerPos - Ship world position
   * @param scene     - THREE scene to add/remove chunks
   * @param _distance - Legacy caller compatibility; regions use position, not distance.
   */
  public update(playerPos: THREE.Vector3, scene: THREE.Scene, _distance?: number) {
    this.unloadDistantChunks(playerPos, scene);
    this.loadChunksAroundPlayer(playerPos, scene);
    this.advanceBiomeTransition(playerPos);
    // Height queries may precede rendering. Bound their deterministic cache too.
    if (this.craters.size > 256) this.craters.clear();
  }

  /**
   * Carve a jagged, scorched impact crater into loaded terrain chunks around (worldX, worldZ)
   * when the spacecraft slams into a ridge or valley floor. Visual-only (flight already ended).
   */
  public deformImpact(worldX: number, worldZ: number, radius = 28, depth = 12): number {
    const { chunkSize } = CONFIG.terrain;
    const minCx = Math.floor((worldX - radius + chunkSize / 2) / chunkSize);
    const maxCx = Math.floor((worldX + radius + chunkSize / 2) / chunkSize);
    const minCz = Math.floor((worldZ - radius + chunkSize / 2) / chunkSize);
    const maxCz = Math.floor((worldZ + radius + chunkSize / 2) / chunkSize);

    const charColor = new THREE.Color(0x161316);
    const emberColor = new THREE.Color(0x6e2e18);
    const vertColor = new THREE.Color();
    const rockMat = new THREE.Matrix4();
    const rockPos = new THREE.Vector3();
    const rockQuat = new THREE.Quaternion();
    const rockScale = new THREE.Vector3();
    let deformedVertices = 0;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const group = this.chunks.get(`${cx},${cz}`);
        if (!group) continue;
        const originX = cx * chunkSize;
        const originZ = cz * chunkSize;

        for (const child of group.children) {
          if (child instanceof THREE.InstancedMesh) {
            let rockDirty = false;
            for (let i = 0; i < child.count; i++) {
              child.getMatrixAt(i, rockMat);
              rockMat.decompose(rockPos, rockQuat, rockScale);
              const dx = rockPos.x + originX - worldX;
              const dz = rockPos.z + originZ - worldZ;
              const dist = Math.hypot(dx, dz);
              if (dist < radius) {
                // Blast nearby rocks outward and sink them into the rubble so none float over the crater.
                const push = (1 - dist / radius) * 9;
                const inv = dist > 0.01 ? 1 / dist : 1;
                rockPos.x += dx * inv * push;
                rockPos.z += dz * inv * push;
                rockPos.y -= depth * (1 - dist / radius) * 0.65;
                rockScale.multiplyScalar(0.65);
                rockMat.compose(rockPos, rockQuat, rockScale);
                child.setMatrixAt(i, rockMat);
                rockDirty = true;
              }
            }
            if (rockDirty) child.instanceMatrix.needsUpdate = true;
            continue;
          }

          if (!(child instanceof THREE.Mesh)) continue;
          const geo = child.geometry;
          const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
          const col = geo.attributes.color as THREE.BufferAttribute | undefined;
          if (!pos || !col) continue;

          let dirty = false;
          for (let i = 0; i < pos.count; i++) {
            const wx = pos.getX(i) + originX;
            const wz = pos.getZ(i) + originZ;
            const dist = Math.hypot(wx - worldX, wz - worldZ);
            if (dist >= radius) continue;

            const norm = dist / radius;
            const jag = 0.82 + 0.36 * Math.abs(Math.sin(wx * 0.37 + wz * 0.51));
            if (norm < 0.72) {
              const bowl = 1 - (norm / 0.72) ** 2;
              pos.setY(i, pos.getY(i) - depth * bowl * jag);
            } else {
              // Fractured upturned rubble rim around the crater perimeter
              const rim = Math.sin(((norm - 0.72) / 0.28) * Math.PI);
              pos.setY(i, pos.getY(i) + 2.0 * rim * jag);
            }

            // Scorch & char vertex colors inside the blast zone so the broken crater reads unmistakably.
            vertColor.fromBufferAttribute(col, i);
            if (norm < 0.62) {
              const scorch = (1 - norm / 0.62) * 0.94;
              vertColor.lerp(charColor, scorch);
            } else {
              const ember = (1 - (norm - 0.62) / 0.38) * 0.52;
              vertColor.lerp(emberColor, ember);
            }
            col.setXYZ(i, vertColor.r, vertColor.g, vertColor.b);
            dirty = true;
            deformedVertices++;
          }

          if (dirty) {
            pos.needsUpdate = true;
            col.needsUpdate = true;
            geo.computeVertexNormals();
          }
        }
      }
    }
    return deformedVertices;
  }

  /**
   * Returns the terrain height at any world (x, z) coordinate.
   * This is the single source of truth — used for collision detection,
   * object placement, and camera floor clamping.
   *
   * The height is computed by:
   *   1. Finding the neighboring spatial landform regions
   *   2. Sampling FBM noise with the world's terrain parameters
   *   3. Lerping the results using the spatial transition factor
   *   4. Subtracting any crater depressions that overlap this point
   */
  public getHeight(x: number, z: number): number {
    // Interpolate the same triangle diagonal used by PlaneGeometry.
    const step = CONFIG.terrain.chunkSize / CONFIG.terrain.chunkRes;
    const x0 = Math.floor(x / step) * step, z0 = Math.floor(z / step) * step;
    const u = (x - x0) / step, v = (z - z0) / step;
    const b = this.sampleHeight(x0 + step, z0);
    const c = this.sampleHeight(x0, z0 + step);
    if (u + v <= 1) return this.sampleHeight(x0, z0) * (1 - u - v) + b * u + c * v;
    return this.sampleHeight(x0 + step, z0 + step) * (u + v - 1) + b * (1 - v) + c * (1 - u);
  }

  /** A continuous spatial field, independent of travel direction or discovery order. */
  public getRegionAt(x: number, z: number): { idx: number; transition: number } {
    const scale = this.world.terrain.regionScale;
    const warp = this.regionNoise(x * scale * 0.4 + 82, z * scale * 0.4 - 37) * 0.7;
    const field = THREE.MathUtils.clamp((this.regionNoise(x * scale + warp, z * scale - warp) + 1) * 0.5, 0, 0.99999) * 2;
    const idx = Math.floor(field);
    return { idx, transition: THREE.MathUtils.smoothstep(field - idx, 0.25, 0.75) };
  }

  /**
   * Returns surface height (world-space), material preset ID, and sampled terrain color at (x, z).
   * Future liquid volumes (water, sulfur pools, lava) can override here when poolY > terrainY.
   */
  public getSurfaceAt(x: number, z: number, outColor = new THREE.Color()): SurfaceSample {
    const rawHeight = this.getHeight(x, z);
    const { idx, transition } = this.getRegionAt(x, z);
    const palette = this.world.terrain.colors;
    const nextColor = this.rockTint;
    outColor.set(palette[idx % palette.length]).lerp(nextColor.set(palette[(idx + 1) % palette.length]), transition);
    const elevation = THREE.MathUtils.clamp((rawHeight + 100) / 200, 0, 1);
    outColor.multiplyScalar(0.65 + elevation * 0.4 + this.noise2D(x * 0.015, z * 0.015) * 0.06);
    const formIndex = Math.min(this.world.terrain.forms.length - 1, idx + (transition > 0.5 ? 1 : 0));
    const materialId = resolveTerrainSurfaceMaterial(this.world.kind, this.world.terrain.forms[formIndex]);
    return {
      height: rawHeight + CONFIG.terrain.groupYOffset,
      materialId,
      color: outColor,
    };
  }

  private getDepartureBlend(x: number, z: number): number {
    const dep = CONFIG.terrain.departure;
    const padBlend = THREE.MathUtils.smoothstep(Math.hypot(x, z), dep.padRadius, dep.padBlendRadius);
    const backBlend = z < 0 ? THREE.MathUtils.smoothstep(-z, 0, dep.corridorBlendLength - dep.corridorLength) : 0;
    const forwardBlend = THREE.MathUtils.smoothstep(z, dep.corridorLength, dep.corridorBlendLength);
    const lateralBlend = THREE.MathUtils.smoothstep(Math.abs(x), dep.corridorHalfWidth, dep.corridorBlendWidth);
    const corridorBlend = Math.max(backBlend, forwardBlend, lateralBlend);
    return Math.min(padBlend, corridorBlend);
  }

  private sampleHeight(x: number, z: number): number {
    const key = x + ',' + z;
    const cached = this.heightCache.get(key);
    if (cached !== undefined) return cached;
    const { idx, transition } = this.getRegionAt(x, z);
    const h1 = this.sampleLandform(x, z, idx), h2 = this.sampleLandform(x, z, idx + 1);
    const broad = this.regionNoise(x * 0.0009, z * 0.0009) * 16;
    let height = THREE.MathUtils.lerp(h1, h2, transition) + broad - this.getCraterDepression(x, z);
    // Keep the launch pad and forward +Z departure corridor flat past the cloud-break drop.
    const dep = CONFIG.terrain.departure;
    const clearing = this.getDepartureBlend(x, z);
    height = THREE.MathUtils.lerp(dep.floorHeight + this.noise2D(x * 0.005, z * 0.005) * dep.rippleAmplitude, height, clearing);
    if (this.heightCache.size > 16000) this.heightCache.clear();
    this.heightCache.set(key, height);
    return height;
  }

  private sampleLandform(x: number, z: number, region: number): number {
    const terrain = this.world.terrain;
    const form = terrain.forms[Math.min(region, terrain.forms.length - 1)];
    const f = terrain.frequency;
    const n = this.sampleFBM(x, z, 0.003 * f, 3, form === 'ridge');
    let h = form === 'plain' ? n * 14 : form === 'hills' ? Math.pow(n, 1.4) * 65 : Math.pow(n, 1.6) * 125;
    if (this.world.kind === 'desert') {
      if (form === 'plain') h += Math.sin(x * 0.014 * f + this.noise2D(x * 0.002, z * 0.002) * 2) * 3;
      if (form === 'hills') h = THREE.MathUtils.smoothstep(n, 0.25, 0.72) * 60;
    }
    if (this.world.kind === 'mineral' && form !== 'plain') {
      const shelves = n * 5;
      h = (Math.floor(shelves) + THREE.MathUtils.smoothstep(shelves % 1, 0.2, 0.85)) * (form === 'ridge' ? 22 : 13);
    }
    if (this.world.kind === 'volcanic' && form === 'plain') h -= Math.pow(Math.max(0, 1 - n * 2), 2) * 25;
    if (this.world.kind === 'canyon') {
      // Stratified mesa steps with steep eroded canyon walls
      const steps = n * 4;
      if (form === 'hills') h = (Math.floor(steps) + THREE.MathUtils.smoothstep(steps % 1, 0.35, 0.65)) * 16;
      if (form === 'ridge') h = Math.pow(n, 1.35) * 118 - (n < 0.28 ? (0.28 - n) * 45 : 0);
    }
    if (this.world.kind === 'tundra') {
      // Rolling sub-arctic moors breaking into sharp granite crags
      if (form === 'plain') h = n * 18 + Math.sin(x * 0.008 * f + z * 0.006 * f) * 2.5;
      if (form === 'ridge') h = Math.pow(n, 1.75) * 132;
    }
    return h * terrain.amplitude + CONFIG.terrain.baseHeight;
  }

  // ── Chunk lifecycle ──────────────────────────────────────────────────────

  /** Load any missing chunks within renderDist of the player. */
  private loadChunksAroundPlayer(playerPos: THREE.Vector3, scene: THREE.Scene) {
    const { chunkSize, renderDist } = CONFIG.terrain;
    const px = Math.floor((playerPos.x + chunkSize / 2) / chunkSize);
    const pz = Math.floor((playerPos.z + chunkSize / 2) / chunkSize);

    if (px === this.lastChunkX && pz === this.lastChunkZ && !this.hasPendingChunks) return;

    const pending: [number, number][] = [];
    for (let x = px - renderDist; x <= px + renderDist; x++) {
      for (let z = pz - renderDist; z <= pz + renderDist; z++) {
        const key = `${x},${z}`;
        if (!this.chunks.has(key)) {
          pending.push([x, z]);
        }
      }
    }
    this.lastChunkX = px;
    this.lastChunkZ = pz;
    if (pending.length === 0) {
      this.hasPendingChunks = false;
      return;
    }
    pending.sort((a, b) => ((a[0] - px) ** 2 + (a[1] - pz) ** 2) - ((b[0] - px) ** 2 + (b[1] - pz) ** 2));
    const budget = this.chunks.size === 0 ? 9 : CONFIG.terrain.chunksPerFrame;
    const toBuild = pending.slice(0, budget);
    for (const [x, z] of toBuild) this.chunks.set(`${x},${z}`, this.buildChunk(x, z, scene));
    this.hasPendingChunks = pending.length > toBuild.length;
  }

  /** Remove chunks that have moved outside the render distance. */
  private unloadDistantChunks(playerPos: THREE.Vector3, scene: THREE.Scene) {
    const { chunkSize, renderDist } = CONFIG.terrain;
    const px = Math.floor((playerPos.x + chunkSize / 2) / chunkSize);
    const pz = Math.floor((playerPos.z + chunkSize / 2) / chunkSize);
    if (px === this.lastChunkX && pz === this.lastChunkZ) return;

    for (const [key, group] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - px) > renderDist || Math.abs(cz - pz) > renderDist) {
        scene.remove(group);
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (obj.geometry !== this.rockGeometry) obj.geometry.dispose();
            if (obj.material !== this.terrainMaterial && obj.material !== this.rockMaterial) {
              if (Array.isArray(obj.material)) {
                obj.material.forEach((m) => m.dispose());
              } else {
                obj.material.dispose();
              }
            }
          }
        });
        this.chunks.delete(key);
        this.craters.delete(key);
      }
    }
  }

  /**
   * Tear down all terrain: remove every chunk from the scene, dispose its
   * geometries/materials, free the shared surface material, and clear state maps.
   * Called by GameEngine.dispose() when a game session ends.
   */
  public dispose(scene: THREE.Scene) {
    for (const [, group] of this.chunks) {
      scene.remove(group);
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry !== this.rockGeometry) obj.geometry.dispose();
          if (obj.material !== this.terrainMaterial && obj.material !== this.rockMaterial) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => m.dispose());
          }
        }
      });
    }
    this.terrainMaterial.dispose();
    this.rockGeometry.dispose();
    this.rockMaterial.dispose();
    this.chunks.clear();
    this.craters.clear();
    this.heightCache.clear();
  }

  /**
   * Build a single terrain chunk: heightmapped plane + rocks + craters.
   *
   * @param cx - Chunk grid X index
   * @param cz - Chunk grid Z index
   */
  private buildChunk(cx: number, cz: number, scene: THREE.Scene): THREE.Group {
    const group = new THREE.Group();
    const { chunkSize, chunkRes } = CONFIG.terrain;

    // ── Terrain mesh ───────────────────────────────────────────────────────
    const mesh = this.buildTerrainMesh(cx, cz, chunkSize, chunkRes);
    group.add(mesh);

    // ── Decorations (rocks, craters) ───────────────────────────────────────
    const chunkBiome = this.getBiomeForChunk(cx, cz);

    if (chunkBiome.terrainType === 'FLAT' || chunkBiome.terrainType === 'HILLS') {
      this.scatterRocks(group, cx, cz, chunkSize);
    }

    if (chunkBiome.terrainType === 'FLAT') {
      this.generateCraters(cx, cz, chunkSize);
    }

    // Position in world space (groupYOffset shifts the whole grid vertically)
    group.position.set(cx * chunkSize, CONFIG.terrain.groupYOffset, cz * chunkSize);
    scene.add(group);
    return group;
  }

  /** Create the heightmapped PlaneGeometry mesh for one chunk. */
  private buildTerrainMesh(cx: number, cz: number, chunkSize: number, chunkRes: number): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, chunkRes, chunkRes);
    geo.rotateX(-Math.PI / 2); // lay flat on the XZ plane

    // Pass 1 — displace each vertex vertically using getHeight()
    const pos = geo.attributes.position;
    for (let row = 0; row <= chunkRes; row++) {
      for (let col = 0; col <= chunkRes; col++) {
        const worldX = (col / chunkRes - 0.5) * chunkSize + cx * chunkSize;
        const worldZ = (row / chunkRes - 0.5) * chunkSize + cz * chunkSize;
        pos.setY(row * (chunkRes + 1) + col, this.sampleHeight(worldX, worldZ));
      }
    }
    geo.computeVertexNormals();

    const vertexCount = pos.count;
    const colorData   = new Float32Array(vertexCount * 3);

    // World-space color is stable across chunk boundaries and revisits.
    const color = new THREE.Color();
    const nextColor = new THREE.Color();
    for (let i = 0; i < vertexCount; i++) {
      const wx = pos.getX(i) + cx * chunkSize, wz = pos.getZ(i) + cz * chunkSize;
      const { idx, transition } = this.getRegionAt(wx, wz);
      const palette = this.world.terrain.colors;
      color.set(palette[idx % palette.length]).lerp(nextColor.set(palette[(idx + 1) % palette.length]), transition);
      const elevation = THREE.MathUtils.clamp((pos.getY(i) + 100) / 200, 0, 1);
      color.multiplyScalar(0.65 + elevation * 0.4 + this.noise2D(wx * 0.015, wz * 0.015) * 0.06);
      color.toArray(colorData, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colorData, 3));

    const mesh = new THREE.Mesh(geo, this.terrainMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // ── Rock generation ──────────────────────────────────────────────────────

  /** Scatter family-aware rock clusters across the chunk (spires on ice, monoliths on volcanic, mesas on canyon, etc.). */
  private scatterRocks(group: THREE.Group, cx: number, cz: number, chunkSize: number) {
    const { rocks } = CONFIG.terrain;
    const random = randomStream(this.seed ^ (cx * 73856093) ^ (cz * 19349663));
    const kind = this.world.kind;
    // Family-tuned rock silhouettes [widthScale, heightMin, heightRange, countBias]
    const profile: [number, number, number, number] =
      kind === 'ice'      ? [0.75, 1.35, 1.45, 0]  : // tall fractured glacial spires
      kind === 'volcanic' ? [1.35, 0.90, 1.15, 4]  : // broad dark basalt monoliths
      kind === 'canyon'   ? [1.45, 0.55, 0.65, 2]  : // flat-topped stratified sandstone slabs
      kind === 'tundra'   ? [1.15, 0.50, 0.55, 3]  : // low glacial erratic boulders
      kind === 'mineral'  ? [0.85, 1.10, 1.10, 1]  : // angular crystalline outcrops
                            [1.10, 0.70, 0.95, 0];   // desert wind-eroded hoodoos
    const count = Math.max(8, 12 + profile[3] + Math.floor(random() * 14));
    const instances = new THREE.InstancedMesh(this.rockGeometry, this.rockMaterial, count);
    const transform = this.rockTransform;
    const tint = this.rockTint;
    for (let i = 0; i < count; i++) {
      const x = (random() - 0.5) * chunkSize * rocks.clusterSpread;
      const z = (random() - 0.5) * chunkSize * rocks.clusterSpread;
      const size = rocks.minScale + random() * (rocks.maxScale - rocks.minScale);
      const sx = size * profile[0] * (0.85 + random() * 0.35);
      const sy = size * (profile[1] + random() * profile[2]);
      const sz = size * profile[0] * (0.85 + random() * 0.35);
      transform.position.set(x, this.getHeight(x + cx * chunkSize, z + cz * chunkSize) + sy * 0.25, z);
      transform.scale.set(sx, sy, sz);
      transform.rotation.set(random() * 0.4, random() * Math.PI, random() * 0.4);
      transform.updateMatrix();
      instances.setMatrixAt(i, transform.matrix);
      instances.setColorAt(i, tint.setScalar(0.68 + random() * 0.34));
    }
    instances.castShadow = true;
    instances.receiveShadow = true;
    group.add(instances);
  }

  // ── Crater generation ────────────────────────────────────────────────────

  /**
   * Deterministically generate craters for a FLAT chunk (if not already cached).
   * Uses seeded random so the same chunk always gets the same craters.
   */
  private generateCraters(cx: number, cz: number, chunkSize: number) {
    const key = `${cx},${cz}`;
    if (this.craters.has(key)) return;

    const { craters } = CONFIG.terrain;
    const craterList: Crater[] = [];

    // Hash chunk coords into a seed
    const seed = cx * 73856093 ^ cz * 19349663 ^ this.seed;
    const roll = seededRandom(seed);

    if (roll < craters.chance && this.getBiomeForChunk(cx, cz).terrainType === 'FLAT') {
      const count = seededRandom(seed + 1) < 0.5 ? 1 : 2;

      for (let i = 0; i < count; i++) {
        const rx     = seededRandom(seed + 10 + i * 4);
        const rz     = seededRandom(seed + 11 + i * 4);
        const rRad   = seededRandom(seed + 12 + i * 4);
        const rDepth = seededRandom(seed + 13 + i * 4);

        craterList.push({
          x:      cx * chunkSize + (rx - 0.5) * chunkSize * craters.placementArea,
          z:      cz * chunkSize + (rz - 0.5) * chunkSize * craters.placementArea,
          radius: craters.minRadius + rRad * (craters.maxRadius - craters.minRadius),
          depth:  craters.minDepth + rDepth * (craters.maxDepth - craters.minDepth),
        });
      }
    }

    this.craters.set(key, craterList);
  }

  /**
   * Sum crater depressions at a world point.
   * Checks the chunk containing (x, z) plus its 8 neighbors,
   * since a crater near a chunk edge can spill into adjacent chunks.
   */
  private getCraterDepression(x: number, z: number): number {
    const { chunkSize } = CONFIG.terrain;
    const cx = Math.floor((x + chunkSize / 2) / chunkSize);
    const cz = Math.floor((z + chunkSize / 2) / chunkSize);
    let depression = 0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        this.generateCraters(cx + dx, cz + dz, chunkSize);
        const list = this.craters.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;

        for (const crater of list) {
          const distSq = (x - crater.x) ** 2 + (z - crater.z) ** 2;
          const radiusSq = crater.radius * crater.radius;
          if (distSq >= radiusSq) continue;

          // Smooth bowl falloff: depth × (1 − (d/r)²)²
          const norm = distSq / radiusSq;       // (d/r)² — already squared
          const falloff = (1 - norm);            // 1 − (d/r)²
          depression += crater.depth * falloff * falloff;
        }
      }
    }

    return depression;
  }

  // ── Noise / height helpers ───────────────────────────────────────────────

  /**
   * Fractal Brownian Motion (FBM) noise.
   *
   * Stacks multiple octaves of simplex noise at increasing frequency
   * and decreasing amplitude to produce natural-looking terrain.
   *
   * When `ridged` is true, the noise is folded (abs + invert + square)
   * to create sharp mountain ridgelines instead of smooth undulations.
   *
   * @returns Normalized value in roughly [0, 1]
   */
  private sampleFBM(x: number, z: number, freq: number, octaves: number, ridged: boolean): number {
    const { amplitudeDecay, frequencyMultiplier } = CONFIG.terrain.noise;
    let value = 0;
    let amplitude = 1;
    let f = freq;
    let totalWeight = 0;

    for (let i = 0; i < octaves; i++) {
      let n = this.noise2D(x * f, z * f);

      if (ridged) {
        // Fold the noise: abs removes valleys, invert flips,
        // squaring sharpens the remaining peaks into ridges
        n = 1.0 - Math.abs(n);
        n = n * n;
      } else {
        // Remap [-1, 1] → [0, 1]
        n = (n + 1) / 2;
      }

      value += n * amplitude;
      totalWeight += amplitude;
      amplitude *= amplitudeDecay;
      f *= frequencyMultiplier;
    }

    return value / totalWeight;
  }

  private getBiomeForChunk(cx: number, cz: number) {
    const { idx, transition } = this.getRegionAt(cx * CONFIG.terrain.chunkSize, cz * CONFIG.terrain.chunkSize);
    const form = this.world.terrain.forms[idx + (transition > 0.5 ? 1 : 0)];
    return { terrainType: form === 'plain' ? 'FLAT' : form === 'hills' ? 'HILLS' : 'MOUNTAINS' };
  }

  private advanceBiomeTransition(playerPos: THREE.Vector3) {
    const region = this.getRegionAt(playerPos.x, playerPos.z);
    // Hysteresis avoids announcements flickering while skimming a region boundary.
    const inDeparture = this.getDepartureBlend(playerPos.x, playerPos.z) < 0.85;
    const idx = inDeparture ? -2
      : region.idx + (region.transition > 0.6 ? 1 : region.transition < 0.4 ? 0 : this.currentRegion === region.idx + 1 ? 1 : 0);
    if (idx !== this.currentRegion) {
      this.currentRegion = idx;
      this.onBiomeChange?.(idx === -2 ? 'Departure zone' : this.world.terrain.regions[idx]);
    }
  }
}
