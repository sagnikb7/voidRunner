# Contributor Guide

Index for coding agents and contributors. Read these canonical docs first:
- [AGENTS.md](AGENTS.md) — AI Game Studio guardrails & summonable specialist skills (`.agents/skills/`)
- [GAME_RULES.md](GAME_RULES.md) — locked engineering, economy, lighting, audio, geometry, HUD & TDD rules
- [GAMEMECHANICS.md](GAMEMECHANICS.md) — active systems, formulas, controls & lifecycle
- [ALGORITHMS.md](ALGORITHMS.md) — exact procedural algorithms & site-scoring heuristics
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) — UI tokens, components, HUD/Report layout & responsive rules
- [TODO.md](TODO.md) — roadmap & release checks · [docs/terrain-explorer.html](docs/terrain-explorer.html) — interactive world-building guide

## Stack & Commands
React 18 / TypeScript / Three.js / Vite (`pnpm-lock.yaml` v9 — prefer `pnpm install --frozen-lockfile`; do not add another lockfile). Use a modern Node release supporting `toReversed`.

| Command | Action |
| --- | --- |
| `npm run dev` | Vite dev server strictly at `http://127.0.0.1:7070/` |
| `npm test` | Node CPU regression tests (`scripts/test.mjs` → `tests/engine.test.ts`) |
| `npm run build` | `tsc && vite build` → `dist/` |
| `npm run verify` | Full gate: `npm test && npm run build && git diff --check` |
| `npm run preview` | Preview built bundle on `http://127.0.0.1:7070/` |

No automated browser suite is committed in `npm test`; visually verify rendering/UI changes live at `http://127.0.0.1:7070/`.

## Source Architecture (`src/`)

| Path | Responsibility |
| --- | --- |
| `engine/GameEngine.ts` | Scene, camera, post-processing, `3.6 s` cloud-break drop, collision, fuel, scoring, buffet, callbacks & teardown |
| `engine/Simulation.ts` | Bounded 120 Hz `SimulationClock` and seeded PRNG (`randomStream`) |
| `engine/WorldProfile.ts` | Pure seed → 6-family profile, world codes, independent sky/style streams, `getWorldGlobeRadius()` (`0x4b91e7`) |
| `engine/TerrainManager.ts` | Domain-warped regions, departure corridor, triangle-matched heights, `9×9` streaming, rocks, craters, `deformImpact()`, `getSurfaceAt()` |
| `engine/SurfaceMaterials.ts` | 7 active solid/granular + 3 future liquid/viscous material presets |
| `engine/GroundEffectParticles.ts` | Low-altitude (`< 22` units) twin V-wake pooled `InstancedMesh` downwash spray |
| `engine/SkyManager.ts` | Procedural dome, sun/clouds, 1,400 stars, banded planet, optional rings, moon & aerial extinction |
| `engine/LightingManager.ts` | Per-mood `MOOD_RIGS` 3-point rig, nocturnal planetlight key, `2048²` shadows & PMREM sky IBL |
| `engine/ShipController.ts` | Input (`invertWSPitch`), momentum flight, `NosCapacitor`, boost, airbrake, bank-yaw, flap commands |
| `engine/NosCapacitor.ts` | `3.5 s` continuous burst / `10.0 s` proportional recharge / `35%` overheat lockout |
| `engine/ShipModel.ts` | Procedural Scout / 01 (`SHIP_SCALE = 2.25`), clean dorsal spine, 6 liveries, flaps & thruster emissives |
| `engine/ShipThrusters.ts` | Fresnel sheath + shock-diamond core plumes, nozzle halos & non-shadowing point lights |
| `engine/SpeedBuffet.ts` | Smoothstep envelope & frame-rate-independent hull buffet easing |
| `engine/PlasmaRecharger.ts` / `PlasmaPlacement.ts` | Ground-pad beam towers, swept pickup, expiry pulse & bounded 21-candidate scoring |
| `engine/CrashEffect.ts` | `1.45 s` shattered rock slabs, livery panels, shards, sparks, fireball, shockwave & smoke |
| `engine/BoostSound.ts` / `RechargeSound.ts` | Procedural Web Audio NOS synth & plasma pickup harmonic chime |
| `engine/MusicManager.ts` | Lazy-loaded dual-deck Flight Radio (`'space'` / `'synthwave'`), 4.2 s crossfade, 16 s preload |
| `engine/FlightRecord.ts` | Session-only debrief telemetry & time-series samples |
| `engine/SandboxEngine.ts` / `components/FlightSandbox.tsx` | Interactive orbital flight onboarding sandbox (`setInvertWSPitch` synced) |
| `engine/PersistenceService.ts` | Sealed v1 `flight_sim_users`, `flight_sim_invert_ws_pitch` key, 24×20 crests & memory fallback |
| `App.tsx` | Screen state (`onboarding / mission / hangar / sandbox / playing / result`), credit banking & modals |
| `components/Interface.tsx` | Shared `Brand`, `Button`, `Metric`, `Modal`, `Controls` (`invertWSPitch`), `WorldArt`, `PreviewBoundary` |
| `components/FlightHUD.tsx` | Split lower instruments, `10 Hz`/`5 Hz` sampling, radar, NOS bar, stacked alerts & radio |
| `components/FlightEffects.tsx` | Edge tint/streaks, `EffectsControl`, `InvertPitchControl` |
| `components/FlightReportCharts.tsx` | Full-bleed recessed airspeed & altitude telemetry traces |
| `components/ShipPreview.tsx` | Locked homepage hero ship & orbitable Hangar flight study |
| `components/WorldPreview.tsx` | Seed-scaled spinning globe (`data-globe-radius`) + unchanged `HeroPlanet` |
| `components/PilotCrest.tsx` | 24-icon × 20-palette deterministic pilot crest renderer |
| `styles/system.css` | Active square borderless design tokens, layouts & responsive rules |

