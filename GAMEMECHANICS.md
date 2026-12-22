# Game mechanics

Current implementation reference for Void Runner. For setup see [README.md](README.md); for interface rules see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). Values below describe checked-in defaults, not guarantees for every future configuration.

## World identity

**Source:** [WorldProfile.ts](src/engine/WorldProfile.ts)

`createWorld(seed)` normalizes a seed to an unsigned 32-bit integer and creates a reproducible profile without mutating shared defaults. Missing seeds come from `crypto.getRandomValues`. The eight-character hexadecimal world code is the seed, not a saved flight.

| Family | Regions | Distinct shaping |
| --- | --- | --- |
| Desert | Dune basin / Sandstone shelf / Eroded ridge | Directional dunes and plateau-like shelves |
| Ice | Ice field / Fractured shelf / Glacial ridge | Colder palette with scaled base landforms |
| Volcanic | Caldera floor / Basalt terrace / Volcanic ridge | Depressed plain areas and stronger relief |
| Mineral | Salt basin / Mineral badlands / Weathered highland | Smoothed stepped shelves |

Profiles coordinate regional colors/forms, terrain amplitude/frequency, region scale, haze, sky palette, sunlight, planet placement/size/tilt/rotation, rings and moon placement. Sky revision 4 uses an independent seeded stream for five times of day (dawn, daylight, golden hour, twilight, night), clear/high-cloud/hazy weather, sun azimuth/elevation and cloud coverage/scale/offset. Conditions are fixed for a flight, not an advancing day/night cycle. Terrain/name generation remains v1; old codes now receive revised skies. They remain stable during the flight; discovery does not reroll the atmosphere.

App chooses one profile initially (`terrain.seed` can override that first seed). Load a code or choose New destination to replace it. Launch and same-world retry retain the selected profile. Reloading the app does not restore the last selected destination automatically.

Generator `version: 1` is metadata. Old-version dispatch/migration is not implemented: codes reproduce geography only under matching generation rules and configuration. Terrain, rocks and sky composition are seeded; recharge offsets, particles and shake are not. This is not deterministic replay of every game event.

## Terrain generation

The mission/report globe is an illustrative preview using the selected profile's terrain palette, sky and lighting. Its rotating sphere and clouds do not map the infinite flight heightfield or advance in-flight time of day. Pause/reduced-motion affect preview motion only.

**Source:** [TerrainManager.ts](src/engine/TerrainManager.ts)

### Chunk streaming

The plane is divided into 200-unit chunks with 16 × 16 subdivisions: 289 vertices and 512 surface triangles per chunk. A render distance of 4 targets a 9 × 9 neighborhood (81 chunks; 41,472 surface triangles, excluding rocks/sky/ship, spanning ~1.8 km). Startup builds nine nearest chunks; subsequent updates build at most `chunksPerFrame` (2). Distant chunks are unloaded. Construction happens on the main thread.

Chunks are centered on integer multiples of chunk size. Their scene groups add `terrain.groupYOffset` (-50) to the sampled height. Height and crater caches are bounded independently of rendered chunk residency.

### Spatial regions and surface shape

Two independent seeded simplex fields drive surface detail and geographic regions. Region selection uses a domain-warped spatial noise field, not distance traveled or concentric biome bands:

```text
warped field(x, z) → neighboring region index + smooth transition
height = lerp(landform A, landform B, transition)
         + broad terrain variation - crater depression
```

The field blends three ordered landforms: plain, hills and ridge. Each uses three FBM octaves at base frequency `0.003 × profile.frequency`. Successive octaves multiply frequency by 2.1 and amplitude by 0.5, then normalize the sum. Ridge noise folds each octave with `(1 - abs(noise))²`; other forms remap noise to approximately [0, 1].

Before family-specific shaping and profile amplitude scaling, base heights are:

| Form | Formula |
| --- | --- |
| Plain | `n × 14` |
| Hills | `n^1.4 × 65` |
| Ridge | `n^1.6 × 125` |

The base terrain offset is -45. Desert/mineral/volcanic variants modify these shapes in `sampleLandform()`; ice uses the base formulas with its profile scaling. Only the launch clearing is radial: nearly flat inside radius 90, smoothly blended into normal terrain by radius 260. Paused flight context reports Departure zone there, then geographic region names with transition hysteresis to avoid boundary flicker.

The old BIOMES list, cumulative biome lengths, CANYON/GORGES generators, canyon spawn constraint, and palette/sun random walks no longer drive terrain. Retained config fields are not active implementations.

### Height queries and collision agreement

