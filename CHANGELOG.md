# Changelog

Notable changes to VoidRunner (`package.json` version `0.2.0`). All entries remain `[Unreleased]` until an explicit tagged release.

## [Unreleased]

### Current State & Recent Additions
- **World-building guide (M1)**: Upgraded [docs/terrain-explorer.html](docs/terrain-explorer.html) in place with light/dark mode covering terrain, departure corridor, crash craters, rocks, surface materials/downwash, sky/clouds, stars, planets/rings/moon, lighting/IBL, and plasma towers.
- **Clean dorsal spine (M2)**: Removed protruding `ventGeo` and buried `trimGeo` behind the cockpit in `ShipModel.ts`.
- **Invert W/S pitch (M4)**: Added persisted toggle (`flight_sim_invert_ws_pitch`, default `false`) in `Settings` (Flight manual & Pause modals) inverting `W`/`S` only while leaving Arrow keys fixed; live-syncs to `GameEngine` and `SandboxEngine` with synced `Controls` legend.
- **Seed-based planet globes (M5)**: Added independent XOR stream (`0x4b91e7`) `getWorldGlobeRadius(seed)` in `[0.66, 1.06]` applied in `WorldPreview.tsx` (Mission & Flight Report); locked `HeroPlanet` unchanged.
- **Departure corridor & ground effects**: Added flat forward `+Z` departure corridor past the `3.6 s` cloud-break drop, `SurfaceMaterials` (7 active + 3 future presets), and single-pool low-altitude `GroundEffectParticles` spray.
- **Tactical NOS capacitor & crests**: Added `NosCapacitor` (`3.5 s` burst / `10.0 s` proportional recharge / `35%` overheat lockout), multi-alert HUD stacking, and expanded `PilotCrest` pool (`24` icons × `20` palettes).
- **Economy, speed & 6-family expansion**: Calibrated 1:1 physical speed (`forwardScale: 0.0135`), tactical NOS drain (`3.4×`), tower payout (`250 + round(350 × precision)`), 5-tier geometric upgrade curve (`64,500 cr` total), 6 world families (`desert`, `ice`, `volcanic`, `mineral`, `canyon`, `tundra`), 6 sky styles, and 6 light aerospace liveries (`Ceramic`, `Alabaster`, `Glacier`, `Titanium`, `Nimbus`, `Quartz`).
- **Audio, lighting & destructive crashes**: Added procedural Web Audio `BoostSound` (thrusters now stay **ON** with Fresnel sheath + shock-diamond core during boost) and `RechargeSound`; lazy-loaded dual-deck Flight Radio (`'space'` default 3×96 kbps MP3 in `music/radio/space/`, `'synthwave'` retained in `music/radio/`, 4.2 s crossfade, 16 s preload, 3.2 s fade-in after silent drop); `MOOD_RIGS` 3-point lighting with nocturnal planetlight key & PMREM sky IBL; `deformImpact` terrain crash craters + `1.45 s` `CrashEffect`.
- **Branding, hero, report & dev server**: Simplified branding to `VOIDRUNNER` with mirrored Scout / 01 emblem; locked non-draggable homepage hero + `HeroPlanet`; black-box icon-free Flight Report with full-bleed airspeed/altitude traces; heading-up circular compass radar; interactive orbital `SandboxEngine`; `10 Hz`/`5 Hz` HUD sampling; active `speedBuffet`/`hullBuffet`; strict Vite port **`7070`**.
- **Docs & TDD harness (M3)**: Added `AGENTS.md`, `GAME_RULES.md`, `.agents/skills/*/SKILL.md`, and TDD invariant suite (#1–#13 in `tests/engine.test.ts`); refactored all 17 `.md` files for token efficiency and code accuracy.

### Earlier Foundation History (Archived)
- **Flight Radio & initial boost pass** *(later refined above)*: Introduced shuffled dual-deck Flight Radio (128 kbps MP3s, 4.2 s crossfade), early port `5187` *(later moved to `7070`)*, and early boost-plume suppression test *(later reversed so thrusters stay ON with Fresnel/shock-diamond surge)*.
- **UI & branding iterations**: Explored Orbit → Bird → current Scout / 01 `VOIDRUNNER` emblem; transitioned from outlined rounded cards to square borderless frosted glass ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)); added split HUD, Mission/Hangar desktop `100dvh` layout, pilot callsign form (`autocomplete="off"`), orbitable Hangar study, rotating `WorldPreview`, and `Off / Low / Standard` flight effects with reduced-motion support.
- **Simulation & rendering rebuild**: Fixed `120 Hz` substeps with render-only interpolation; separated `Shift` boost and `Space` airbrake; sustained bank turns; domain-warped spatial regions; triangle-matched `getHeight()`; bounded `9×9` chunk streaming & instanced rocks; procedural dusk/day/night sky dome, stars, banded planet, rings, and moon; restored ground-pad plasma towers with swept one-shot pickups and terrain-aware placement.
- **Fixes**: Mirrored wing normals & wingtip clearance checks; load-order-independent crater queries; full StrictMode/retry GPU, listener, timer, and WebGL-context cleanup; plasma difficulty reset per manager; corrupt-save recovery copy & in-memory fallback; removed ineffective hull reinforcement upgrades from sale; one-time credit banking guard.
- **Documentation**: Realigned [GAMEMECHANICS.md](GAMEMECHANICS.md), [CLAUDE.md](CLAUDE.md), [ALGORITHMS.md](ALGORITHMS.md), [FRONTIER.md](FRONTIER.md), [TODO.md](TODO.md), [README.md](README.md), and [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) with active code, dropping obsolete canyon/galactic-band/palette-hop notes.

### Known Limits
- `npm test` covers CPU-side invariants only (no committed browser automation suite); Vite reports a large Three.js bundle.
- Weapons, destructible asteroids, hull damage, cloud accounts, and touch/gamepad flight are not implemented.
