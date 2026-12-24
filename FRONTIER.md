# Frontier Pass (Historical Summary & Remaining Caveats)

Historical milestone summary from the Frontier overhaul. Current active behavior: [GAMEMECHANICS.md](GAMEMECHANICS.md) · Locked rules: [GAME_RULES.md](GAME_RULES.md) · Roadmap: [TODO.md](TODO.md) · UI rules: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Completed in Frontier & Subsequent Passes
- Fixed `120 Hz` flight substeps with render-only pose interpolation; separate `Shift` boost (`NosCapacitor`) and `Space` airbrake; sustained bank turns; reduced nose dip; projected `180`-unit boresight marker.
- **6-family** seeded worlds (`desert`, `ice`, `volcanic`, `mineral`, `canyon`, `tundra`) with domain-warped spatial regions, safe `+Z` departure corridor, **5** times of day, **3** weather modes, **6** sky styles (`skyRevision: 4`), contrast-aware `discoverWorld()`, and seed-scaled `WorldPreview` globes (`getWorldGlobeRadius`).
- Triangle-matched `getHeight()`, `deformImpact()` crash craters, `SurfaceMaterials` + `GroundEffectParticles`, instanced family-shaped rocks, `9×9` chunk streaming (`renderDist: 4`), `MOOD_RIGS` 3-point lighting + nocturnal planetlight + PMREM sky IBL.
- Procedural Scout / 01 with clean dorsal spine, 6 light aerospace liveries, Fresnel/shock-diamond thrusters (active during boost), procedural `BoostSound` + `RechargeSound`, lazy Flight Radio (`space` / `synthwave`).
- True 1:1 physical speed calibration (`forwardScale: 0.0135`), calibrated credit/upgrade economy, tuned `speedBuffet` / `hullBuffet` (suppressed under reduced motion), invert W/S pitch (`flight_sim_invert_ws_pitch`), `VOIDRUNNER` square borderless UI, black-box Flight Report, orbital `SandboxEngine`, and `docs/terrain-explorer.html` guide.

## Remaining Technical Caveats
- **Collision**: Center + `±7.8` wingtip sampling each substep (not full swept hull). Decorative rocks do not collide.
- **Tower placement**: Bounded heuristic search (`PlasmaPlacement.ts`) with sampled approach clearance; falls back to lowest-penalty finite site (not guaranteed reachable). See [ALGORITHMS.md](ALGORITHMS.md#plasma-tower-placement).
- **Terrain shape & threading**: Heightfield only (no overhangs/caves); chunk creation runs on main thread (startup builds 9 chunks; `chunksPerFrame: 2`).
- **Determinism**: Terrain, rocks, sky, and globe radius are seeded; plasma spawn offsets, particles, and shake use unseeded randomness (not full-flight replay). World codes do not auto-restore on reload or migrate older generator versions.
- **Controls & platform**: Keyboard-only flight (no touch/gamepad yet). Storage is browser-local with in-memory fallback and corrupt-JSON recovery copy.
- **Inactive flags**: With `fuel.enabled = false`, high-altitude warning copy still references plasma drain; terrain collision and altitude timer stay active. Legacy `BIOMES`/canyon/color-hop config blocks are retained as inactive reference only.

## Next Combat Slice (Proposal)
Add an independent weapon module (fire rate, projectile speed/lifetime, muzzle offsets, heat, damage) firing toward the existing boresight marker against a pooled asteroid field with swept collision and low-poly fragments. Keep weapon input separate from flight and uncoupled from `fuel.enabled`; decide whether hull damage/heat replaces survival fuel after playtesting.
