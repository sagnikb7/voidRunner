# Generation and flight algorithms

This guide describes the implemented rules, not future guarantees. Exact tunable values live in `src/engine/masterConfig.ts` and `src/engine/ModuleConfigs/`. Mechanics and reward formulas are also documented in [GAMEMECHANICS.md](GAMEMECHANICS.md).

## Display-only motion and telemetry

`FlightHUD.tsx` samples airspeed every 250 ms in 5 km/h steps and altitude every 500 ms in 5 m steps. These are presentation values, never inputs to flight physics or warnings. Clearance (0–100 m gauge) and plasma reserve retain current engine values; detailed clearance is available in pause. Warning text removes the rapidly changing critical-altitude countdown while preserving the engine's timeout and immediate danger state.

`SpeedBuffet.ts` maps speed/top-speed from 0.85–1 through smoothstep (`t² × (3−2t)`), then eases its intensity with `1−exp(−6dt)`. Two continuous sine waves drive a maximum 0.009 rad hull roll, with pitch at 40% amplitude. This is applied only to the interpolated render pose; physical transforms are restored in `finally`. The camera target, collision sampling, aim and travel scoring never consume the vibration. Reduced motion/Off disable it; Low applies 35%. Tune `motion.hullBuffetOnset` and `motion.hullBuffetAmplitude`; the separate camera speed-buffet amplitude remains zero by default.

## Flight debrief

Flight debrief values come from `FlightRecord.ts`: after each non-colliding completed physics step, accumulate simulation time and traveled distance and retain peak speed/highest altitude. Paused time and the crash animation do not count; long-frame simulation clamping means this is flight simulation time, not a wall-clock stopwatch. A successful tower collection increments pickups once. On completion, the UI receives a detached snapshot; banked credits still come from the existing once-only persistence transaction. Records are session-only, reset with a new engine, and do not add historical storage or invented performance grades.

## Planet identity and sky

`WorldProfile.ts` converts an unsigned 32-bit seed into an eight-digit world code. Independent pseudo-random streams prevent appearance changes from accidentally reshuffling terrain and names.

1. The terrain/name stream selects desert, ice, volcanic or mineral geology, a name, terrain amplitude/frequency, spatial-region scale and celestial layout.
2. The sky stream chooses dawn, daylight, golden hour, twilight or night, then clear/high-cloud/hazy weather. It coordinates sun elevation/azimuth, cloud scale/offset, haze and ambient lighting. Night has no direct sun, darker sky colors and stronger stars; cool fill preserves ridge visibility.
3. A separate appearance stream adds polar-blue, amethyst, copper or jade tint, plus cloud/haze/ring variation. It does not change landscape geometry.
   Sky revision 4 reduces terrain fog density by one third for clear weather, one quarter for high cloud and one fifth for hazy weather versus revision 3. Celestial extinction is also reduced independently, retaining distance cues without washing out the visible planets. Seeded geography, weather and time-of-day choices are unchanged.
4. `discoverWorld` cycles contrasting time-of-day targets and searches up to 512 candidate seeds for a different family and sky style. If none satisfy every preference, it falls back to the last matching time-of-day candidate (or the current world if none matched). Explicit code loading and retry do not use this discovery search.

Terrain/name generation remains version 1; sky revision is 4. Old codes keep terrain/names but receive current sky rules. Version numbers are metadata: old-generator dispatch/migration is not implemented. Conditions stay fixed during a flight. Recharge placement/effects are not a deterministic full-flight replay.

## Terrain shape, collision and streaming

`TerrainManager.ts` uses seeded noise in world coordinates rather than per-chunk random shapes.

1. Domain-warped region noise selects and smoothly blends neighboring landform types. Regions are spatial, not rings around the start point.
2. Fractal noise supplies broad elevation and smaller detail. Family rules add dunes/plateaus, volcanic depressions or mineral terraces; world amplitude/frequency vary scale and relief.
3. Deterministically placed craters modify height independently of render order. A radial blend creates only the safe launch clearing.
4. Chunks sample the same world height function on a grid. Collision queries interpolate the same triangle diagonal as the visible mesh, avoiding a mismatch between smoothed mathematical height and rendered triangles.
5. Missing chunks are prioritized by proximity and created within a per-frame count budget; distant chunks are disposed. Rocks use instancing. Height/crater caches avoid repeated expensive sampling and are bounded.

