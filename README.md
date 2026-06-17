# VOIDRUNNER

A high-performance, browser-based third-person space flight sim with procedurally generated infinite terrain, dynamic biomes, and momentum-based flight physics. Built with **Three.js**, **React**, and **TypeScript** — no game engine required.

Fly through alien landscapes at 360 km/h, dodge mountain ridges, dive into gorges, and chase plasma beams to stay alive. Every session generates a unique world.

## Controls

| Key | Action |
|-----|--------|
| `W` / `Arrow Up` | Pitch up + thrust boost |
| `S` / `Arrow Down` | Pitch down |
| `A` / `Arrow Left` | Roll left |
| `D` / `Arrow Right` | Roll right |
| `Q` | Yaw left (rudder) |
| `E` | Yaw right (rudder) |

**Flight tips:**
- Rolling into a turn automatically induces yaw (banking turn) — you rarely need Q/E.
- Diving builds speed; climbing bleeds it. Use `W` during climbs for a thrust boost.
- The ship has a natural nose-down tendency — keep pitching up to maintain altitude.
- Fly through the cyan plasma beams to refuel. Flying closer to the base gives more fuel.
- Stay below 150m altitude — higher altitudes drain plasma faster. Above 200m is a death sentence.

## Getting Started

```bash
# Install dependencies
pnpm install

# Start dev server (hot reload)
pnpm run dev

# Production build
pnpm run build

# Preview production build
pnpm run preview
```

Deployable to Netlify, Vercel, or any static host with standard Vite settings.

## Tech Stack

| | |
|---|---|
| **Rendering** | Three.js with post-processing (UnrealBloomPass) |
| **UI** | React 18 |
| **Language** | TypeScript |
| **Bundler** | Vite |
| **Terrain noise** | simplex-noise (2D) |

## Project Structure

```
src/
├── engine/
│   ├── masterConfig.ts              ← Top-level tunable parameters (start here!)
│   ├── ModuleConfigs/
│   │   ├── terrainConfig.ts         ← Terrain noise, biomes, rocks, craters, canyon, colours
│   │   └── lightConfig.ts           ← Sun, lighting presets A–F, intensity walk
│   ├── constants.ts                 ← Biome definitions + merged CONFIG export
│   ├── GameEngine.ts                ← Main loop, scene, collision, effects, lifecycle
│   ├── ShipController.ts            ← Flight physics, input handling
│   ├── TerrainManager.ts            ← Procedural terrain, biomes, rocks, craters
│   ├── LightingManager.ts           ← Scene lights (sun, fill/ambient/hemisphere, backlight)
│   ├── PlasmaRecharger.ts           ← Fuel beam stations + spawning logic
│   ├── ShipModel.ts                 ← Procedural ship mesh geometry
│   ├── MusicManager.ts              ← Background music with crossfade
│   └── PersistenceService.ts        ← User data, upgrades, localStorage
├── components/
│   └── ShipPreview.tsx              ← 3D ship preview for the shop UI
└── App.tsx                          ← Game UI, HUD, menus, shop
```

## Configuration Reference

Config is layered. Most tuning lives in [`src/engine/masterConfig.ts`](src/engine/masterConfig.ts); the two largest subsystems are split into [`ModuleConfigs/terrainConfig.ts`](src/engine/ModuleConfigs/terrainConfig.ts) and [`ModuleConfigs/lightConfig.ts`](src/engine/ModuleConfigs/lightConfig.ts). Every value is commented.

| Section | File | What it controls |
|---------|------|------------------|
| `fuel` | masterConfig | Plasma drain rate, altitude penalties, upgrade efficiency |
| `speed` | masterConfig | Min/max/cruise speed, acceleration, drag, gravity |
| `shipControls` | masterConfig | Pitch/roll/yaw torques, damping, agility, nose-dip |
| `shipGlow` | masterConfig | Engine exhaust glow animation + yaw differential |
| `camera` | masterConfig | FOV, chase offset, smoothing, clipping planes |
| `plasmaRecharger` | masterConfig | Beam range, collection radius, spawn distance, difficulty ramp |
| `altitude` | masterConfig | Warning/critical thresholds, death timer, spawn clearance |
| `visuals.bloom` | masterConfig | Glow post-processing intensity |
| `visuals.stars` | masterConfig | Starfield density, clustering, size tiers |
| `visuals.nightSky` | masterConfig | Horizon glow, galactic band, nebula patches |
| `visuals.spaceObjects` | masterConfig | Planet/moon count, size, distance |
| `visuals.speedLines` / `particles` | masterConfig | Motion streaks + collection particle bursts |
| `crash` / `motion` / `timing` | masterConfig | Death animation, screen shake, frame timing |
| `upgrades.costs` | masterConfig | Shop prices per upgrade tier |
| `params` (per terrain type) | terrainConfig | Noise freq/amp/power/octaves/ridging per biome |
| `biomes` | terrainConfig | Segment lengths + fog transition speed |
| `rocks` / `craters` | terrainConfig | Decoration scattering |
| `canyon` | terrainConfig | Gorge depth, width, meander, wall/floor shape |
| `color` | terrainConfig | Terrain colour palettes + per-biome shade hop |
| `sun` / `secondarySun` | lightConfig | Directional light position, colour, shadow rig |
| `intensityWalk` | lightConfig | Sun-intensity random walk between biomes |
| `activePreset` / `presets` | lightConfig | Fill/ambient/hemisphere mood (one of A–F) |

## Game Mechanics

For a deep dive into the algorithms behind terrain generation, flight physics, biome blending, starfield rendering, and more, see **[Game Mechanics](GAMEMECHANICS.md)**.

## License

MIT
