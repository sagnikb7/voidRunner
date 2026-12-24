# Game Mechanics

Active implementation reference for VoidRunner. Locked rules: [GAME_RULES.md](GAME_RULES.md) · Algorithms: [ALGORITHMS.md](ALGORITHMS.md) · UI rules: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) · Setup: [README.md](README.md) · World guide: [docs/terrain-explorer.html](docs/terrain-explorer.html).

## 1. World Identity
**Source:** [WorldProfile.ts](src/engine/WorldProfile.ts)

`createWorld(seed)` normalizes seeds to uint32 (default from `crypto.getRandomValues`) without mutating shared defaults. Eight-char hex codes reproduce the seed, not a saved flight. Four independent XOR streams prevent visual tweaks from shuffling terrain:
- **Geography/name (`0x7a3c`)**: 6 planet families, amplitude/frequency, region scale, and celestial layout. Two draws select a family-specific descriptor and landmark for the display name. Display names can repeat across different world codes.
- **Time/weather (`0x53a9d2`)**: 5 times of day (`Dawn`, `Daylight`, `Golden hour`, `Twilight`, `Night`), 3 weather modes (`Clear`, `High cloud`, `Hazy`), sun direction, clouds, haze.
- **Sky style (`0x93b67f`)**: 6 tint styles (`Polar blue`, `Amethyst`, `Copper veil`, `Jade haze`, `Saffron dusk`, `Cobalt veil`), cloud scale, ring opacity.
- **UI globe radius (`0x4b91e7`)**: `getWorldGlobeRadius(seed)` returns `[GLOBE_RADIUS_MIN: 0.66, GLOBE_RADIUS_MAX: 1.06]` for `WorldPreview` (Mission & Flight Report) without affecting `createWorld(seed)` or `HeroPlanet`.

| Family | Regions | Landform Shaping (`TerrainManager.sampleLandform`) |
| --- | --- | --- |
| Desert | Dune basin / Sandstone shelf / Eroded ridge | Directional sine-warped dunes; smoothstep plateau hills |
| Ice | Ice field / Fractured shelf / Glacial ridge | Base landforms with `1.2×` amplitude / `1.1×` frequency |
| Volcanic | Caldera floor / Basalt terrace / Volcanic ridge | Depressed caldera plains; `1.25×` relief |
| Mineral | Salt basin / Mineral badlands / Weathered highland | Smoothed 5-step shelves (`hills` ×13, `ridge` ×22) |
| Canyon | Red flat / Mesa terrace / Chasm rim | Stratified 4-step mesas (`hills` ×16); eroded ridge chasms |
| Tundra | Lichen moor / Slate highland / Granite crag | Rolling sine moors (`plain`); sharp `n^1.75 × 132` crags |

`discoverWorld()` cycles contrasting target times of day and searches up to 512 seeds for a different family and sky style. Explicit code loads/retries call `createWorld()` directly. Conditions stay fixed during a flight. `version: 1` and `skyRevision: 4` are metadata (no old-version migration runner). Reloading does not auto-restore the last destination.

## 2. Terrain, Departure Corridor & Surface Materials
**Sources:** [TerrainManager.ts](src/engine/TerrainManager.ts), [SurfaceMaterials.ts](src/engine/SurfaceMaterials.ts), [GroundEffectParticles.ts](src/engine/GroundEffectParticles.ts), [terrainConfig.ts](src/engine/ModuleConfigs/terrainConfig.ts)

