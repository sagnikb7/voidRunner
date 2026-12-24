import skyDefaults from './ModuleConfigs/skyConfig';
import { randomStream } from './Simulation';

export type WorldKind = 'desert' | 'ice' | 'volcanic' | 'mineral' | 'canyon' | 'tundra';
export type Landform = 'plain' | 'hills' | 'ridge';
export type TimeOfDay = 'Dawn' | 'Daylight' | 'Golden hour' | 'Twilight' | 'Night';
export interface WorldProfile {
  version: 1;
  seed: number;
  code: string;
  name: string;
  kind: WorldKind;
  classification: string;
  description: string;
  atmosphereLabel: string;
  conditions: { skyRevision: 4; timeOfDay: TimeOfDay; weather: string; skyStyle: string };
  terrain: { amplitude: number; frequency: number; regionScale: number; colors: string[]; regions: string[]; forms: Landform[] };
  sky: typeof skyDefaults & { celestialHaze: number; rings: boolean };
  lighting: { position: [number, number, number]; color: string; intensity: number; sky: string; ground: string; fill: string; ambientScale: number };
}

const families = [
  { kind: 'desert', classification: 'Arid terrestrial', description: 'Wind-shaped basins give way to sandstone shelves and deeply eroded ridges.', atmosphereLabel: 'Suspended mineral dust', colors: ['#b99269', '#ac7151', '#805b50'], regions: ['Dune basin', 'Sandstone shelf', 'Eroded ridge'], forms: ['plain', 'hills', 'ridge'], zenith: '#192a4e', middle: '#73677f', horizon: '#c2957c', ground: '#7c6975', light: '#ffdab5', amplitude: 1.0, frequency: 0.85, haze: 0.0035 },
  { kind: 'ice', classification: 'Glacial terrestrial', description: 'Broad ice fields meet fractured escarpments beneath a cold, thin atmosphere.', atmosphereLabel: 'Thin ice-crystal haze', colors: ['#b8cbd1', '#8eafbc', '#6c869f'], regions: ['Ice field', 'Fractured shelf', 'Glacial ridge'], forms: ['plain', 'hills', 'ridge'], zenith: '#0c2546', middle: '#4c7e99', horizon: '#a3c2c9', ground: '#6a8a9b', light: '#edf1df', amplitude: 1.2, frequency: 1.1, haze: 0.003 },
  { kind: 'volcanic', classification: 'Volcanic terrestrial', description: 'Ancient calderas, basalt terraces and serrated peaks emerge through copper haze.', atmosphereLabel: 'Dense silicate haze', colors: ['#82726a', '#685954', '#9d6950'], regions: ['Caldera floor', 'Basalt terrace', 'Volcanic ridge'], forms: ['plain', 'hills', 'ridge'], zenith: '#241d39', middle: '#765568', horizon: '#b67f67', ground: '#70535e', light: '#ffc49c', amplitude: 1.25, frequency: 0.9, haze: 0.004 },
  { kind: 'mineral', classification: 'Mineral terrestrial', description: 'Pale salt pans and mineral-stained badlands stretch beneath a mineral-rich atmosphere.', atmosphereLabel: 'Fine saline aerosol', colors: ['#c4bbad', '#a48f9d', '#82798e'], regions: ['Salt basin', 'Mineral badlands', 'Weathered highland'], forms: ['plain', 'hills', 'ridge'], zenith: '#212443', middle: '#716c91', horizon: '#b4a0b0', ground: '#7b748e', light: '#f5d8c5', amplitude: 0.95, frequency: 1.0, haze: 0.0034 },
  { kind: 'canyon', classification: 'Red-rock terrestrial', description: 'Stratified terracotta mesas drop into wind-scoured chasms and oxidized iron flats.', atmosphereLabel: 'Warm iron-oxide dust', colors: ['#c98f6c', '#a95e43', '#753d34'], regions: ['Red flat', 'Mesa terrace', 'Chasm rim'], forms: ['plain', 'hills', 'ridge'], zenith: '#21294a', middle: '#7e6374', horizon: '#cfa084', ground: '#7f5852', light: '#ffd4a6', amplitude: 1.15, frequency: 0.95, haze: 0.0036 },
  { kind: 'tundra', classification: 'Boreal terrestrial', description: 'Lichen-swept highland moors rise toward frost-rimmed granite escarpments.', atmosphereLabel: 'Crisp sub-arctic mist', colors: ['#778778', '#586968', '#98a6a2'], regions: ['Lichen moor', 'Slate highland', 'Granite crag'], forms: ['plain', 'hills', 'ridge'], zenith: '#122642', middle: '#4f7688', horizon: '#9fb8be', ground: '#5c7278', light: '#eef3e6', amplitude: 1.08, frequency: 1.05, haze: 0.0031 },
] as const;

