# Roadmap & Release Checks

Current behavior: [GAMEMECHANICS.md](GAMEMECHANICS.md) · Locked rules: [GAME_RULES.md](GAME_RULES.md) · Caveats: [FRONTIER.md](FRONTIER.md) · UI rules: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Exploratory Next Slice: Asteroid Shooting
Not yet implemented or committed; enemies are not required.
- [ ] Independent weapon module: fire rate, projectile speed/lifetime, muzzle offsets, heat, damage.
- [ ] Fire toward the existing boresight convergence point with restrained hit visual/audio feedback.
- [ ] Pooled asteroid field, swept projectile collision, and low-poly fragments.
- [ ] Playtest shooting before deciding whether fuel remains, becomes optional, or yields to heat.
- [ ] Define hull damage deliberately if needed; restore health UI/reinforcement sales only when damage exists.

*Deferred*: eco-mode fuel regeneration, cosmic mines.

## Release Readiness
- [ ] Profile chunk streaming & rendering on representative devices; evaluate workers if stalls persist.
- [ ] Code-split the large Three.js bundle; measure first-load cost.
- [ ] Cross-browser WebGL & native dialog checks (Chrome, Safari, Firefox).
- [ ] Commit repeatable automated browser smoke tests (`npm test` is CPU-only).
- [ ] Extend keyboard, focus, contrast, and screen-reader audits; add full reduced-camera-motion flight option.
- [ ] Long-session resource-leak stress tests (repeated launches, crashes, previews, profile switches).
- [ ] Audit remaining frame-dependent FX and altitude/collection timing (fixed-step flight is not full-game replay).
- [ ] Define explicit world-code migration/version policy before changing released generator rules.
- [ ] Optional favorite world codes; currently users keep codes manually.
- [ ] Consider remappable keys and gamepad/touch flight controls if target platforms expand.

## Conditional Maintenance
- [ ] Stress-test tower approach scoring on extreme terrain; replace fallback with full reachability solve if needed.
- [ ] Revise high-altitude warning copy when `fuel.enabled === false` so it stops citing inactive plasma drain.
- [ ] Remove/deprecate unused legacy biome/canyon/palette/timing settings and unimported legacy CSS after checking references.
- [ ] Add swept/full-hull collision if narrow obstacles enter scope (current collision samples center + `±7.8` wingtips; rocks are decorative).
- [ ] Validate storage-denied / corrupt-save flows in browsers; consider profile export/import.

## Completed Foundation
- [x] **World-building guide**: Upgraded `docs/terrain-explorer.html` in place with light/dark mode covering terrain, corridor, craters, rocks, surface materials/downwash, sky/clouds, stars, planets/rings/moon, lighting/IBL, and plasma towers.
- [x] **Clean dorsal spine (M2)**: Removed protruding `ventGeo` and buried `trimGeo` behind the cockpit in `ShipModel.ts`.
- [x] **Invert W/S pitch (M4)**: Persisted toggle (`flight_sim_invert_ws_pitch`), Arrows stay fixed, live sync to `GameEngine` & `SandboxEngine`.
- [x] **Seed-based planet globes (M5)**: Independent `0x4b91e7` stream scaling `WorldPreview` `[0.66, 1.06]` (`HeroPlanet` unchanged).
- [x] **Departure corridor & ground effects**: Flat `+Z` runway past `3.6 s` cloud-break drop, `SurfaceMaterials` registry & single-pool `GroundEffectParticles` spray.
- [x] **Tactical NOS capacitor & crests**: `3.5 s` burst / `10.0 s` proportional recharge / `35%` overheat lockout; 24-icon × 20-palette `PilotCrest`.
- [x] **1:1 calibrated economy & speed**: `forwardScale: 0.0135`, `boostDrainMultiplier: 3.4`, `250 + round(350 × precision)` tower payouts, 5-tier geometric Hangar upgrade curve.
- [x] **Orbital flight sandbox**: Interactive onboarding flight sandbox (`SandboxEngine` / `FlightSandbox`).
- [x] **Destructive crashes & procedural audio**: `deformImpact` craters, `CrashEffect`, `BoostSound`, `RechargeSound`, lazy-loaded dual-deck Flight Radio (`space` / `synthwave`).
- [x] **6-family worlds & lighting**: `desert`, `ice`, `volcanic`, `mineral`, `canyon`, `tundra`; 5 times of day, 3 weather modes, 6 sky styles, `MOOD_RIGS` 3-point lighting, nocturnal planetlight & PMREM sky IBL.
- [x] **UI & flight foundation**: Square borderless design system, `VOIDRUNNER` branding, locked homepage hero + `HeroPlanet`, orbitable Hangar, 6 light aerospace liveries, black-box Flight Report, 120 Hz fixed-step flight, swept plasma towers, `10 Hz`/`5 Hz` HUD + compass radar, sealed v1 local saves, and TDD invariant suite.

No switch to `Spaceship.glb` is planned; the procedural Scout / 01 remains active.
