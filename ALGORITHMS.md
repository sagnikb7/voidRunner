# Generation and Flight Algorithms

Implemented rules grounded in `src/` (exact tunables in `src/engine/masterConfig.ts` and `src/engine/ModuleConfigs/`). System overview: [GAMEMECHANICS.md](GAMEMECHANICS.md) · Locked invariants: [GAME_RULES.md](GAME_RULES.md).

## Display-Only Motion & Telemetry
- **HUD sampling (`FlightHUD.tsx`)**: `setInterval` at **`100 ms`** (`10 Hz`) updates rounded airspeed (`Math.round(speed)`, `1 km/h` steps); every second tick (**`200 ms` / `5 Hz`**) updates rounded altitude (`1 m` steps). Safety alerts, clearance gauge (`0–100 m`), plasma meter, and NOS capacitor always read live engine telemetry.
- **Speed & hull buffet (`SpeedBuffet.ts`, `GameEngine.ts`)**:
  - `speedBuffetEnvelope(speed, max, onset)` maps `speed / max` across `[onset, 1]` using smoothstep `t²(3 - 2t)` (`motion.hullBuffetOnset: 0.60`), eased via `1 - exp(-6·dt)`.
  - Render-only airframe rattle combines multi-sine roll (`hullBuffetAmplitude: 0.028 rad`, scaled by `hullCurve = b·(0.38 + 0.62·b)` × gust pulse), pitch (`55%`), and local lateral/vertical shudder (`hullBuffetOffset: 0.24`).
  - Render-only post-lerp camera tremor starts at `speedBuffetOnsetSpeed: 155` (`~452 km/h`) with `speedBuffetAmplitude: 0.22` units and `speedBuffetRoll: 0.0055 rad`.
  - Both layers are restored in `finally`; physics, aim, and collision never read them. Reduced motion / Off zero them; Low scales by `effectsIntensity`.

## Flight Debrief (`FlightRecord.ts`)
After each non-colliding physics substep, accumulates simulation time and traveled distance and records time-series speed/altitude samples plus peak speed, highest altitude, and tower pickups. Paused and crash-animation time are excluded (long-frame clamping means simulation time, not wall-clock). Detaches a session-only snapshot on completion; credit banking still runs through the once-only persistence transaction. No fabricated grades or historical persistence.

## Planet Identity & Sky (`WorldProfile.ts`)
Converts uint32 seed to 8-char uppercase hex. **Four independent XOR PRNG streams** (`randomStream`):
1. **Geography/name (`0x7a3c`)**: Picks among **6 families** (`desert`, `ice`, `volcanic`, `mineral`, `canyon`, `tundra`), name, terrain amplitude/frequency, region scale, and celestial layout.
2. **Sky/weather (`0x53a9d2`)**: Picks 5 times of day (`Dawn`, `Daylight`, `Golden hour`, `Twilight`, `Night`) and 3 weather modes (`Clear`, `High cloud`, `Hazy`), coordinating sun elevation/azimuth, cloud coverage/scale/offset, haze, and lighting. Night hides the sun disc and boosts stars; `LightingManager` supplies nocturnal planetlight key (`y ≥ 0.58`).
3. **Sky style (`0x93b67f`)**: Adds **6** tint styles (`Polar blue`, `Amethyst`, `Copper veil`, `Jade haze`, `Saffron dusk`, `Cobalt veil`) plus cloud scale and ring opacity variation without altering geometry. Sky revision 4 cuts terrain fog vs. rev 3 (Clear ×0.5, High cloud ×0.75, Hazy ×1.0) and celestial haze independently.
4. **UI globe radius (`0x4b91e7`)**: `getWorldGlobeRadius(seed)` returns `[0.66, 1.06]` for `WorldPreview` (Mission & Report), leaving `createWorld(seed)` and `HeroPlanet` untouched.

`discoverWorld()` cycles contrasting target moods (`Daylight → Night → Dawn → Twilight → Golden hour`) and tests up to 512 seeds (`seed + imul(i, 0x9e3779b9)`) for a different family and sky style, falling back to the last mood match. Explicit codes/retries call `createWorld()`. Version fields (`version: 1`, `skyRevision: 4`) are metadata only.