// Pilot-style names pair a familiar detail with a landmark or impression from that family.
const worldNameWords = {
  desert: {
    descriptors: ['Saffron', 'Gilded', 'Silken', 'Sunstruck', 'Amber', 'Dune', 'Sirocco', 'Mirage', 'Ocher', 'Sundown'],
    landmarks: ['Drift', 'Meridian', 'Sea', 'Exile', 'Frontier', 'Pass', 'Vault', 'Wakes', 'Crossing', 'Horizon'],
  },
  ice: {
    descriptors: ['Boreal', 'Pale', 'Glacial', 'White', 'Frozen', 'Frost', 'Glass', 'Arctic', 'Rime', 'Polar'],
    landmarks: ['Crown', 'Silence', 'Spire', 'Fathom', 'Wake', 'Threshold', 'Veil', 'Cathedral', 'Divide', 'Hush'],
  },
  volcanic: {
    descriptors: ['Cinder', 'Obsidian', 'Basalt', 'Ember', 'Searing', 'Brazen', 'Smoldering', 'Scoria', 'Charred', 'Molten'],
    landmarks: ['Anvil', 'Choir', 'Crucible', 'Gate', 'Heart', 'Abyss', 'Foundry', 'Storm', 'Crown', 'Bastion'],
  },
  mineral: {
    descriptors: ['Quartz', 'Opal', 'Selenite', 'Calcite', 'Salt', 'Mica', 'Amethyst', 'Ivory', 'Luminous', 'Silver'],
    landmarks: ['Basin', 'Reach', 'Garden', 'Archive', 'Sea', 'Palace', 'Labyrinth', 'Vault', 'Mirror', 'Frontier'],
  },
  canyon: {
    descriptors: ['Vermilion', 'Rust', 'Iron', 'Hollow', 'Copper', 'Red', 'Ochre', 'Broken', 'Sienna', 'Terracotta'],
    landmarks: ['Scar', 'Citadel', 'Rift', 'Labyrinth', 'Cleft', 'Sentinel', 'Steps', 'Rampart', 'Temple', 'Chasm'],
  },
  tundra: {
    descriptors: ['Slate', 'Moss', 'Verdigris', 'Lichen', 'Granite', 'Mist', 'Grey', 'Pale', 'Windward', 'Kestrel'],
    landmarks: ['Heath', 'Highlands', 'Haven', 'Watch', 'Headland', 'Basin', 'Moor', 'Frontier', 'Break', 'Bluffs'],
  },
} as const satisfies Record<WorldKind, { descriptors: readonly string[]; landmarks: readonly string[] }>;

export const GLOBE_RADIUS_MIN = 0.66;
export const GLOBE_RADIUS_MAX = 1.06;

