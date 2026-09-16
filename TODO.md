# Roadmap and release checks

Current implemented behavior: [GAMEMECHANICS.md](GAMEMECHANICS.md). Engine limitations: [FRONTIER.md](FRONTIER.md). UI extension rules: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Next gameplay experiment: asteroid shooting

The direction is exploratory: gunning action against asteroids may replace or supplement the plasma-survival loop. Enemies are not required. These are proposals, not implemented features or a fixed commitment.

- [ ] Add an independent weapon module: fire rate, projectile speed/lifetime, muzzle offsets, heat and damage.
- [ ] Fire toward the existing boresight convergence point; give hits restrained visual/audio feedback.
- [ ] Add a bounded/pool-managed asteroid field, swept projectile collision and low-poly fragments.
- [ ] Playtest shooting before deciding whether fuel stays, becomes optional, or is replaced by heat/another resource.
- [ ] Define hull damage/collision deliberately if needed. Restore health UI and reinforcement purchases only when damage actually exists.

Eco-mode fuel regeneration and cosmic mines are deferred ideas, not current high-priority requirements.

## Release readiness

- [ ] Profile chunk generation and rendering on representative devices; evaluate workers if main-thread streaming stalls persist.
- [ ] Split the large rendering bundle where useful; measure first-load cost rather than only suppressing the warning.
- [ ] Validate WebGL rendering and native-dialog interactions across Chrome, Safari and Firefox.
- [ ] Add repeatable browser smoke tests to the repository; current `npm test` covers engine logic, not UI/shader compilation.
- [ ] Extend keyboard, focus, contrast and screen-reader testing. Add a full reduced-camera-motion flight setting.
- [ ] Run long-session resource tests across repeated launches, crashes, previews and profile switches.
- [ ] Calibrate displayed airspeed against world movement if physical units become important.
- [ ] Audit remaining render-frame-dependent effects and altitude/collection timing; fixed-step flight is not deterministic full-game replay.
- [ ] Make world-code compatibility an explicit migration/version policy before changing released generation rules.
- [ ] Consider saving favorite world codes; currently users must retain codes themselves.
- [ ] Add first-flight contextual onboarding. The reusable flight manual exists, but it is not automatically shown on first login.
- [ ] Consider remappable keys and gamepad/touch flight controls if those platforms enter scope.

## Conditional maintenance

- [ ] Playtest sampled tower approach scoring across extreme terrain and speed; replace least-penalty fallback with a full reachability solution if needed.
- [x] Normalize the fuel percentage passed to recharge spawning; restore one-shot tower collection with swept checks and terrain-aware site selection.
- [ ] When fuel is disabled, revise high-altitude warning copy so it does not describe inactive plasma drain.
- [ ] Remove or clearly deprecate unused legacy biome/canyon/palette/timing settings and old CSS after checking downstream references.
- [ ] Add swept/full-hull collision if narrow obstacles demand it. Current terrain collision samples center and wing tips; rocks are decorative.
- [ ] Validate storage-denied/corrupt-save behavior in browsers and decide whether users need export/import of local profiles.

## Completed foundation

- [x] Fit mission/hangar/report to desktop viewport space and add an animated, atmosphere-aware destination globe with pause/reduced-motion support.

- [x] Separate Shift boost and Space airbrake from W/S pitch; stable 120 Hz flight stepping and sustained bank turns.
- [x] Reduce nose dip and camera shake; retain further device/playtest tuning as a release check.
- [x] Correct wing normals/roots and animate control surfaces.
- [x] Add projected flight marker; it is not yet a weapon.
- [x] Add seeded world families, spatial regions, triangle-matched terrain queries and bounded streaming.
- [x] Add haze-softened distant planets/rings/moon with coordinated sky and sunlight.
- [x] Vary seeded time of day, weather, cloud formations and sun direction independently of terrain; preserve same-code retry conditions.
- [x] Rewrite pilot access, mission, hangar, HUD, pause, manual and report using shared design tokens/components.
- [x] Add same-world retry, validated world-code loading and explicit new-destination selection.
- [x] Add accessible equal-square finish swatches and scout flight study with manual orbit/reset and pause/reduced motion.
- [x] Explain upgrade cost/affordability/max state; remove ineffective hull upgrades from sale.
- [x] Preserve local saves, validate persisted data and guard one-time credit banking.
- [x] Add engine regression tests and perform isolated Chrome UI/shader smoke checks.

The earlier generic HUD-alignment, wing-gap, flap-animation and reopenable-help tasks are superseded by the implemented overhaul. No switch to `Spaceship.glb` is planned; the procedural model remains active.