## Terrain Shape, Corridor, Collision & Streaming (`TerrainManager.ts`)
1. Domain-warped region noise blends neighboring landforms (`plain`, `hills`, `ridge`), spatial rather than radial.
2. 3-octave FBM (`0.003 × freq`, `freq × 2.1`, `amp × 0.5`, ridge fold `(1 - |n|)²`) with family shaping in `sampleLandform()` across all 6 families + `baseHeight: -45`.
3. Deterministic craters on plain chunks (`30%` chance, 1–2/chunk, radius `20–60`, depth `8–20`, 9-chunk stencil): `depth × (1 - d²/r²)²`.
4. **Safe departure corridor** (`terrainConfig.ts`): blends flat radial pad (`padRadius: 140`, `padBlendRadius: 280`) + `+Z` corridor (`length: 620 / blend 860`, `halfWidth: 180 / blend 320`, `floorHeight: -35`, `rippleAmplitude: 2`).
5. **Triangle-matched height query**: `getHeight(x, z)` interpolates the exact `PlaneGeometry` triangle diagonal (matches collision, placement, and camera clamping).
6. **Chunk streaming**: `9×9` grid (`200` m tiles, `16×16` segs), startup 9 nearest, runtime `chunksPerFrame: 2`, bounded height/crater caches, instanced family-shaped rocks (decorative). Runtime impacts call `deformImpact(x, z, 28, 12)` to carve/scorch loaded chunks and blast rocks outward.

*Limits*: count-limited main-thread chunk builds (no worker pipeline); no swept full-hull collision; decorative rocks do not collide.

## Plasma Tower Placement
`PlasmaPlacement.ts` runs a bounded heuristic search (max **21** candidates: `3 distance scales × up to 7 deduplicated angles`, not a full pathfinder):
1. Project ship forward vector onto XZ plane (near-vertical falls back to world `+Z`).
2. `reactionDistance = max(minDistance: 320, speed × 3.5)`. `targetDistance = min(maxSearchDistance: 1050, max(distance, reactionDistance))`. When fuel `< 25%`, clamps to `min(targetDistance, max(140, speed × 2.5))`.
3. Lateral weave angle limit scales with `maxAngleOffset: 0.85`, clamped `difficulty` (`difficultyRampCount: 8` collections), `(0.45 + 0.55 × fuel) / (1 + speed / 320)`; capped to `0.25 rad` when fuel `< 25%`.
4. Tests distance scales `[1, 0.8, 1.2]` across `[preferred, -preferred, ±0.5·limit, ±limit, 0]` (or `[0]` when `difficulty === 0`), checking pad slope (4 neighbors at `±6` units) and 10 approach stations × 3 lanes (`[-8, 0, +8]`).
5. **Feasible**: `obstruction <= 0` (`routeClearance: 16`), `padVariation <= 5`, `climb <= 0.25`, `targetY < warningThreshold (150)`. Penalizes infeasibility (`+10000`) plus obstruction, slope, climb, altitude, angle-offset, scale, and delta-Y.
6. Falls back to lowest-penalty finite candidate (terrain-aware, not guaranteed reachable). Passed towers `> 180` units behind heading expire early; active tower expires at `30 s` (final `6 s` amber pulse).

## Tower Collection (`PlasmaRecharger.ts`)
Sweeps previous-to-current ship segment through vertical slab `[padY, padY + 90]`, takes closest XZ point (`horizDist ≤ 15`), awards once:
- `verticalFactor = 1 - 0.65 × (height / 90)` (`[0.35, 1.00]`)
- `horizFactor = 1 - 0.35 × (horizDist / 15)` (`[0.65, 1.00]`)
- `precision = verticalFactor × horizFactor`
- `fuel = max(18, 75 × precision)` (capped at tank max)
- `points = 250 + round(350 × precision)` (`250–600 cr`)

## Flight Smoothness, Camera & Downwash
- **Fixed-step interpolation**: `120 Hz` substeps; renders interpolate the last two poses using clock remainder, restored in `finally`.
- **Chase camera**: Offset `[0, 6.5, -26]`, lookAt `[0, 3, 25]`, FOV `73° → 88°`; directly tracks forward travel and smooths relative offset/up.
- **Speed particles & bursts**: Ship-local procedural soft-disc points (`2 px`, `36` count, max opacity `0.25` for speed lines; `3 px`, `200` pool for pickups).
- **Ground-effect downwash (`GroundEffectParticles.ts`)**: Single pooled `InstancedMesh` per active particle shape, `< 22` units clearance (including dipped wingtips), two-tier bills/grit (`65%`/`35%`), bank-aware bias, NOS surge, slope-plane bounce, haze contrast lift.

## Regression Checks
`npm test` verifies deterministic worlds (6 families × 5 moods), contrast-aware discovery, globe radius bounds/independence, departure corridor, `SurfaceMaterials`/`GroundEffectParticles`, `NosCapacitor`, triangle-matched terrain queries, `deformImpact`, fixed-step & interpolated motion, invert W/S pitch, swept plasma pickup/placement, `BoostSound`/`RechargeSound` lifecycles, Flight Radio lazy loading, `SandboxEngine`, and GPU disposal.
