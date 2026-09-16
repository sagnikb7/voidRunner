# Changelog

Notable changes to Void Runner. Changes remain unreleased until an explicit release; `package.json` is currently version 0.2.0.

## [Unreleased]

### Added

- Versioned seed-to-world profiles for desert, ice, volcanic and mineral destinations, coordinating terrain, atmosphere, light and celestial composition.
- Eight-character world-code loading, explicit new-destination selection and same-world retry.
- Bounded 120 Hz flight stepping, independent Shift boost, Space airbrake and a projected forward-flight marker.
- Procedural dusk dome, seeded horizon-faded stars, haze-softened planet/moon, optional translucent rings and a lit atmospheric limb.
- Shared Flight Division design tokens and UI primitives, documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- A reusable flight manual, pointer/keyboard aircraft-preview rotation, reduced-motion preview behavior and a WebGL-preview fallback.
- CPU-side engine regression tests covering flight-rate consistency, terrain collision agreement, deterministic worlds, storage fallback and resource teardown.

### Changed

- Rebuilt local pilot access, mission selection, hangar/upgrades, flight HUD, pause and results with a consistent restrained interface.
- Replaced radial biome sequencing with domain-warped spatial regions. A safe launch clearing remains radial.
- Replaced random palette/sun-intensity transitions with stable world-profile colors and lighting.
- Reduced nose dip, camera shake and FOV expansion; banking now produces sustained turns.
- Matched terrain height queries to rendered triangles; bounded chunk construction and instanced rock rendering.
- Refined procedural aircraft wing roots, smoked canopy, control surfaces and hangar lighting.
- Made drive efficiency the only purchasable upgrade, with explicit cost/affordability/max states; four included finishes preserve support for saved custom colors.
- Added explicit manual flight ending with one-time credit banking. Local profiles remain browser-local, not remote authentication.

### Fixed

- Mirrored wing top-surface normals and terrain clearance checks at the ship center and wing tips.
- Terrain/crater queries changing with render load order or unloading.
- Repeated-flight and preview cleanup: listeners, animation frames, geometry/materials, post-processing and renderer contexts.
- Autoplay recovery listeners and music fade timers surviving teardown.
- Plasma difficulty carrying across games: each new manager resets collection progression.
- Corrupt/invalid saved fields and unavailable-storage handling; usable sessions fall back to memory.
- Misleading permanently full hull UI and reinforcement sales. Saved hull levels remain supported but damage is not implemented.

### Documentation

- Reviewed all seven project Markdown files against active code.
- Rewrote [GAMEMECHANICS.md](GAMEMECHANICS.md) and [CLAUDE.md](CLAUDE.md) for current ownership, world rules, controls, effects, lifecycle and configuration precedence.
- Updated [TODO.md](TODO.md) to distinguish completed foundation, release checks and an exploratory asteroid-combat direction; old fuel-regeneration/mine ideas are deferred.
- Aligned [README.md](README.md), [FRONTIER.md](FRONTIER.md) and the design system, including seed/replay limits, local-only persistence and inactive legacy settings.
- Replaced earlier unreleased documentation describing canyon sequencing, galactic-band/nebula layers, palette hopping and the sun-intensity random walk; those are no longer active systems.

### Verification and known limits

- `npm test`, `npm run build` and `git diff --check` pass for this implementation.
- Separate isolated Chrome checks exercised desktop/narrow screens, shaders for all four families, saved finishes, upgrades, pause/retry and exact credit banking. Browser automation is not yet included in the repository's test command.
- Build still reports a large rendering bundle. Cross-browser/device profiling and comprehensive accessibility checks remain release work.
- Weapons, destructible asteroids, hull damage, cloud accounts and touch/gamepad flight are not implemented.
