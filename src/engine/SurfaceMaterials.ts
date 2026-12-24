import type { Landform, WorldKind } from './WorldProfile';

export type SurfaceMaterialId =
  | 'sand'
  | 'rock'
  | 'snow'
  | 'ash'
  | 'salt'
  | 'redrock'
  | 'moss'
  // Future-ready liquid / viscous presets
  | 'water'
  | 'sulfur_pool'
  | 'lava';

export type SurfaceState = 'solid' | 'granular' | 'liquid' | 'viscous';
export type ParticleShape = 'flake' | 'shard' | 'puff' | 'droplet';

export interface SurfaceMaterial {
  readonly id: SurfaceMaterialId;
  readonly state: SurfaceState;
  readonly particleShape: ParticleShape;
  /** 0 = tight trailing wake, 1 = full 360° radial downwash ring */
  readonly spread: number;
  /** Downward acceleration (units/s²). Negative values gently float. */
  readonly gravity: number;
  /** Initial upward lift factor applied to downwash kick (units/s base). */
  readonly buoyancy: number;
  /** Particle lifetime in seconds. */
  readonly lifetime: number;
  readonly scaleMin: number;
  readonly scaleMax: number;
  readonly opacity: number;
  /** Multiplier on outward kick speed derived from aircraft velocity. */
  readonly speedMultiplier: number;
  /** Hex tint multiplied with the sampled surface color. */
  readonly colorTint: string;
  /** Future-ready PBR surface parameters shared with terrain/liquid shaders. */
  readonly roughness: number;
  readonly metalness: number;
  readonly emissive?: string;
  readonly emissiveIntensity?: number;
}

export const SURFACE_MATERIALS: Record<SurfaceMaterialId, SurfaceMaterial> = {
  sand: {
    id: 'sand',
    state: 'granular',
    particleShape: 'flake',
    spread: 0.92,
    gravity: 11,
    buoyancy: 7.5,
    lifetime: 0.85,
    scaleMin: 0.45,
    scaleMax: 1.15,
    opacity: 0.78,
    speedMultiplier: 1.0,
    colorTint: '#e8dcc8',
    roughness: 0.88,
    metalness: 0.0,
  },
  rock: {
    id: 'rock',
    state: 'solid',
    particleShape: 'shard',
    spread: 0.85,
    gravity: 20,
    buoyancy: 6.0,
    lifetime: 0.65,
    scaleMin: 0.35,
    scaleMax: 0.85,
    opacity: 0.85,
    speedMultiplier: 0.92,
    colorTint: '#d8d2cc',
    roughness: 0.92,
    metalness: 0.04,
  },
  snow: {
    id: 'snow',
    state: 'granular',
    particleShape: 'puff',
    spread: 1.0,
    gravity: 6.5,
    buoyancy: 8.5,
    lifetime: 1.05,
    scaleMin: 0.55,
    scaleMax: 1.35,
    opacity: 0.72,
    speedMultiplier: 1.1,
    colorTint: '#f2f7fa',
    roughness: 0.72,
    metalness: 0.0,
  },
  ash: {
    id: 'ash',
    state: 'granular',
    particleShape: 'puff',
    spread: 0.95,
    gravity: 5.5,
    buoyancy: 9.0,
    lifetime: 1.1,
    scaleMin: 0.5,
    scaleMax: 1.3,
    opacity: 0.74,
    speedMultiplier: 1.05,
    colorTint: '#c9beb8',
    roughness: 0.95,
    metalness: 0.02,
  },
  salt: {
    id: 'salt',
    state: 'granular',
    particleShape: 'flake',
    spread: 0.96,
    gravity: 9.5,
    buoyancy: 7.8,
    lifetime: 0.9,
    scaleMin: 0.4,
    scaleMax: 1.05,
    opacity: 0.8,
    speedMultiplier: 1.02,
    colorTint: '#f5f0e8',
    roughness: 0.68,
    metalness: 0.05,
  },
  redrock: {
    id: 'redrock',
    state: 'granular',
    particleShape: 'flake',
    spread: 0.9,
    gravity: 13.5,
    buoyancy: 7.0,
    lifetime: 0.82,
    scaleMin: 0.42,
    scaleMax: 1.1,
    opacity: 0.8,
    speedMultiplier: 0.98,
    colorTint: '#e6c2b0',
    roughness: 0.86,
    metalness: 0.02,
  },
  moss: {
    id: 'moss',
    state: 'solid',
    particleShape: 'flake',
    spread: 0.86,
    gravity: 12.0,
    buoyancy: 6.5,
    lifetime: 0.78,
    scaleMin: 0.38,
    scaleMax: 0.95,
    opacity: 0.76,
    speedMultiplier: 0.9,
    colorTint: '#d0dcc8',
    roughness: 0.88,
    metalness: 0.0,
  },
  // ── Future-ready liquid / viscous presets ──────────────────────────────────
  water: {
    id: 'water',
    state: 'liquid',
    particleShape: 'droplet',
    spread: 0.88,
    gravity: 24.0,
    buoyancy: 11.5,
    lifetime: 0.75,
    scaleMin: 0.3,
    scaleMax: 0.9,
    opacity: 0.72,
    speedMultiplier: 1.25,
    colorTint: '#e2f4ff',
    roughness: 0.12,
    metalness: 0.08,
  },
  sulfur_pool: {
    id: 'sulfur_pool',
    state: 'viscous',
    particleShape: 'droplet',
    spread: 0.75,
    gravity: 16.0,
    buoyancy: 10.0,
    lifetime: 0.95,
    scaleMin: 0.38,
    scaleMax: 1.05,
    opacity: 0.76,
    speedMultiplier: 0.95,
    colorTint: '#f2ea8a',
    roughness: 0.24,
    metalness: 0.04,
    emissive: '#9c8c18',
    emissiveIntensity: 0.25,
  },
  lava: {
    id: 'lava',
    state: 'viscous',
    particleShape: 'droplet',
    spread: 0.7,
    gravity: 22.0,
    buoyancy: 12.0,
    lifetime: 0.8,
    scaleMin: 0.35,
    scaleMax: 0.95,
    opacity: 0.92,
    speedMultiplier: 0.9,
    colorTint: '#ff9642',
    roughness: 0.38,
    metalness: 0.06,
    emissive: '#ff5216',
    emissiveIntensity: 1.4,
  },
};

export function resolveTerrainSurfaceMaterial(kind: WorldKind, form: Landform): SurfaceMaterialId {
  if (form === 'ridge') return kind === 'ice' ? 'snow' : kind === 'canyon' ? 'redrock' : 'rock';
  if (kind === 'desert') return form === 'plain' ? 'sand' : 'redrock';
  if (kind === 'ice') return 'snow';
  if (kind === 'volcanic') return form === 'plain' ? 'ash' : 'rock';
  if (kind === 'mineral') return form === 'plain' ? 'salt' : 'rock';
  if (kind === 'canyon') return 'redrock';
  return form === 'plain' ? 'moss' : 'rock';
}
