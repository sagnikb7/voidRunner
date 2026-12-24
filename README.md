# VoidRunner

Low-altitude procedural 3D flight simulation built with React 18, TypeScript, Three.js, and Vite. Pilot the **Scout / 01** across seeded **desert, ice, volcanic, mineral, canyon, and tundra** worlds with contrasting times of day, dynamic weather, skybox gas giants, plasma towers, and destructive terrain crashes.

## Quick Start

```sh
pnpm install --frozen-lockfile   # pnpm-lock.yaml v9 (preferred)
npm run dev                      # http://127.0.0.1:7070/ (strictPort: true)
npm test                         # CPU engine & TDD invariant suite
npm run build                    # tsc && vite build -> dist/
npm run verify                   # npm test && npm run build && git diff --check
```

Deploy `dist/` to any static host. Menus are responsive; flying requires a keyboard and WebGL. Dev and preview servers bind strictly to **`http://127.0.0.1:7070/`** (`vite.config.ts`).

## Controls

| Key | Action |
| --- | --- |
| `W` / `S` | Pitch up / down (invertible under **Settings → Invert W/S pitch** in manual / pause) |
| `ArrowUp` / `ArrowDown` | Pitch up / down (always fixed; never inverted) |
| `A` / `D`, `Left` / `Right` | Bank and turn |
| `Q` / `E` | Rudder left / right |
| `Shift` | NOS boost (thrusters stay ON and surge; gated by `NosCapacitor` & plasma) |
| `Space` | Airbrake |
| `Escape` / `F` | Pause / resume (exits fullscreen first) · Toggle fullscreen |

Stay below `150 m` altitude (`3×` drain); above `200 m` (`10×` drain), descend within `3 s`. Terrain contact carves a crater and ends the flight (`1.45 s` settle window). Distance (`0.20 cr/m`) and precision plasma tower passes (`250–600 cr`) bank once on flight completion. Weapons and destructible asteroids are future work; the reticle marks forward aim only.

## Key Features
- **6 seeded world families & skies**: `desert`, `ice`, `volcanic`, `mineral`, `canyon`, `tundra` with 8-char hex codes, domain-warped regions, safe `+Z` departure corridor, 5 times of day, 3 weather modes, 6 sky styles, 1,400 stars, banded planets, optional dust rings, moons, and seed-scaled UI globes (`WorldPreview`, `0.66–1.06`).
- **Surface materials & downwash**: 7 active solid/granular presets (+ 3 future liquid/viscous presets) driving single-pool low-altitude (`< 22` units) twin V-wake `GroundEffectParticles` spray.
- **Scout / 01 & lighting**: Clean dorsal spine, framed clearcoat canopy, 6 light aerospace liveries (**Ceramic**, **Alabaster**, **Glacier**, **Titanium**, **Nimbus**, **Quartz**), Fresnel/shock-diamond boost plumes (**ON during boost**), `MOOD_RIGS` 3-point lighting, nocturnal planetlight key, `2048²` soft shadows, and PMREM sky IBL.
- **Audio & Flight Radio**: Zero-latency procedural Web Audio `BoostSound` (NOS afterburner synth) and `RechargeSound` (harmonic plasma chime), plus lazy-loaded dual-deck Flight Radio (`'space'` default 3×96 kbps MP3 in `music/radio/space/`, `'synthwave'` 4 legacy tracks in `music/radio/`). Licenses: [music/ATTRIBUTION.md](music/ATTRIBUTION.md).
- **HUD, Hangar & Report**: Split glass HUD (`10 Hz` airspeed / `5 Hz` altitude sampling, live safety cues, compass radar, NOS bar, stacked alerts), orbitable Hangar (5-tier geometric Drive Efficiency curve, `64,500 cr` total), interactive orbital `Sandbox`, 24×20 pilot crests, and icon-free black-box Flight Report.
- **Local-only persistence**: Sealed v1 `flight_sim_users` + separate `flight_sim_invert_ws_pitch` key with in-memory fallback (not server auth). Example v1 codes: `00000000`, `00000001`, `00000003`, `00000005`, `00000008`.

