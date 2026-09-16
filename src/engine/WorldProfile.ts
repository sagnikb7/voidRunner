import skyDefaults from './ModuleConfigs/skyConfig';
import { randomStream } from './Simulation';

export type WorldKind = 'desert' | 'ice' | 'volcanic' | 'mineral';
export type Landform = 'plain' | 'hills' | 'ridge';
export interface WorldProfile {
  version: 1;
  seed: number;
  code: string;
  name: string;
  kind: WorldKind;
  classification: string;
  description: string;
  atmosphereLabel: string;
  terrain: { amplitude: number; frequency: number; regionScale: number; colors: string[]; regions: string[]; forms: Landform[] };
  sky: typeof skyDefaults & { celestialHaze: number; rings: boolean };
  lighting: { position: [number, number, number]; color: string; intensity: number; sky: string; ground: string; fill: string };
}

const families = [
  { kind: 'desert', classification: 'Arid terrestrial', names: ['Kepler', 'Solis', 'Ardent'], description: 'Wind-shaped basins give way to sandstone shelves and deeply eroded ridges.', atmosphereLabel: 'Suspended mineral dust', colors: ['#b99269', '#ac7151', '#805b50'], regions: ['Dune basin', 'Sandstone shelf', 'Eroded ridge'], forms: ['plain', 'hills', 'ridge'], zenith: '#192a4e', middle: '#73677f', horizon: '#c2957c', ground: '#7c6975', light: '#ffdab5', amplitude: 1.0, frequency: 0.85, haze: 0.0035 },
  { kind: 'ice', classification: 'Glacial terrestrial', names: ['Nivalis', 'Boreal', 'Iskra'], description: 'Broad ice fields meet fractured escarpments beneath a cold, thin atmosphere.', atmosphereLabel: 'Thin ice-crystal haze', colors: ['#b8cbd1', '#8eafbc', '#6c869f'], regions: ['Ice field', 'Fractured shelf', 'Glacial ridge'], forms: ['plain', 'hills', 'ridge'], zenith: '#0c2546', middle: '#4c7e99', horizon: '#a3c2c9', ground: '#6a8a9b', light: '#edf1df', amplitude: 1.2, frequency: 1.1, haze: 0.003 },
  { kind: 'volcanic', classification: 'Volcanic terrestrial', names: ['Vesper', 'Cinder', 'Obsidian'], description: 'Ancient calderas, basalt terraces and serrated peaks emerge through copper haze.', atmosphereLabel: 'Dense silicate haze', colors: ['#82726a', '#685954', '#9d6950'], regions: ['Caldera floor', 'Basalt terrace', 'Volcanic ridge'], forms: ['plain', 'hills', 'ridge'], zenith: '#241d39', middle: '#765568', horizon: '#b67f67', ground: '#70535e', light: '#ffc49c', amplitude: 1.25, frequency: 0.9, haze: 0.004 },
  { kind: 'mineral', classification: 'Mineral terrestrial', names: ['Aster', 'Serein', 'Ione'], description: 'Pale salt pans and mineral-stained badlands sit below a lavender evening sky.', atmosphereLabel: 'Fine saline aerosol', colors: ['#c4bbad', '#a48f9d', '#82798e'], regions: ['Salt basin', 'Mineral badlands', 'Weathered highland'], forms: ['plain', 'hills', 'ridge'], zenith: '#212443', middle: '#716c91', horizon: '#b4a0b0', ground: '#7b748e', light: '#f5d8c5', amplitude: 0.95, frequency: 1.0, haze: 0.0034 },
] as const;

export function newWorldSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/** Versioned, pure profile generation. Never mutates shared engine configuration. */
export function createWorld(seed: number = newWorldSeed()): WorldProfile {
  const normalized = seed >>> 0;
  const random = randomStream(normalized ^ 0x7a3c);
  const family = families[Math.floor(random() * families.length)];
  const sky = structuredClone(skyDefaults);
  const side = random() > 0.5 ? 1 : -1;
  sky.seed = normalized ^ 0x52af;
  sky.zenith = family.zenith; sky.middle = family.middle; sky.horizon = family.horizon; sky.ground = family.ground;
  sky.sunColor = family.light;
  sky.hazeDensity = family.haze * (0.94 + random() * 0.12);
  sky.cloudStrength = 0.025 + random() * 0.045;
  sky.sunAngularRadius = 0.009 + random() * 0.008;
  sky.stars.brightness = family.kind === 'ice' ? 0.65 : 0.38;
  sky.planet.position = [side * (410 + random() * 230), 330 + random() * 260, 1650 + random() * 180];
  sky.planet.radius = 135 + random() * 65;
  sky.planet.tilt = -0.48 + random() * 0.9;
  sky.planet.rotationSpeed = 0.0015 + random() * 0.0015;
  sky.planet.ringOpacity = 0.27 + random() * 0.16;
  sky.planet.lowColor = family.kind === 'ice' ? '#9a8171' : '#73899a';
  sky.planet.highColor = family.kind === 'ice' ? '#d5b28e' : '#c4b5a6';
  sky.moon.position = [-side * (420 + random() * 250), 220 + random() * 300, 2020];
  sky.moon.radius = 35 + random() * 35;
  return {
    version: 1, seed: normalized, code: normalized.toString(16).padStart(8, '0').toUpperCase(),
    name: `${family.names[Math.floor(random() * family.names.length)]} ${10 + Math.floor(random() * 89)}`,
    kind: family.kind, classification: family.classification, description: family.description, atmosphereLabel: family.atmosphereLabel,
    terrain: { amplitude: family.amplitude * (0.88 + random() * 0.24), frequency: family.frequency * (0.85 + random() * 0.3), regionScale: 0.00045 + random() * 0.00018, colors: [...family.colors], regions: [...family.regions], forms: [...family.forms] },
    sky: { ...sky, celestialHaze: family.kind === 'ice' ? 0.82 : 0.98 + random() * 0.12, rings: random() > 0.22 },
    lighting: { position: [-side * (220 + random() * 110), 95 + random() * 130, 400], color: family.light, intensity: 1.35 + random() * 0.35, sky: family.middle, ground: family.colors[1], fill: family.horizon },
  };
}

export function parseWorldCode(code: string): number | null {
  return /^[0-9a-f]{8}$/i.test(code.trim()) ? parseInt(code.trim(), 16) : null;
}