- **Chunk streaming**: `200`-unit chunks, `16×16` grid (`289` vertices / `512` tris each). `renderDist: 4` streams a `9×9` grid (`81` chunks, `41,472` surface tris, `~1.8 km` span). Startup builds the 9 nearest chunks; runtime builds up to `chunksPerFrame: 2` on the main thread and unloads distant tiles. Groups offset Y by `groupYOffset: -50`.
- **Spatial regions & FBM**: Domain-warped noise blends 3 ordered landforms (`plain: n×14`, `hills: n^1.4×65`, `ridge: n^1.6×125`), each 3-octave FBM (`0.003 × frequency`, `freq × 2.1`, `amp × 0.5`; ridge folds `(1 - |n|)²`), plus broad noise ×16 and `baseHeight: -45`, minus crater depression.
- **Safe departure corridor**: Blends a flat radial pad (`padRadius: 140`, `padBlendRadius: 280`) with a forward `+Z` runway (`corridorLength: 620`, `corridorBlendLength: 860`, `corridorHalfWidth: 180`, `corridorBlendWidth: 320`, `floorHeight: -35`, `rippleAmplitude: 2`) so craft exit the `3.6 s` cloud-break drop (`~292 m` at `81 m/s`) with unobstructed reaction space. Pause reports `Departure zone` there, then region names with hysteresis.
- **Collision agreement**: `getHeight(x, z)` interpolates the exact `PlaneGeometry` triangle diagonal (authoritative for collision, tower placement, and camera floor clamping, including unloaded chunks and negative coordinates).
- **Rocks & craters**: Plain/hill chunks scatter one `InstancedMesh` of 12–27 dodecahedral rocks with family silhouette profiles (`ice` glacial spires, `volcanic` broad monoliths, `canyon` flat slabs, `tundra` low erratics, `mineral` angular outcrops, `desert` hoodoos); rocks are decorative (no collision). Plain chunks have a `30%` chance of 1–2 seeded craters (radius `20–60`, depth `8–20`, 9-chunk neighbor stencil).
- **Surface materials & downwash**: `SurfaceMaterials.ts` defines 7 active solid/granular presets (`sand`, `rock`, `snow`, `ash`, `salt`, `redrock`, `moss`) plus 3 future-ready liquid/viscous presets (`water`, `sulfur_pool`, `lava`), queried via `TerrainManager.getSurfaceAt(x, z)`. Below `22` units clearance (including dipped wingtips) above minimum speed, `GroundEffectParticles` emits twin V-wake terrain-tinted spray in a single pooled `InstancedMesh` per active shape (1 draw call on dry worlds), boosted during NOS and suppressed under reduced motion.
- *Legacy note*: old `BIOMES` list, biome lengths, canyon/gorge generators, and color-hop settings in config are inactive.

## 3. Flight, Controls & NOS Capacitor
**Sources:** [Simulation.ts](src/engine/Simulation.ts), [ShipController.ts](src/engine/ShipController.ts), [NosCapacitor.ts](src/engine/NosCapacitor.ts), [GameEngine.ts](src/engine/GameEngine.ts)

`GameEngine` caps frame delta at `0.1 s`; `SimulationClock` advances physics in `1/120 s` substeps (`dtScale = step × 60`). Orientation uses incremental quaternion rotations from damped torque (`damping^dtScale`). Pause/blur clears inputs and the accumulator.

| Input | Action |
| --- | --- |
| `W` / `S` | Pitch up / down (inverted **only** when `invertWSPitch` is enabled) |
| `ArrowUp` / `ArrowDown` | Pitch up / down (always fixed; never inverted) |
| `A` / `Left`, `D` / `Right` | Bank left / right (sustained bank-induced yaw from right vector) |
| `Q` / `E` | Rudder left / right (differential thruster glow + yaw trim) |
| `Shift` | NOS boost (gated by `NosCapacitor` & plasma) |
| `Space` | Airbrake toward min speed |
| `Escape` / `F` | Pause/resume (exits fullscreen first) / Toggle fullscreen |

- **Speed & calibration**: Internal speed `[40, 250]`, cruise `100`, `forwardScale: 0.0135`. True speed = `speed × forwardScale × 60` m/s (`~81 m/s` / `292 km/h` cruise, `~117 km/h` brake, `~729 km/h` terminal dive/NOS). HUD, `FlightRecord`, and debrief average speed all use `× 3.6` for 1:1 km/h parity. `agilityReduction: 0.3` trims torque up to 30% at top speed. `legacyPitchBoost` defaults to `false`.
- **Invert W/S pitch (M4)**: `PersistenceService` stores `flight_sim_invert_ws_pitch` (`'1'`/`'0'`, default `false`) separately from sealed v1 `flight_sim_users`. Toggle via `InvertPitchControl` (`Settings` in Flight manual & Pause modals); live-syncs to `GameEngine` and `SandboxEngine` without WebGL remount and updates the `Controls` legend.
- **NOS capacitor (`CONFIG.nos`)**: Caps continuous boost at **`3.5 s`** with proportional **`10.0 s`** full recharge (`1.75 s` burn → `5.0 s` cool). Exhausting to `0%` triggers overheat lockout until cooled to **`35%`** (`~3.5 s`).