Mesh vertices use `sampleHeight`. `getHeight(x, z)` finds the surrounding grid cell and interpolates its actual triangle using PlaneGeometry's diagonal. It is authoritative for terrain collision, marker placement and camera floor clamping, including queries made before chunks load.

World surface height is `getHeight(x, z) + terrain.groupYOffset`. Negative coordinates, query ordering, unloaded revisits and per-family raycast agreement are regression-tested.

### Color, rocks and craters

Surface vertex colors blend the profile's neighboring region colors, with stable elevation/noise modulation. Materials remain flat-shaded. Per-chunk shade hopping and old height-gradient switches are not used.

Plain/hill chunks receive one InstancedMesh of 12–27 dodecahedral rocks. World seed plus chunk coordinates determines positions, scales, rotations and instance tint. Rock density is currently hardcoded in `scatterRocks()`; active rock config controls spread and size. Rocks cast/receive shadows but have no collision or damage logic.

Plain chunks may receive one or two craters, gated by the configured chance. Seeds include both chunk coordinates and world seed. Queries lazily generate crater data for the current chunk and eight neighbors, independently of rendering. Each overlapping crater subtracts:

```text
depression = depth × (1 - distanceSquared / radiusSquared)²
```

The neighbor stencil assumes the configured crater extent remains local; revisit it if crater radii become larger than the surrounding chunks.

## Flight and timing

**Sources:** [Simulation.ts](src/engine/Simulation.ts), [ShipController.ts](src/engine/ShipController.ts), [GameEngine.ts](src/engine/GameEngine.ts)

App requests animation frames. GameEngine caps frame delta at 0.1 seconds; SimulationClock advances flight in 1/120-second substeps. Controller tuning uses legacy 60 Hz units via `dtScale = step × 60`. Movement, terrain collision, distance score and fuel drain run in these substeps. Rendering, camera, recharge collection, altitude checks and most effects remain frame-level systems. Old delta-smoothing config values are not the active clock.

Inputs add torque to angular velocity. Damping uses `damping^dtScale`; local X/Z/Y rotations increment the ship quaternion. Do not replace free-flight orientation with direct Euler assignments.

| Control | Behavior |
| --- | --- |
| W / Up, S / Down | Pitch up / down |
| A / Left, D / Right | Bank left / right |
| Q / E | Rudder left / right |
| Shift | Thrust/boost |
| Space | Brake toward minimum speed |
| Escape | Pause/resume; the HUD shows “Press ESC to pause” |

Bank-induced yaw comes from the world-space right vector, so a held bank continues turning after roll input is released. Gentle nose dip and downward displacement remain. Flaps respond to pitch/roll; yaw differentially changes thruster glow.

Diving adds speed; climbing removes speed; level drag tends toward cruise. Boost adds throttle in all three cases. `legacyPitchBoost` is false by default; enabling it additionally couples pitch-up input to thrust.

Internal speed is bounded by 40–250 with cruise 100. High-speed torque authority reduces by up to 30% (`agilityReduction: 0.3`). Movement is `forward × speed × forwardScale × dtScale` (`forwardScale: 0.0135`), plus gravity displacement. HUD speed, flight-record telemetry, and debrief average speed all use the exact physical calibration `speed × forwardScale × 60 × 3.6` (~292 km/h cruise, ~117 km/h airbrake, ~729 km/h terminal NOS/dive) so distance ÷ time matches displayed km/h 1:1.

Pausing or losing window focus clears held inputs and the substep accumulator. A background stall does not fast-forward the entire missing interval.

## Collision and altitude

Collision checks sample the ship center and local X offsets ±7.8 after rotation into world coordinates, each substep. A sample below terrain plus the 1-unit collision offset starts a crash. This is not swept/full-hull collision. Rocks are decorative.

Altitude is `ship.y - terrain.groupYOffset`; ground clearance subtracts actual sampled terrain height as well. They are not interchangeable, especially over ridges.

| Condition | Default response |
| --- | --- |
| Current/ahead ground clearance below 15 | Pull-up warning and mild shake |
| Center/wing sample below surface + 1 | Terrain crash |
| Altitude at least 150 | High-altitude warning; 3× fuel drain |
| Altitude at least 200 | 10× drain and a 3-second loss timer |

Descending below 200 resets the critical timer. At critical altitude its warning takes precedence over the pull-up warning. Fuel disablement does not disable terrain collision or the altitude-loss timer; the high-altitude warning still mentions plasma even when that module is disabled.

Hull health is initialized and emitted in stats but not reduced by gameplay. Collision is terminal rather than incremental damage. On terrain impact, `TerrainManager.deformImpact()` carves and scorches a jagged blast crater directly into loaded chunk vertices (and scatters nearby rocks), while `CrashEffect` ejects world-tinted rock slabs, livery-colored hull panels, sparks, fireball, and smoke during a 1.45-second settle window with an upward camera pull before the Flight report.

