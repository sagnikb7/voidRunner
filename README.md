# VoidRunner

Low-altitude procedural 3D flight simulation built with React 18, TypeScript, Three.js, and Vite. Pilot the Scout / 01 across seeded desert, ice, volcanic, and mineral worlds.

New destinations deliberately cycle contrasting times of day (including night), with polar-blue, amethyst, copper and jade sky palettes. Plasma recharges are ground-pad plasma towers: fly through their beams for a proximity-scaled top-up. The gameplay chase camera is farther back; fixed-step render interpolation and corrected speed particles reduce visual jitter, with boost shake disabled by default.

A browser-based, low-poly exploration flight game built with React, TypeScript and Three.js. Fly across seeded alien terrain, manage momentum and plasma, and return to a destination using its world code.

## Run

```sh
pnpm install --frozen-lockfile
npm run dev
npm test
npm run build
```

The checked-in lockfile is `pnpm-lock.yaml`; prefer pnpm for dependency installation. The npm script commands above also work with pnpm. Use a modern Node version compatible with your package manager; tests use modern APIs such as `toReversed`.

The production output is `dist/`. Deploy it to a static host. Menus are responsive; flying requires a keyboard and WebGL. `pnpm dev` serves on `127.0.0.1:5187` and stops with an error if that port is occupied.

## Controls

| Key | Action |
| --- | --- |
| W / Arrow Up | Pitch up |
| S / Arrow Down | Pitch down |
| A / D, Left / Right | Bank and turn |
| Q / E | Rudder left / right |
| Shift | Boost |
| Space | Airbrake |
| Escape | Pause / resume (shown as a small HUD hint) |

The aircraft advances automatically. Follow the terrain, brake before sharp ridges, and collect plasma markers if fuel is enabled. Stay below 150 m altitude; above 200 m, descend within three seconds. Ground clearance and altitude are different instruments. Terrain contact ends the flight. Credits are awarded for distance and plasma pickups, then banked once when the flight ends.

Weapons and destructible asteroids are future work. The current flight marker indicates the ship's forward aim direction, not an active weapon.

## Algorithm guide

See [ALGORITHMS.md](ALGORITHMS.md) for planet/sky seeds, terrain shaping and chunk streaming, tower candidate scoring, collection formulas, tuning controls and known limitations.

The tower search prefers clear approaches and flatter pads while adapting distance/turn angle to speed and fuel. It is a bounded heuristic, not a guarantee of reachability on every landscape.

## Mission and aircraft

Mission, hangar and flight report fit common desktop viewports without page scrolling, with flexible previews and compact controls. Narrow/short screens retain readable scrolling layouts. The destination card includes a rotating illustrative globe with the selected world's surface colors, cloud layer, atmospheric rim and lighting; pause and reduced-motion support are included. It conveys the destination's mood, not an exact spherical terrain map.

Enter a callsign to create or resume a **local** pilot profile; this is not server authentication. Existing profiles, credits, upgrades and custom finishes remain supported. Browser storage failures fall back to session memory.

Mission shows the selected destination and an eight-character hexadecimal world code. Load a code to revisit that landscape, choose New destination to generate another, or retry the exact same world from the flight report. Information stays left; world-code controls sit above launch actions on the right. Hangar provides four included finishes with equal square color swatches, a manually rotatable scout flight study, and five drive-efficiency upgrades. Unaffordable upgrades explain the credit deficit. Ineffective hull upgrades are not sold.

The original low-poly scout silhouette and proportions are retained, with refined materials, a framed clearcoat canopy, recessed intakes and tapered nozzle collars. The hangar shares the selected planet's atmosphere colors and supports drag/arrow-key inspection with Home/Reset view. Pause/reduced motion freezes automatic choreography, not manual inspection. Existing finishes, upgrades and flight physics are preserved.