/** Deterministic UI spinning-globe radius scale in [0.66, 1.06], derived independently of terrain/sky streams. */
export function getWorldGlobeRadius(seed: number): number {
  const random = randomStream((seed >>> 0) ^ 0x4b91e7);
  return GLOBE_RADIUS_MIN + random() * (GLOBE_RADIUS_MAX - GLOBE_RADIUS_MIN);
}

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
  // Keep the two name rolls here so existing world codes retain their geography and sky.
  const { descriptors, landmarks } = worldNameWords[family.kind];
  const descriptor = descriptors[Math.floor(random() * descriptors.length)];
  const landmark = landmarks[Math.floor(random() * landmarks.length)];
  return varySky({
    version: 1, seed: normalized, code: normalized.toString(16).padStart(8, '0').toUpperCase(),
    name: `${descriptor} ${landmark}`,
    kind: family.kind, classification: family.classification, description: family.description, atmosphereLabel: family.atmosphereLabel,
    terrain: { amplitude: family.amplitude * (0.88 + random() * 0.24), frequency: family.frequency * (0.85 + random() * 0.3), regionScale: 0.00045 + random() * 0.00018, colors: [...family.colors], regions: [...family.regions], forms: [...family.forms] },
    sky: { ...sky, celestialHaze: family.kind === 'ice' ? 0.82 : 0.98 + random() * 0.12, rings: random() > 0.22 },
    lighting: { position: [-side * (220 + random() * 110), 95 + random() * 130, 400], color: family.light, intensity: 1.35 + random() * 0.35, sky: family.middle, ground: family.colors[1], fill: family.horizon, ambientScale: 1 },
  });
}

const times = [
  { name: 'Dawn', zenith: '#263b69', middle: '#9c829c', horizon: '#e5b6a0', sun: '#ffd5b3', elevation: [0.04, 0.15], intensity: 1.1, stars: 0.15 },
  { name: 'Daylight', zenith: '#2865a0', middle: '#79b3d0', horizon: '#c6d9db', sun: '#fff4de', elevation: [0.65, 1.2], intensity: 2.1, stars: 0 },
  { name: 'Golden hour', zenith: '#3b597d', middle: '#b39589', horizon: '#edc28a', sun: '#ffcb8f', elevation: [0.15, 0.35], intensity: 1.6, stars: 0.03 },
  { name: 'Twilight', zenith: '#192344', middle: '#655c87', horizon: '#b5899c', sun: '#e5acac', elevation: [-0.12, -0.025], intensity: 0, stars: 0.65 },
  { name: 'Night', zenith: '#0a152b', middle: '#24334f', horizon: '#52627b', sun: '#a6bbd4', elevation: [-0.45, -0.25], intensity: 0, stars: 1.1 },
] as const;