## Plasma rechargers

**Source:** [PlasmaRecharger.ts](src/engine/PlasmaRecharger.ts)

When fuel is enabled, the manager keeps one uncollected, unexpired marker active after each update. Used/expired markers can remain until distant cleanup. Each new manager resets the module-level collection count.

The original ground-pad/conical-beam tower is active again. Low, centered passes collect more plasma. Collection sweeps the ship's previous-to-current segment through the beam's vertical slab and finds the nearest horizontal point, preserving fast-boost pickups. The one-shot fuel formula is `70 × (1 - 0.8 × heightAbovePad / 90) × (1 - 0.5 × horizontalDistance / 15)`; accepted height is 0–90 and horizontal distance ≤15. Each pickup grants 500 points and fuel is capped at capacity.

Spawning now compares up to 18 distance/angle candidates. Reaction distance grows with actual speed; low fuel brings candidates closer and reduces turn angles. Each candidate checks pad slope and a ten-station, three-lane approach corridor. Feasible candidates are preferred; if none exist the lowest-penalty finite site is used, so reachability is not guaranteed. Missed towers far behind the heading expire early. See [ALGORITHMS.md](ALGORITHMS.md#plasma-tower-placement) for exact rules and tunables.

Base drain is 0.04 per legacy tick, or 2.4 per simulated second before upgrades/multipliers. Tactical NOS boost multiplies drain by 3.4 (~8.16 plasma/s, ~1.6× higher cost per km than cruise) so boost is a deliberate burst resource; altitude multipliers apply as above. Towers spawn up to 950 m ahead (30 s lifetime) so the heading-up compass radar guides distant approaches, and successful fly-throughs trigger a procedural Web Audio chime (`RechargeSound`). `fuel.enabled = false` skips both drain and marker updates/collection. No automatic eco-mode regeneration exists.

## Atmosphere and lighting

**Sources:** [SkyManager.ts](src/engine/SkyManager.ts), [LightingManager.ts](src/engine/LightingManager.ts), [skyConfig.ts](src/engine/ModuleConfigs/skyConfig.ts)

SkyManager owns a camera-relative group with fixed world bearings:

- A continuous procedural dome blends time/weather-conditioned horizon/middle/zenith/ground colors, a directional sun disc and halo, and seeded cirrus patterns. High-cloud skies increase coverage and soften sunlight.
- One seeded Points field contains 1,400 stars by default, faded near the horizon and hidden in daylight. Night increases star visibility and suppresses the sun disc/halo. This replaces the old multi-tier/clumped starfield, galactic band and nebula planes.
- One banded gas planet and one mineral moon use smooth spheres and procedural detail. The planet rotates slowly around its local Y axis. Seeded parameters vary placement, size, tilt and colors.
- Rings are optional per profile. Their shader provides broad bands, a gap, planet shadow and atmospheric extinction; they are not collidable objects.
- The planet's atmospheric shell adds a restrained lit limb. Surface shading combines directional light with low ambient fill; elevation-dependent aerial perspective reduces body/ring contrast toward the horizon.

The sky has its own atmospheric shading rather than the terrain's distance fog. FogExp2 uses profile horizon color/density for terrain. This is stylized scenery, not physical orbital mechanics or volumetric scattering.

The light rig is managed per time-of-day mood (`MOOD_RIGS` in `LightingManager.ts`) with a primary key `DirectionalLight` (2048² soft shadows), sky-to-darkened-ground `HemisphereLight`, low chromatic `AmbientLight` (never pure white), counter-azimuth cool sky fill, cross-angled horizon rim light, and a procedural sky PMREM `scene.environment` IBL map for metallic/clearcoat aircraft reflections. At Twilight and Night, `WorldProfile.lighting.intensity` remains 0 while `LightingManager` places a cool directional planetlight key aligned with the ringed planet's azimuth so night ridges cast dramatic shadows. Terrain chunks and ship meshes both cast and receive shadows.

## Camera, effects and aircraft

Both hangar and flight use the same thruster effects: two non-shadowing, short-range point lights, nozzle halos, fading exhaust cones and short wing trails above cruise thrust. Left/right effects follow the existing differential-thrust inputs. The hangar uses the selected world's ambient/sun rig and ACES exposure 1.15, preserving its camera angle; gameplay still includes terrain, sky and bloom. Speed buffet amplitude is bounded by `motion.speedBuffetAmplitude` (0 by default; disabled after jitter testing); OS reduced motion suppresses camera shake, not flight movement or FOV changes.

GameEngine smooths chase position/up/FOV, clamps the camera above terrain and projects a point 180 units along the ship's forward axis into the HUD. That marker is ready for future weapon convergence, but does not fire or target-lock.

ACES tone mapping, bloom and OutputPass preserve facets while emphasizing bright engines/plasma. Bloom is `0.35 + speedRatio × 0.15` where speedRatio spans internal minimum to maximum speed, not idle to cruise. Speed lines, shake and particle effects still contain render-frame-dependent/unseeded behavior.

ShipModel retains the original procedural scout silhouette: long wings, slender fuselage, smoked canopy, twin nacelles and animated flaps. Refinements include material tuning, framed canopy, recessed engine intakes and tapered nozzle collars. During Shift boost, twin engine plumes and thruster lights surge smoothly while `BoostSound` synthesizes a zero-latency continuous procedural NOS afterburner burn (with speed modulation and release blowoff purge). Existing center/±7.8 clearance sampling and flight physics are unchanged. ShipPreview owns an independent flight study (orbitable in Hangar; locked non-draggable elevated 3/4 hero framing on the homepage over a slowly rotating 3D `HeroPlanet`).

## UI, persistence and upgrades

**Sources:** [App.tsx](src/App.tsx), [PersistenceService.ts](src/engine/PersistenceService.ts), [Interface.tsx](src/components/Interface.tsx)

App uses `onboarding / mission / hangar / playing / result` screen state plus local pilot access and modal state. Native dialogs handle manual/pause focus and Escape. The in-flight radio lives beside plasma at lower right and is configured via `CONFIG.radio.playlist` (`'space'` default with 3 eerie 96 kbps MP3 tracks in `music/radio/space/`, or `'synthwave'` with the 4 legacy tracks retained in `music/radio/`). Tracks are dynamically imported and lazy-loaded (0 tracks if muted, only Track 0 on start, next track preloaded 16 s before end, finished deck unloaded after fade-out). After the silent 3.4 s cloud-break drop, Flight Radio fades in over 3.2 s, shuffles once per flight, crossfades over 4.2 seconds, and repeats the same order until the flight ends. Music is on by default; its toggle is available in the HUD and pause dialog. The shared Flight Division UI replaces the old screen CSS imports.

Distance scoring adds `0.20` credits per world unit (`200 cr/km`) traveled during successful movement substeps; looping does not reset it. Plasma pickups pay `250 + round(350 × precision)` (`250–600 cr`) to reward low, centered passes. On terminal flight completion or explicit End flight & bank credits, App awards `floor(engine.points)` once. Closing/reloading the page mid-flight does not bank that in-flight score.

Drive efficiency is the only purchasable upgrade: levels 1–5 cost `2,500 / 5,000 / 9,500 / 17,500 / 30,000` credits (`64,500 cr` total, ~1.9× geometric progression), reducing base plasma drain by `10% / 19% / 27% / 34% / 40%` so each tier delivers an evenly balanced `+5–6 s` cruise (`42 → 69 s`) and `+1.4–1.8 s` NOS (`12.2 → 20.4 s`) endurance gain. Purchases are disabled when fuel is disabled. Six free light aerospace finishes—Ceramic, Alabaster, Glacier, Titanium, Nimbus, and Quartz—coexist with previously saved custom colors.

Legacy maxHealth levels are retained and still influence initialized capacity, but reinforcement is not sold and health UI is not displayed without damage mechanics.

Profiles live under `flight_sim_users`; the selected callsign uses `flight_sim_current_user`. Reads sanitize credits, upgrade levels and hex colors. Malformed JSON is copied to a recovery key when possible. Storage failures fall back to session memory. This is local profile persistence, not server authentication, cloud saving, secure currency or anti-cheat.

## Verification and remaining limits

`npm test` bundles CPU-side tests through Vite's esbuild dependency. Coverage includes fixed-step controls across 30/60/120/144 Hz, stall clamping, terrain order/revisit/triangle agreement, 100 deterministic profiles, all four families, region continuity, code parsing, mirrored wing normals, unavailable-storage fallback and sky resource-disposal events.

These tests do not create a browser WebGL context, compile shaders, exercise real input/focus, or measure GPU memory. Separate isolated Chrome checks covered the new screens, credit transactions, persisted finishes, retries and all four sky families at desktop/narrow widths. They are not yet a checked-in automated browser suite.

Release/performance gaps and possible combat additions are tracked in [TODO.md](TODO.md); high-level engine caveats remain in [FRONTIER.md](FRONTIER.md).