## 4. Collision, Altitude & Destructive Crashes
Collision samples ship center and local wingtips `±7.8` each substep; any sample `< groundY + groupYOffset + 1` triggers a crash (not full swept hull). Altitude = `ship.y - groupYOffset` (distinct from terrain clearance).

| Condition | Response |
| --- | --- |
| Clearance `< 15` | Pull-up warning + subtle shake (`warningShakeTimer: 0.08 s`) |
| Center/wing `< surface + 1` | Terminal terrain crash |
| Altitude `≥ 150` | High-altitude warning; `3×` plasma drain |
| Altitude `≥ 200` | `10×` drain + `3 s` loss timer (resets below `200`; overrides pull-up warning) |

Hull health is not reduced by gameplay (terminal collisions). On impact, `TerrainManager.deformImpact(x, z, 28, 12)` carves/scorches loaded vertices and blasts rocks outward; `CrashEffect` runs a `1.45 s` sequence (22 rock slabs, 10 livery hull panels, 24 debris shards, 26 sparks, fireball, trajectory-aligned shockwave ring, smoke, flash `PointLight`, `crash-explosion.wav`, upward camera pull).

## 5. Plasma Recharge Towers & Economy
**Sources:** [PlasmaRecharger.ts](src/engine/PlasmaRecharger.ts), [PlasmaPlacement.ts](src/engine/PlasmaPlacement.ts), [masterConfig.ts](src/engine/masterConfig.ts)

- **Drain**: Base `0.04`/tick (`2.4 plasma/s` cruise). NOS boost multiplies by **`3.4`** (`~8.16 plasma/s`, `~1.6×` higher cost/km than cruise). Altitude multipliers stack. `fuel.enabled: false` disables drain and tower spawning/pickup (altitude timer and terrain crashes remain active).
- **Pickup math**: Sweeps previous-to-current ship segment through vertical slab `[0, 90]`, horizontal radius `≤ 15`:
  - `precision = (1 - 0.65 × height/90) × (1 - 0.35 × horizDist/15)`
  - `fuel = max(18, 75 × precision)` (capped at tank max)
  - `points = 250 + round(350 × precision)` (`250–600 cr`) + `RechargeSound` chime + particle burst.