## Documentation Map
| Doc | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | AI Game Studio guardrails & summonable specialist skills |
| [GAME_RULES.md](GAME_RULES.md) | Locked engineering, economy, lighting, audio, geometry, HUD & TDD invariants |
| [GAMEMECHANICS.md](GAMEMECHANICS.md) | Active systems, formulas, controls & lifecycle |
| [ALGORITHMS.md](ALGORITHMS.md) | Procedural generation, terrain, buffet & plasma site-scoring algorithms |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | UI tokens, components, HUD/Report layout & responsive rules |
| [CLAUDE.md](CLAUDE.md) | Contributor index & `src/` file ownership table |
| [FRONTIER.md](FRONTIER.md) / [TODO.md](TODO.md) | Historical pass notes, caveats & roadmap |
| [docs/terrain-explorer.html](docs/terrain-explorer.html) | Illustrated worldbuilding field guide. Open the file locally or visit `/docs/terrain-explorer.html` on the dev server or Netlify deployment. |
| [CHANGELOG.md](CHANGELOG.md) | Release and milestone history |

## Where to Tune (`src/`)
- `engine/masterConfig.ts` — speed (`forwardScale: 0.0135`), fuel/NOS (`3.4×`, `3.5 s`/`10 s`), camera, altitude, buffet, bloom, economy, upgrades, radio playlist.
- `engine/WorldProfile.ts` / `engine/TerrainManager.ts` — 6 families, sky/lighting streams, globe radius (`0x4b91e7`), landform shaping, departure corridor, `deformImpact`.
- `engine/ModuleConfigs/terrainConfig.ts` / `lightConfig.ts` / `skyConfig.ts` — chunks, rocks, craters, shadows, sky defaults.
- `styles/system.css` / `components/Interface.tsx` — design tokens, square borderless primitives, shared modals.

*Verification note*: `npm test` covers CPU-side invariants (fixed-step parity, terrain triangle agreement, 6-family/mood profiles, economy, audio lifecycles, invert W/S pitch, globe radius, disposal). Live WebGL/shader/UI checks are run in browser at `http://127.0.0.1:7070/`.

## Performance Benchmark

Baseline captured **2026-12-22** at commit **`d9a2ce3`** (`+ working tree`).

### Environment & Engine Parameters

| Parameter | Value |
| --- | --- |
| Machine | Apple M1 Pro · 16 GB RAM · macOS 27.3 |
| Browser / GPU | HeadlessChrome 159 · `ANGLE Metal Renderer: Apple M1 Pro` (60 Hz vsync) |
| Viewport / Backbuffer | `1280 × 800` @ DPR `2` → `1920 × 1200` (`camera.pixelRatioCap: 1.5`) |
| World seed | `00000005` (`Aster 81` · Mineral · Golden hour / High cloud) |
| Terrain streaming | `renderDist: 4` (`9 × 9` = `81` chunks, `200 × 200` units, `16 × 16` segs = `41,472` surface tris, `chunksPerFrame: 2`) |
| Rendering pipeline | Three.js `ACESFilmicToneMapping`, `PCFSoftShadowMap` (`2048 × 2048`), PMREM Sky IBL, half-res `UnrealBloomPass` (`threshold: 0.8`), `1/120 s` fixed-step `SimulationClock` |
| Audio | Procedural Web Audio (`BoostSound`, `RechargeSound`) + lazy-loaded Flight Radio (`space` set, `96 kbps` CBR MP3) |

### In-Flight Frame Timing (live WebGL)

| Phase | Frames | Avg FPS | 1% Low FPS | Min / Max FPS | Frame Time p50 / p95 / p99 |
| --- | ---: | ---: | ---: | --- | --- |
| Steady cruise (5 s, `292 → 434 km/h`) | 300 | **60.0** | **59.5** | `59.5 / 60.6` | `16.7 / 16.8 / 16.8 ms` |
| Active NOS boost (3 s, `496 km/h`, plumes + bloom + SFX) | 180 | **60.0** | **59.5** | `59.5 / 60.6` | `16.7 / 16.8 / 16.8 ms` |

- **In-flight JS heap**: `46.9 MB` used / `70.2 MB` total (`performance.memory`). Cold first-launch shader compilation can briefly spike before settling to 60 Hz vsync.

### CPU Terrain & Build Footprint

| Metric | Measured |
| --- | ---: |
| Startup 9-chunk (`3 × 3`) terrain build | `19.44 ms` |
| Full 81-chunk (`9 × 9`) terrain build | `103.09 ms` (`1.27 ms / chunk`) |
| Exact triangle height queries (`TerrainManager.getHeight`) | `183,251 queries/s` (`5.46 µs / query`) |
| Production JS bundle (`dist/assets/index-*.js`) | `834.0 kB` (`233.9 kB` gzip) |
| Production CSS (`dist/assets/index-*.css`) | `46.6 kB` (`10.5 kB` gzip) |
| Active Flight Radio (`music/radio/space/*.mp3`, lazy-loaded) | `5.7 MB` total (`~1.8–2.0 MB` per track; `0 B` when muted) |

## License

MIT