/** Separate stream: sky revisions must not reshuffle existing terrain/name seeds. */
function varySky(world: Omit<WorldProfile, 'conditions'>): WorldProfile {
  const random = randomStream(world.seed ^ 0x53a9d2);
  const time = times[Math.floor(random() * times.length)];
  const weather = ['Clear', 'High cloud', 'Hazy'][Math.floor(random() * 3)];
  const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
  const tint = 0.08 + random() * 0.18;
  const sky = world.sky;
  sky.zenith = mix(time.zenith, sky.zenith, tint);
  sky.middle = mix(time.middle, sky.middle, tint);
  sky.horizon = mix(time.horizon, sky.horizon, tint);
  sky.ground = mix(sky.horizon, world.terrain.colors[1], 0.3);
  sky.sunColor = time.sun;
  sky.sunStrength = time.name === 'Night' ? 0 : time.name === 'Twilight' ? 0.25 : 1;
  sky.stars.brightness = time.stars * (weather === 'Clear' ? 1 : 0.5);
  sky.cloudStrength = weather === 'High cloud' ? 0.35 + random() * 0.3 : weather === 'Clear' ? 0.015 : 0.12;
  sky.cloudCoverage = weather === 'High cloud' ? 0.35 : 0.55;
  sky.cloudScale = 0.65 + random() * 1.5;
  sky.cloudOffset = [random() * 100, random() * 100, random() * 100];
  // Clear air reveals terrain; hazy weather retains depth without washing out nearby ridges.
  sky.hazeDensity *= weather === 'Hazy' ? 1 : weather === 'Clear' ? 0.5 : 0.75;
  sky.celestialHaze *= weather === 'Hazy' ? 0.95 : weather === 'Clear' ? 0.65 : 0.82;
  const elevation = time.elevation[0] + random() * (time.elevation[1] - time.elevation[0]);
  const azimuth = (random() - 0.5) * Math.PI * 1.7;
  world.lighting.position = [Math.sin(azimuth) * Math.cos(elevation) * 500, Math.sin(elevation) * 500, Math.cos(azimuth) * Math.cos(elevation) * 500];
  world.lighting.color = time.sun;
  world.lighting.intensity = time.intensity * (weather === 'High cloud' ? 0.7 : 1);
  // Night remains flyable: cool ambient/fill light reveals low-poly ridge silhouettes.
  world.lighting.sky = time.name === 'Night' ? '#8093ad' : sky.middle;
  world.lighting.fill = time.name === 'Night' ? '#849bb7' : sky.horizon;
  world.lighting.ambientScale = time.name === 'Night' ? 0.75 : time.name === 'Twilight' ? 0.9 : 1;
  // Independent appearance stream preserves geography and the existing time/weather mapping.
  const styleRandom = randomStream(world.seed ^ 0x93b67f);
  const styles = [
    { name: 'Polar blue', tint: '#367dac' },
    { name: 'Amethyst', tint: '#9166b0' },
    { name: 'Copper veil', tint: '#bc7151' },
    { name: 'Jade haze', tint: '#529a88' },
    { name: 'Saffron dusk', tint: '#c98c4b' },
    { name: 'Cobalt veil', tint: '#4664a8' },
  ];
  const style = styles[Math.floor(styleRandom() * styles.length)];
  const night = time.name === 'Night';
  const blend = night ? .10 : .18 + styleRandom() * .14;
  sky.zenith = mix(night ? '#030815' : sky.zenith, style.tint, night ? .025 : blend * .45);
  sky.middle = mix(night ? '#101b30' : sky.middle, style.tint, blend);
  sky.horizon = mix(night ? '#29384f' : sky.horizon, style.tint, blend);
  sky.hazeDensity *= night && weather === 'Clear' ? .55 : .8 + styleRandom() * .4;
  sky.stars.brightness *= night ? 1.5 : 1;
  sky.cloudScale *= .7 + styleRandom() * .9;
  sky.planet.highColor = mix(sky.planet.highColor, style.tint, .3);
  sky.planet.ringOpacity *= .65 + styleRandom() * .6;
  if (!night) { world.lighting.sky = sky.middle; world.lighting.fill = sky.horizon; }
  return { ...world, conditions: { skyRevision: 4, timeOfDay: time.name, weather, skyStyle: style.name } };
}

/** New destinations deliberately contrast; loading/retrying a code remains exactly reproducible. */
export function discoverWorld(current: WorldProfile, seed = newWorldSeed()): WorldProfile {
  const tour: TimeOfDay[] = ['Daylight', 'Night', 'Dawn', 'Twilight', 'Golden hour'];
  const target = tour[(tour.indexOf(current.conditions.timeOfDay) + 1) % tour.length];
  let fallback = current;
  for (let i = 0; i < 512; i++) {
    const candidate = createWorld((seed + Math.imul(i, 0x9e3779b9)) >>> 0);
    if (candidate.conditions.timeOfDay !== target) continue;
    fallback = candidate;
    if (candidate.kind !== current.kind && candidate.conditions.skyStyle !== current.conditions.skyStyle) return candidate;
  }
  return fallback;
}

export function parseWorldCode(code: string): number | null {
  return /^[0-9a-f]{8}$/i.test(code.trim()) ? parseInt(code.trim(), 16) : null;
}
