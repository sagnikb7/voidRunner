# Changelog

Notable changes to Void Runner. Changes remain unreleased until an explicit release; `package.json` is currently version 0.2.0.

## [Unreleased]

### Added

- Flight radio with per-flight shuffled ordering, same-order repeats, 4.2-second crossfades, track title and on/off toggle. Supplied tracks are re-encoded at 128 kbps. Shift boost now shows trails without engine/wing lights or plumes and plays start/loop/release nitro audio; terrain crashes use a fuller low-poly burst and impact audio. Vite development server uses strict port 5187.

- Richer flight debrief with restrained metric icons, staggered reveal and six real session metrics: distance, banked credits, peak airspeed, highest altitude, simulation flight time and plasma pickups. Records exclude pause/crash animation time and reset per flight; no fabricated grades or new persistent history.

- Semitranslucent HUD glass (76–80% opaque backing, 10 px blur), with fully opaque instrument text and denser warning cues for readability.

- Bottom-center red warning cue with icon and a slow color pulse, stacked above HUD groups on narrow screens. Reduced motion and effects Off keep it static; critical-altitude wording is a stable “Descend now” instead of a rapidly changing countdown.

- Smooth render-only hull vibration above 85% of top speed, with bounded roll/pitch and frame-rate-independent intensity. Preserves simulation and aim; respects effects settings and reduced motion.

- Compact split HUD: left airspeed/altitude/clearance, right plasma/radio; speed sampled at 4 Hz in 5 km/h steps and altitude at 2 Hz in 5 m steps, other live metrics use gauges and safety warnings stay immediate. Pause details hold secondary flight context; a small upper-left ESC hint replaces the pause button. Mission/Hangar keep actions and equipment choices on the right, information on the left; revisit precedes launch. Equal square hull swatches, pilot icon and post-login heading focus clarify controls.

- Garuda Aerospace wordmark now uses Lucide's Bird symbol in place of Orbit, referencing the name's avian identity.

- Pilot-entry form now uses a compact glass card over the shared dotted/blue-black app backdrop; removed the hard split and flat black form background.

- Removed decorative rings from the planet-preview background; atmosphere gradient and entry-screen animation retained.

- Replaced the double-V emblem with Lucide's Orbit icon beside the Garuda Aerospace wordmark.

- Garuda Aerospace interface branding and page title; Lucide action/navigation icons, faint orbital rings and reduced-motion-aware entry animation. Hangar supports drag/keyboard orbit with reset, preserving the initial view and flight choreography.

- Warning edge tint, peripheral speed/ground-proximity streaks and a bounded boost camera impulse, with Off/Low/Standard session controls and reduced-motion support. Square borderless cards/buttons replace outlined rounded surfaces; keyboard focus remains visible.

- Scout detail pass preserves wings, fuselage and scale while adding recessed intakes, alloy rims/nozzle collars, small engine rails and a slightly raised blue clearcoat canopy. Paint, machinery and metal materials have distinct finishes; shared between flight and hangar.

- Polished flight HUD with coordinated glass instruments, stable numeric widths, restrained boost feedback, readable narrow-screen telemetry and explicit low-plasma status. Removed app-header bottom border.
- Hangar and planet previews now share the selected world's atmosphere-color backdrop; ship camera and lighting unchanged.

- Replaced secondary-button and active-tab underlines with subtle full outlines and soft filled states.

- Unified planet/aircraft card hierarchy: preview first, name and details below. Removed the ship title bar and redundant Scout preview caption; finish controls retain separate primary/trim chips.

- Restrained glass cards, native sans-serif typography and sentence-case controls. Unified planet artwork over soft atmosphere lighting; removed hangar diagonal background lines. Hull finishes now show separate primary and secondary color chips with quieter selection styling.

- Split destination preview: black-space orbital globe alongside a simple CSS gradient of the world's atmosphere colors, with responsive stacking and existing pause/reduced-motion support. Removed the experimental terrain preview.
- Page headings are compact 20 px sentence-case labels instead of oversized uppercase titles.

