# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

VOIDRUNNER is a web-based third-person flight simulator with procedural infinite terrain, dynamic biomes, and momentum-based flight physics. Built with React 18, Three.js, and TypeScript using Vite.

## Commands

- **Development**: `npm run dev` — start dev server with hot reload
- **Build**: `npm run build` — TypeScript compile + Vite production build
- **Preview**: `npm run preview` — preview production build locally

(The lockfile is `pnpm-lock.yaml`; `pnpm` also works.)

## Architecture

### Core Engine Classes (src/engine/)

The game engine is split into single-responsibility modules:

**GameEngine.ts** — Main game loop and orchestration
- Owns the Three.js scene, camera, renderer, and post-processing (bloom)
- Manages game state (fuel, points, crash detection) and altitude guardrails
- Coordinates ShipController, TerrainManager, PlasmaRechargerManager, LightingManager
- Builds background visuals (starfield, horizon glow, galactic band, nebulae, planets) and particle/speed-line effects
- Exposes `dispose()` — MUST be called when a session ends (see Lifecycle below)

**ShipController.ts** — Ship physics and controls
- 360° free-roam flight using incremental **quaternion** rotations (never Euler)
- Keyboard input (WASD/Arrows for pitch/roll, Q/E for yaw)
- Momentum-based controls: torque → angular velocity → damping
- Dynamic speed: diving accelerates, climbing decelerates; W adds throttle
- Agility scaling: controls stiffen at high speed; natural nose-dip requires active piloting
- Independent left/right thruster glow with yaw differential

**TerrainManager.ts** — Procedural terrain generation
- Chunk-based infinite terrain using simplex noise + multi-octave FBM
- Terrain types: FLAT, HILLS, MOUNTAINS (ridged), GORGES, CANYON (navigable gorge)
- Distance-based biome sequencing with smooth fog/colour/sun-intensity transitions
- Scatters rocks (FLAT/HILLS) and craters (FLAT, deterministic)
- Drives the sun-intensity random walk and terrain-colour shade-hop on biome change

**LightingManager.ts** — Owns all scene lights
- Primary directional sun (+ shadow map); intensity is driven externally by TerrainManager's random walk
- Preset-based fill / ambient / hemisphere rig (one of presets A–F via `lightConfig.activePreset`)
- Optional secondary "backlight" sun

**PlasmaRecharger.ts** — Fuel replenishment system
- `PlasmaRechargerManager` keeps exactly one active recharger ahead of the ship
- Beam stations with a custom shimmer shader; fly through the beam to refuel
- Fuel scales with proximity; difficulty ramp angles spawns off-course over time
- Auto-expires after a timeout if uncollected

**ShipModel.ts** — Procedural ship geometry
- Parametric mesh (hex fuselage, swept wings, engine nacelles); shape params at top of file
- Skin/accent colour customization via material properties

**MusicManager.ts** — Two-track background music with crossfade (tracks in `/music/`)

**PersistenceService.ts** — Multi-user data in localStorage (points, upgrades, ship skins, sessions)

### Configuration (src/engine/)

Config is layered — **edit these, not hardcoded values in engine classes**:

- **masterConfig.ts** — top-level tunables (health, fuel, speed, ship controls, camera, plasma, altitude, visuals, crash, motion, timing, upgrades). Imports and merges the two module configs below.
- **ModuleConfigs/terrainConfig.ts** — all terrain generation (chunks, per-biome noise `params`, FBM octaves, biome segment lengths, rocks, craters, canyon shape, colour palettes + shade-hop).
- **ModuleConfigs/lightConfig.ts** — sun, secondary sun, sun-intensity random walk, lighting presets A–F.
- **constants.ts** — `BIOMES` array (name, fog, terrainType) + merges `masterConfig` into the exported `CONFIG` (adds derived THREE.Vector3 camera offsets).

### React Layer (src/)

**App.tsx** — Game UI and state (`menu` | `shop` | `playing` | `gameOver`), HUD, hangar/shop, pause overlay. Owns the GameEngine lifecycle in a `useEffect` keyed on `gameState`.

**components/ShipPreview.tsx** — Standalone 3D ship preview for the hangar (mouse-drag rotation).

**styles/** — Modular CSS (base, hud, menu, login, hangar, pause).

## Engine Lifecycle (important)

`App.tsx` creates a new `GameEngine` each time the player enters `playing`, and the `useEffect` cleanup calls `engine.dispose()`. `dispose()` removes window listeners (resize, ship keydown/keyup), disposes all geometries/materials/textures, releases the WebGL context (`forceContextLoss`), and removes the canvas. **Do not skip teardown** — without it each session leaks a WebGL context (the browser kills the canvas after ~16) plus GPU memory.

## Flight Physics Model

Incremental quaternion rotations, never Euler:
- Pitch (W/S): local X-axis · Roll (A/D): local Z-axis · Yaw (Q/E): rudder + banking-induced yaw from roll

Speed: diving → speed up (gravity), climbing → speed down, W → throttle boost, drag → toward cruise when level. Control authority degrades at high speed via `speedFactor`.

## Terrain Generation

Distance-based biome blending:
```
distance   = sqrt(x² + z²)
{idx, transition} = getBiomeAtDist(distance)   // binary search on cumulative segment lengths
height     = lerp(sampleBiomeHeight(b1), sampleBiomeHeight(b2), transition) - craterDepression
```
Each biome type applies its own noise profile (ridging for mountains, power curve for gorges, floor↔wall lerp for canyon). Terrain tint is chosen from a palette and "hops" along a shade range on each biome change. See **GAMEMECHANICS.md** for the full algorithms.

## Key Patterns

### Adding New Controls
Handled in `ShipController.update()`. Input → -1/0/1, multiplied by torque constants from `CONFIG.shipControls`, applied as quaternion rotations.

### Modifying Biomes
Edit the `BIOMES` array in `constants.ts`. Each entry needs only:
- `name` — display name
- `fog` — hex fog colour
- `terrainType` — `'FLAT' | 'HILLS' | 'MOUNTAINS' | 'GORGES' | 'CANYON'`

Sun **colour** is fixed in `ModuleConfigs/lightConfig.ts` (not per-biome); sun **intensity** drifts via the random walk in `TerrainManager`. Per-type terrain noise lives in `CONFIG.terrain.params` (`terrainConfig.ts`).

### Adding Collectibles/Obstacles
- Obstacles/decorations: spawned in `TerrainManager.buildChunk()`.
- Fuel: managed by `PlasmaRechargerManager` in `PlasmaRecharger.ts`; collected by proximity in `GameEngine`.

### Upgrades
Costs in `CONFIG.upgrades.costs` (surfaced as `UPGRADE_COSTS` in `App.tsx`). Effects applied in the `GameEngine` constructor (maxHealth, fuelDrainRate) and `ShipController` constructor (skin/accent colour).

## Known Gaps

- **Hull/health is not wired**: `GameEngine.health` is never reduced, so the HUD hull bar is currently hidden (see `App.tsx`). Re-enable it alongside the planned hull-damage feature (TODO.md: "cosmic mines").

## Git Conventions

- Use **conventional commit** messages (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- Do **not** add a Co-Authored-By trailer.

## Important Constraints

- **Never use Euler angles** for ship rotation — quaternions only, or the free-roam flight model breaks.
- **Chunk system is critical** — never load all terrain at once; render distance is capped for performance.
- **Biomes are purely visual** — they do not affect speed, gravity, or scoring.
- **Flight controls**: A rolls left (roll -1), D rolls right (roll +1).
- **Always tear down the engine** via `dispose()` when leaving `playing`.