The compact flight HUD places airspeed/altitude/clearance at lower left and plasma/radio at lower right; a small “Press ESC to pause” hint sits at upper left. Airspeed updates at 4 Hz in 5 km/h steps; clearance and reserve use gauges, with altitude sampled at 2 Hz in 5 m steps and exact clearance available when paused. The radio shows the current track and an on/off toggle. Each flight shuffles the track list once, crossfades over 4.2 seconds, then repeats that order. Shift boost suppresses engine/wing lights and plumes in favor of trails, with a short nitro start/loop/release cue. Terrain crashes add a low-poly burst and impact sound. Audio sources and licenses are listed in [music/ATTRIBUTION.md](music/ATTRIBUTION.md). Safety warnings stay immediate. Render-only hull vibration fades in above 85% of top speed without changing physics or aim. Off/Low/Standard effects and reduced motion control its intensity.

The visual foundation and rules for future screens live in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). One shared stylesheet and reusable primitives serve pilot access, mission, hangar, HUD, pause, manual and results.

The flight debrief includes distance, banked credits, peak speed, highest altitude, active simulation time and plasma pickups, with compact icons and a reduced-motion-aware reveal. Metrics come from the completed flight, not generated ratings; they are session-only and reset on the next launch.

## World generation

`src/engine/WorldProfile.ts` is the world identity source. A seed selects a coherent desert, ice, volcanic or mineral family, then varies terrain scale, region layout, haze, sunlight and celestial composition. A separate seeded sky stream selects dawn, daylight, golden hour, twilight or night, plus clear/high-cloud/hazy weather and distinct cloud formations. Mission shows the local sky conditions; new destinations reroll them, while same-code retries keep them. Regions come from domain-warped spatial noise, not concentric distance bands. Only the safe launch clearing is radial.

Terrain and aircraft retain flat-shaded geometry. Distant bodies use smooth silhouettes, procedural surface detail, directional lighting, atmospheric extinction, restrained limbs and translucent rings. Their bearings remain fixed as the camera translates. This is stylized distant scenery, not an orbital or volumetric simulation.

A world code reproduces geography and sky composition within the current generator/configuration. Terrain generator v1 is unchanged; sky revision 4 reduces haze without changing terrain or names. Version fields are metadata; old-version dispatch/migration is not implemented. Recharge offsets and effects still use unseeded randomness, so a code is not a full-flight replay. The selected code is not automatically restored after page reload. Example v1 codes: `00000000` desert, `00000001` mineral, `00000003` ice, `00000005` volcanic.

## Where to tune

Paths below are relative to `src/`. Some shaping formulas still live in their engine classes; configuration comments for legacy fields may describe inactive behavior.

| Source | Active responsibility |
| --- | --- |
| `engine/WorldProfile.ts` / `engine/TerrainManager.ts` | World families, parameters and colors / active landform shaping formulas |
| `engine/ModuleConfigs/skyConfig.ts` / `engine/SkyManager.ts` | Shared defaults / geometry segmentation and procedural shaders; WorldProfile overrides atmosphere and celestial parameters |
| `engine/ModuleConfigs/terrainConfig.ts` | Chunk resolution/budget, base height, FBM stacking, rocks, craters, surface material |
| `engine/ModuleConfigs/lightConfig.ts` | Shadow quality and fill/ambient intensity |
| `engine/masterConfig.ts` | Speed, flight handling, camera, plasma, altitude limits, upgrade costs and effects |
| `styles/system.css` | Semantic UI tokens, component and responsive styles |
| `components/Interface.tsx` | Shared buttons, metrics, dialogs, controls and destination artwork |

The older biome arrays, canyon rules, color hopping, secondary-sun settings and per-biome height parameters are retained for reference but no longer drive world profiles. Tune the active sources above. `fuel.enabled` independently disables collection/drain; it does not implement combat. `shipControls.legacyPitchBoost` restores the old coupled pitch/boost behavior. `camera.aimDistance` controls marker convergence. `terrain.seed` optionally fixes the initial destination for development; New destination still requests a fresh seed.

## Verification and limits

