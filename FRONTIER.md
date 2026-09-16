# Frontier pass

Follow-up: fixed-step rendering is interpolated; camera forward translation is no longer smoothed into variable chase lag. Speed particles use local coordinates and delta time, and default boost shake is disabled. This addresses visual jitter, not a guarantee against terrain-streaming/GPU stalls on every device. Original plasma towers are restored with terrain-aware site selection. Night skies are darker; four added sky tints and contrast-aware discovery improve variety while preserving terrain seeds.

Implementation summary and limitations. Detailed behavior lives in [GAMEMECHANICS.md](GAMEMECHANICS.md); planned work in [TODO.md](TODO.md); interface conventions in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

Direction: varied alien skies, faceted terrain and ship geometry, balanced momentum flight, a quiet instrument HUD, and an eventual asteroid-shooting loop. No enemies or weapons have been added in this pass.

Implemented: fixed 120 Hz flight substeps; separate boost and airbrake; sustained bank turns; reduced nose dip and shake; projected boresight; travel-based scoring; seeded terrain/rocks; crater queries independent of render load order; triangle-interpolated collision heights; wing clearance checks; bounded chunk creation; instanced rocks; world-space terrain colors; tone mapping; sky materials independent of ground fog; moving sun shadows; animated flaps; corrected wing normals and roots; responsive hangar and refreshed menus/HUD; pause input reset; storage validation and fallback; GPU cleanup for replaced preview meshes. The ineffective hull upgrade is no longer sold; saved upgrade levels remain intact.

The shared aircraft retains the original low-poly scout silhouette with refined materials and nozzle details, presented in the hangar with a fixed side-biased camera, subtle bank/pitch and dark cinematic atmosphere. Finish saves and propulsion behavior remain unchanged; no combat system is added.

## Remaining caveats

Mission, hangar and report now use viewport-height desktop workspaces; smaller/shorter windows retain readable scrolling. The rotating destination globe reflects profile colors and atmospheric mood, not a spherical map of the infinite terrain. Its renderer stops when hidden/offscreen or motion is disabled and has a static fallback.

- Collision checks cover the center and wing tips at short substeps, not a full swept hull. Rocks remain decorative. Hull damage should arrive with an explicit damage/collision system.
- Recharge placement scores bounded speed/fuel/terrain-aware candidates with sampled approach clearance; it is not a full route planner. When all candidates fail, a lowest-penalty fallback can still be difficult to reach. See ALGORITHMS.md.
- Terrain remains a heightfield, now with seeded spatial regions rather than concentric bands. Overhangs, caves, and free-standing asteroids require separate geometry/collision systems.
- Terrain creation is budgeted on the main thread, not a worker. Startup builds nine nearby chunks; device-specific frame-time profiling remains useful.
- Fixed-seed terrain and rocks are reproducible. Each world profile now coordinates sky, haze, terrain and lighting; biome changes no longer randomize sun intensity or horizon color. Legacy terrain color-hop settings are retained but no longer drive surface colors.
- UI is responsive, but flight still requires a keyboard. No touch/gamepad controls or configurable graphics menu yet.
- The current speed readout retains the game's original scale; displayed km/h and world movement aren't physically calibrated.
- Storage falls back to the current session if browser persistence fails. Corrupt JSON is copied to a recovery key where storage is available.
- Fixed-step flight does not make the entire game deterministic: collection, altitude checks and some effects remain frame-level, and recharge offsets/visual effects use unseeded randomness.
- World codes do not save flight state or migrate old generator rules. The selected destination is not automatically restored after reload.
- With non-default `fuel.max`, recharge spawning needs normalized fuel percentage. Disabling fuel also leaves high-altitude warning copy referring to plasma; terrain collision and altitude loss remain active.

## Atmosphere overhaul

`SkyManager` owns a continuous procedural atmosphere with seeded times of day and weather, sparse altitude-faded stars, a slowly rotating banded planet, optional translucent dust rings with planetary shadow, a lit atmospheric limb, and a smooth, haze-softened mineral moon. The planet's dark side uses directional illumination rather than emissive fill. The visible sun, planetary lighting, and terrain shadows share the active `WorldProfile.lighting.position`. Time-of-day sunlight and a cool hemisphere fill preserve terrain facets; the horizon and terrain haze use the same palette. No image downloads or extra dependencies are required.

Tune coherent world families and variation in `src/engine/WorldProfile.ts`; shared sky defaults remain in `src/engine/ModuleConfigs/skyConfig.ts`, while geometry segmentation and shader formulas live in `SkyManager.ts`. Bodies retain fixed world bearings while the whole sky follows camera translation. This is stylized scenery, not an orbital simulation or a volumetric atmosphere.

## Flight Division UI and world profiles

The old screen styling is no longer loaded. `system.css` and `Interface.tsx` supply a common product language for local pilot access, mission selection, aircraft configuration, HUD, pause, manual, and results. See `DESIGN_SYSTEM.md` for tokens, hierarchy, accessibility behavior and extension rules. The local account model is explicit; existing saves are preserved. Same-world retry, new destination and validated world-code loading are distinct actions. Ending a flight manually banks credits once, just like a crash result.

World generation v1 chooses desert, ice, volcanic or mineral geology with continuous domain-warped regions. Sky revision 4 independently varies dawn/daylight/golden-hour/twilight/night, weather and cloud patterns. Existing codes preserve their terrain/names but receive the revised sky. Same-code retries keep their conditions; this is not a live day/night cycle. Atmospheric extinction reduces celestial contrast toward the horizon; body/ring lighting and the visible sun use one directional source. World identity remains stable throughout a flight instead of randomly changing palette as biome labels change. Codes reproduce the current generator/configuration, not arbitrary future changes to its rules.

## Next combat slice

Add a weapon module with fire rate, projectile speed, lifetime, heat, muzzle offsets, and damage. Fire toward the existing boresight convergence point. Start with a small pooled asteroid field, swept projectile collision, hit flashes, and low-poly fragments. Keep weapon input separate from flight input; disabling `fuel.enabled` must not disable combat. Decide whether hull damage and heat replace survival fuel after the shooting loop is playable.