Tune chunk size/resolution/render distance/build budget in `terrainConfig.ts`, and family shaping in `WorldProfile.ts`/`TerrainManager.ts`. Lower resolution preserves a more faceted look. Count-limited streaming is not a wall-clock budget: a new chunk or cache refill can still cause a main-thread hitch. There is no worker pipeline or full swept-hull collision; decorative rocks do not collide.

## Plasma tower placement

`PlasmaRechargerManager` requests a site only when it needs a new active tower. `PlasmaPlacement.ts` performs a bounded candidate search, not a navigation-mesh or autopilot solve.

1. Project the ship's heading onto the ground plane; near-vertical headings fall back to world-forward to avoid a zero direction.
2. Start from the first-tower distance (500), or interpolate 250–500 with normalized fuel percentage. Increase the base distance to allow at least 3.5 seconds of reaction at current world speed, capped at 650 before candidate scaling. Below 20% fuel, prefer a closer 2.5-second approach, with a 120-unit minimum.
3. Increase possible turn angle over the first 20 collections. Reduce that range when fuel is low or speed is high. Sample a random preferred angle plus center and symmetric alternatives; deduplicate equal angles.
4. Test three distance scales (1, 0.8, 1.2), for at most 18 candidate sites. For each, sample the ground at the pad and four neighboring points, then ten approach stations across three lanes (center and ±8 units).
5. Prefer sites whose interpolated approach maintains 16 units of ground clearance, pad variation is no more than 5, vertical change/distance is no more than 0.25, and target altitude is below the warning threshold. Rank these by turn preference, distance preference and altitude change.
6. If all candidates fail, return the lowest-penalty finite candidate instead of removing recharge entirely. Therefore placement is **terrain-aware, not guaranteed reachable**. If no finite candidate exists, retry on a later update. No tower meshes are built until a site is selected.

Passed towers more than 180 units behind the current heading expire so a missed tower does not block the next spawn until its full 30-second lifetime. Depleted/expired towers are cleaned up by distance and a bounded retained-count rule. The optional X constraint is applied before scoring.

Tune `plasmaRecharger.spawning`, `maxAngleOffset`, `difficultyRampCount` and `beamRange`. Actual world speed is supplied by GameEngine; fuel is normalized against `fuel.max`. Height samples are static and the approach is straight/interpolated, so abrupt turns, narrow ridges between samples and future moving obstacles are not solved.

## Tower collection and visuals

The original ground pad and upward conical beam are restored; rock clusters and recharge ribbons are not active mechanics. A faceted plinth, luminous ring, rising shader filaments and a short-range non-shadowing point light provide the visual treatment.

Collection clips the previous-to-current ship segment to the beam's vertical interval (0–90 above the pad), then finds its closest horizontal point to the tower. A horizontal distance of at most 15 awards fuel once, including a fast pass between rendered frames:

`fuel = 70 × (1 - 0.8 × height / 90) × (1 - 0.5 × horizontalDistance / 15)`

The reward ranges from 7 at the upper outer edge to 70 at the base center, plus 500 points per tower. Fuel is capped at capacity. The pad stays behind, while its beam, ring and local light switch off. Geometry and materials are deduplicated during disposal. Decorative tower geometry does not add a separate obstacle collision system.

## Flight smoothness and camera

Physics advances in bounded 120 Hz substeps. Rendering interpolates the last two simulation poses using the clock remainder; collision, fuel and scoring continue reading the actual simulation state. Render-only transforms are restored after drawing.

The chase camera directly follows interpolated forward travel and smooths the relative offset/orientation. Its default offset is 26 units behind and 6.5 above the ship; the hangar camera is separate. Speed particles are local to the interpolated ship transform and move with delta time. They use a procedural soft-disc texture and fixed screen-space size (2 pixels, 36 points, max opacity 0.25), so they cannot grow into large squares near the camera. Collection particles use the same soft shape at 3 pixels. Default speed buffet is disabled; exhaust, wing trails and restrained FOV change convey boost. These changes reduce visual jitter but do not eliminate device-specific GPU or terrain-streaming stalls.

## Regression checks

`npm test` covers deterministic worlds, time/weather variety, contrast-aware discovery, triangle-matched terrain queries, fixed-step and interpolated motion, swept one-shot tower pickup, depletion/expiry, shared-resource disposal, terrain-obstructed candidate selection, low-fuel proximity and near-vertical heading fallback. Browser shader/layout checks remain manual/isolated QA rather than a committed browser suite.