`npm test` covers fixed-step movement at 30/60/120/144 Hz, terrain triangle/collision agreement, deterministic revisits, all four world families, 100 profile seeds, spatial continuity, code validation, mirrored wing normals, storage fallback and sky resource teardown. Another 400 seeds verify every time of day across every family, distinct cloud formations and day/night illumination rules.

This pass also received isolated Chrome UI checks and screenshots at desktop and narrow widths, including all four world atmospheres. Cross-browser/device performance and full accessibility certification remain separate release checks. The build currently reports a large Three.js bundle warning.

See [GAMEMECHANICS.md](GAMEMECHANICS.md) for current algorithms, [FRONTIER.md](FRONTIER.md) for caveats, [TODO.md](TODO.md) for release checks and proposed combat work, and [CLAUDE.md](CLAUDE.md) for contributor guidance. Isolated browser checks are not part of `npm test`.

## Performance benchmark

Baseline live-flight and CPU terrain measurements captured on **2026-12-22** at commit **`d9a2ce3`** (`+ working tree`).

### Test environment & engine parameters

| Parameter | Value |
| --- | --- |
| Commit | `d9a2ce3` (`+ working tree`) |
| Machine | Apple M1 Pro · 16 GB RAM · macOS 27.3 |
| Browser / GPU | HeadlessChrome 159 · `ANGLE Metal Renderer: Apple M1 Pro` (60 Hz vsync) |
| Viewport / Backbuffer | `1280 × 800` @ DPR `2` → `1920 × 1200` (`camera.pixelRatioCap: 1.5`) |
| World seed | `00000005` (`Aster 81` · Mineral · Golden hour / High cloud) |
| Terrain streaming | `renderDist: 4` (`9 × 9` = `81` chunks, `200 × 200` units, `16 × 16` segs = `41,472` surface tris, `chunksPerFrame: 2`) |
| Rendering pipeline | Three.js `ACESFilmicToneMapping`, `PCFSoftShadowMap` (`2048 × 2048`), PMREM Sky IBL, half-res `UnrealBloomPass` (`threshold: 0.8`), `1/120 s` fixed-step `SimulationClock` |
| Audio | Procedural Web Audio (`BoostSound`, `RechargeSound`) + lazy-loaded Flight Radio (`space` set, `96 kbps` CBR MP3) |

### In-flight frame timing (live WebGL)

| Phase | Frames | Avg FPS | 1% Low FPS | Min / Max FPS | Frame Time p50 / p95 / p99 |
| --- | ---: | ---: | ---: | --- | --- |
| Steady cruise (5 s, `292 → 434 km/h`) | 300 | **60.0** | **59.5** | `59.5 / 60.6` | `16.7 / 16.8 / 16.8 ms` |
| Active NOS boost (3 s, `496 km/h`, plumes + bloom + SFX) | 180 | **60.0** | **59.5** | `59.5 / 60.6` | `16.7 / 16.8 / 16.8 ms` |

- **In-flight JS heap**: `46.9 MB` used / `70.2 MB` total (`performance.memory`).
- **Note**: Cold shader compilation on the very first launch frame can briefly spike before settling to steady-state 60 Hz vsync.

### CPU terrain & build footprint

| Metric | Measured |
| --- | --- |
| Startup 9-chunk (`3 × 3`) terrain build | `19.44 ms` |
| Full 81-chunk (`9 × 9`) terrain build | `103.09 ms` (`1.27 ms / chunk`) |
| Exact triangle height queries (`TerrainManager.getHeight`) | `183,251 queries/s` (`5.46 µs / query`) |
| Production JS bundle (`dist/assets/index-*.js`) | `834.0 kB` (`233.9 kB` gzip) |
| Production CSS (`dist/assets/index-*.css`) | `46.6 kB` (`10.5 kB` gzip) |
| Active Flight Radio (`music/radio/space/*.mp3`, lazy-loaded) | `5.7 MB` total (`~1.8–2.0 MB` per track; `0 B` when muted) |

## License

MIT