- **Spawning**: One active tower at a time (`firstDistance: 500`, `minDistance: 320`, `maxDistance: 950`, `maxSearchDistance: 1050`, `lifetime: 30 s` with final `6 s` amber pulse). Bounded heuristic search (up to 21 candidates: `3` distance scales × up to `7` angles) across speed/fuel distance, turn angle (`maxAngleOffset: 0.85`, `difficultyRampCount: 8`), pad slope, and 10-station × 3-lane clearance (`routeClearance: 16`). See [ALGORITHMS.md](ALGORITHMS.md#plasma-tower-placement).
- **Credits & upgrades**: Distance pays `0.20 cr/m` (`200 cr/km`), banked **once** (`floor(engine.points)`) on crash or manual end. Drive Efficiency (only purchasable upgrade): costs `[0, 2500, 5000, 9500, 17500, 30000]` (`64,500 cr` total), reductions `[0, 10%, 19%, 27%, 34%, 40%]` (`+5–6 s` cruise `42 → 69 s`, `+1.4–1.8 s` NOS `12.2 → 20.4 s` per tier). Six free light aerospace liveries: `Ceramic`, `Alabaster`, `Glacier`, `Titanium`, `Nimbus`, `Quartz`.

## 6. Atmosphere, Lighting, Audio & Aircraft
- **Sky (`SkyManager.ts`)**: 4-band procedural dome, directional sun + halos (hidden at Night), stretched 3D cirrus clouds, `FogExp2` terrain haze + separate celestial haze extinction, 1,400 altitude-faded seeded stars (`20%` warm / `80%` cool, hidden in Daylight), banded gas giant (`radius 135–200`, `78%` ring chance with Cassini gap + planet shadow, additive limb shell), and mineral moon (`radius 35–70`).
- **Lighting (`LightingManager.ts`)**: Per-mood `MOOD_RIGS` 3-point rig — key `DirectionalLight` (`2048²` PCFSoftShadowMap; ringed-planetlight at `y ≥ 0.58` for Twilight/Night), hemisphere bounce, low chromatic ambient (`0.04–0.08`), cool counter-azimuth fill, cross-angled rim light, and procedural sky PMREM `scene.environment` IBL. Exposure per mood (`0.98` Night → `1.18` Golden hour).
- **Cloud-break launch**: `entryDuration = 3.6 s` starting at `5.2×` dense fog fading smoothly to base horizon haze while radio stays silent.
- **Camera, post & buffet**: Chase offset `[0, 6.5, -26]`, lookAt `[0, 3, 25]`, FOV `73° → 88°`, boresight marker at `180` units. ACES tone mapping + half-res `UnrealBloomPass` (`threshold: 0.8`, `strength: 0.35 + speedRatio × 0.15`). Render-only `speedBuffet` (`onset: 155`, `amp: 0.22`, `roll: 0.0055 rad`), `hullBuffet` (`onset: 60%`, `amp: 0.028 rad`, pitch `55%`, `offset: 0.24`), and `boostKick` (`0.008 rad` over `0.24 s`), restored in `finally`. Suppressed under reduced motion / Off.
- **Ship (`ShipModel.ts`, `ShipThrusters.ts`)**: Procedural Scout / 01 (`SHIP_SCALE = 2.25`, wingspan `±8.8`), clean dorsal spine (M2 removed `ventGeo`/`trimGeo`), framed clearcoat canopy, recessed intakes, movable elevons. Thrusters **stay ON** during boost with Fresnel sheath + shock-diamond core + non-shadowing point lights (no wingtip trails, no headlights). Emissive clamped `[0, 2.6]` cruise / `[0, 4.2]` boost.
- **Audio (`BoostSound.ts`, `RechargeSound.ts`, `MusicManager.ts`)**: Procedural Web Audio NOS synth + plasma chime. Lazy-loaded dual-deck Flight Radio (`CONFIG.radio.playlist`: `'space'` default 3×96 kbps MP3 in `music/radio/space/`, or `'synthwave'` 4 legacy tracks in `music/radio/`), `0` fetched if muted, preload `16 s` ahead, `4.2 s` crossfade, `TARGET_VOLUME = 0.26`, `3.2 s` fade-in after cloud-break drop.

## 7. UI, Persistence & Verification
- **Desktop entry**: At entry, `DesktopEntry` checks for at least 900 CSS pixels of viewport width and excludes touch-only browsers. It admits a visitor when the window or inputs become supported and leaves an admitted session intact through resizing. The standalone world guide is outside this gate.
- **Screens (`App.tsx`)**: `onboarding` (locked `ShipPreview` + `HeroPlanet`), `mission` (`WorldPreview` + code loader), `hangar` (orbitable `ShipPreview` + 6 liveries + Drive Efficiency), `sandbox` (`SandboxEngine` orbital flight tutorial), `playing` (`FlightHUD` with `10 Hz` speed / `5 Hz` altitude sampling, compass radar, NOS bar, stacked alerts, radio), `result` (black-box Flight Report with `FlightRecord` series).
- **Persistence (`PersistenceService.ts`)**: Local-only sealed v1 `flight_sim_users` (`{ v: 1, d, s }`), `flight_sim_current_user`, separate `flight_sim_invert_ws_pitch` (`'1'`/`'0'`), `24×20` deterministic pilot crests (`PilotCrest.tsx`), corruption recovery copy, and in-memory fallback. Not server auth or anti-cheat.
- **Verification**: `npm run verify` runs CPU tests (`tests/engine.test.ts` invariants #1–#13 + core simulation), `tsc && vite build`, and `git diff --check`. Browser WebGL/UI checks are run live at `http://127.0.0.1:7070/`.