- Subtle screen/dialog entry and control feedback, plus a real terrain-startup indicator with a paint opportunity before WebGL setup. Reduced-motion settings disable interface animation.

- Simplified every screen: removed duplicate navigation, readiness/tip cards, repeated report balance and completion labels, decorative footers and excess destination/profile copy. Core controls, errors and flight safety instruments retained.

- Removed the callsign field's username-autofill hint; local pilot selection now uses a plain text field with form/input autocomplete disabled.

- Terrain impacts now use a dedicated 1.1-second debris/light/camera sequence before the report, with frozen scoring and reduced-motion support.

- Mission-console UI refinement: softly outlined graphite cards over a faint dotted/gradient canvas, neutral white accents, firmer typography, compact equipment readouts and underlined navigation. Shared design-system guidance updated; layouts and game mechanics preserved.

- Smaller, lower-contrast gameplay crosshair. Sky revision 4 reduces terrain and celestial haze across all weather, with the largest clarity improvement on clear worlds.

- Plasma pickup feedback moved from the central warning overlay to a quiet status line beside the fuel gauge; critical warnings remain separate.

- Fixed oversized blue speed-particle squares with soft circular, pixel-sized sprites and reduced density/opacity. Gameplay chase camera moved slightly closer; hangar camera unchanged.

- Wider gameplay chase camera (26 units back, 6.5 up), fixed-step render interpolation, translation-stable follow and corrected local/time-scaled speed particles. Default boost shake is disabled.
- Original plasma towers restored with refined pads/beams, swept one-shot pickups and speed/fuel/terrain-aware spawn scoring. Scout silhouette retained with small cockpit/intake/panel details.
- Sky revision 3 adds darker starry nights and polar-blue/amethyst/copper/jade palettes. New-destination discovery deliberately contrasts family and sky mood; terrain and code-based retries remain deterministic.

- Shared hangar/gameplay exhaust, nozzle halo and local thruster light spill, plus boost-driven wing trails. Hangar ambient/sun lighting follows the selected planet and matches gameplay exposure without changing its camera angle. Added subtle gameplay speed buffet and reduced-motion shake suppression.

- Hangar cruise/burst choreography with smooth booster pulses, variable exhaust length and particle speed, hull light sweeps, gentle wobble and depth drift; preserves pause/reduced motion and the original ship model.

- Original scout silhouette retained, with refined hull/engine materials, smoked glass and exhaust-nozzle lips. Hangar turntable replaced with a fixed-camera banking vignette, dark procedural atmosphere, particles and exhaust. Existing finishes and flight physics preserved.

- Animated destination globe with profile-derived surface colors, clouds, atmospheric rim and lighting, plus pause, reduced-motion and static fallback support. It is an illustrative preview rather than an exact terrain map.
- Viewport-height mission/hangar/report layouts for desktop (900 × 640 and larger), flexible preview canvases, compact controls and readable narrow-screen fallbacks.

- Sky revision 3: independent seeded dawn/daylight/golden-hour/twilight/night, clear/high-cloud/hazy weather, cloud patterns and sun direction. Daylight suppresses stars; twilight/night disable direct sunlight, with readable cool night fill. Terrain/name generation stays unchanged; old codes receive revised skies. Mission and HUD expose local time of day.

- Versioned seed-to-world profiles for desert, ice, volcanic and mineral destinations, coordinating terrain, atmosphere, light and celestial composition.
- Eight-character world-code loading, explicit new-destination selection and same-world retry.
- Bounded 120 Hz flight stepping, independent Shift boost, Space airbrake and a projected forward-flight marker.
- Procedural dusk dome, seeded horizon-faded stars, haze-softened planet/moon, optional translucent rings and a lit atmospheric limb.
- Shared Flight Division design tokens and UI primitives, documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- A reusable flight manual, pauseable fixed-camera aircraft flight study, reduced-motion preview behavior and a WebGL-preview fallback.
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