## Active vs. Legacy Config
- **Active**: `masterConfig.ts` (flight, fuel, `nos`, camera, altitude, buffet, bloom, economy, upgrades, radio), `WorldProfile.ts` (6 families, sky/lighting overrides), `TerrainManager.sampleLandform()`, `ModuleConfigs/terrainConfig.ts` (chunks, `departure`, FBM, rocks, craters, optional `seed`), `ModuleConfigs/lightConfig.ts` (shadow budget & presets), `SkyManager.ts` (shaders & geometry).
- **Inactive legacy**: old `BIOMES` list in `constants.ts`, canyon/gorge/color-hop blocks in `terrainConfig.ts`, secondary-sun settings, delta-smoothing config, and unimported legacy CSS (`frontier.css`). Trace consumers before editing.

## Critical Engineering Rules
- **Render-only transforms**: Interpolate ship pose and apply buffet **only** inside the render pass; restore physical transforms in `finally`. Collision, fuel, and scoring always read simulation state.
- **Cleanup & guards**: Preserve full disposal through React StrictMode, retries, and failed init (listeners, RAF, music, AudioContexts, PMREM, geometries/materials, WebGL contexts). Pause/blur clears inputs and substep accumulator; credit banking uses a one-time guard.
- **World identity**: Modify via `WorldProfile.ts` (6 families: `desert`, `ice`, `volcanic`, `mineral`, `canyon`, `tundra`), never mutating shared `CONFIG`. `discoverWorld` contrasts destinations; codes/retries use `createWorld`. Version fields (`version: 1`, `skyRevision: 4`) are metadata, not a migration runner.
- **Terrain & physics**: Orientation uses incremental quaternions (`A/D` bank, `Q/E` rudder, `W/S` pitch with optional invert, `ArrowUp/Down` fixed pitch, `Shift` boost, `Space` brake). Keep `getHeight()` matching rendered triangles on all coordinates/seams.
- **Scope guardrails**: Keep hull damage/weapons/asteroids as independent future modules (never sell hull upgrades without damage or couple weapons to `fuel.enabled`). Use conventional commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`) with **no `Co-Authored-By` trailer**. Never commit `dist/`, caches, credentials, or temp files.
