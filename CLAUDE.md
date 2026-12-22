# Contributor guidance

> **AI Game Studio Protocol**: Follow [AGENTS.md](AGENTS.md) for non-negotiable guardrails, locked decisions, and summonable specialist roles in `.agents/skills/` (`game-director`, `game-artist`, `game-dev`, `game-sound-designer`, `game-economy-designer`, `game-tester`). These rules and skills are model- and tool-agnostic.

Flight rendering temporarily applies interpolated ship transforms only during the render pass and restores physics transforms in a finally block. Collision/recharge/scoring must continue reading simulation state. New-destination selection uses discoverWorld; explicit codes and retries use createWorld. Plasma uses original ground-pad towers with one-shot swept beam collection and terrain-aware site scoring; see ALGORITHMS.md.

Guidance for coding agents and contributors working in this repository. Current behavior is described in [GAMEMECHANICS.md](GAMEMECHANICS.md); engineering/game-feel invariants and regression rules in [GAME_RULES.md](GAME_RULES.md); visual rules in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md); planned work in [TODO.md](TODO.md).

## Project overview

VoidRunner is a React 18 / TypeScript / Three.js flight game built with Vite. It uses a procedural low-poly aircraft and streamed heightfield terrain. WorldProfile coordinates seeded desert, ice, volcanic and mineral destinations. Combat is a future direction, not an implemented feature.

## Commands

The checked-in dependency lock is `pnpm-lock.yaml` (format 9). Prefer `pnpm install --frozen-lockfile` for a locked install; do not introduce another lockfile unintentionally.

- `npm run dev` — Vite development server; use the port printed by Vite.
- `npm test` — Node-based engine regression tests through `scripts/test.mjs`.
- `npm run build` — TypeScript check and production bundle in `dist/`.
- `npm run verify` — Full AI-native harness check (`npm test && npm run build && git diff --check`).
- `npm run preview` — serve the production bundle locally.

The same scripts work with pnpm. The tests use modern Node APIs, including `toReversed`; use a modern Node release compatible with your package manager. No browser automation suite is included in `npm test`.

## Ownership and architecture

| Source under `src/` | Responsibility |
| --- | --- |
| `engine/GameEngine.ts` | Scene, camera, renderer, post-processing, collision, fuel, scoring, effects, callbacks and teardown |
| `engine/Simulation.ts` | Bounded 120 Hz fixed-step clock and seeded random stream |
| `engine/WorldProfile.ts` | Pure seed-to-profile generation, world codes, environmental families and independent time/weather variation |
| `engine/TerrainManager.ts` | Spatial regions, triangle-matched heights, chunk streaming, rocks and craters |
| `engine/SkyManager.ts` | Procedural dome, stars, hazy celestial bodies, rings and atmospheric limb |
| `engine/LightingManager.ts` | World-profile sunlight and preset-assisted fill/ambient rig |
| `engine/ShipController.ts` | Keyboard input, momentum flight, boost, brake, bank-induced yaw and control-surface updates |
| `engine/ShipModel.ts` | Procedural aircraft, finishes, flaps and thruster materials |
| `engine/ShipThrusters.ts` | Shared exhaust, local point lights and short boost-driven wing trails; disposed through ShipModel |
| `engine/PlasmaRecharger.ts` | Fuel markers, collection, spawning and marker cleanup |
| `engine/PersistenceService.ts` | Validated local pilot profiles, credits, equipment and session fallback |
| `engine/MusicManager.ts` | Two-track music, crossfade, autoplay recovery and teardown |
| `App.tsx` | Pilot access and `mission / hangar / playing / result` screen state, world selection and one-time credit banking |
| `components/Interface.tsx` | Shared UI primitives, native dialogs and preview error boundary |
| `components/ShipPreview.tsx` | Fixed-camera flight vignette; pause/reduced motion, visibility suspension and static fallback |
| `components/WorldPreview.tsx` | Illustrative seeded globe; 30 fps cap, motion/visibility suspension, static fallback and GPU cleanup |
| `styles/system.css` | Active design tokens, components, layouts and responsive rules |

## Configuration: active versus legacy

- `masterConfig.ts`: flight, fuel, camera, altitude limits, effects, costs; imports terrain, lighting and sky defaults.
- `WorldProfile.ts`: family palettes, landforms, atmospheric parameters and seeded celestial/sun variation. `TerrainManager.sampleLandform()` contains the active family shaping formulas.
- `ModuleConfigs/terrainConfig.ts`: chunk size/resolution/budget, FBM stacking, base offsets, material, rock placement/scale and crater settings. Its `seed` optionally fixes App's initial destination.
- `ModuleConfigs/skyConfig.ts`: shared defaults, many overridden by WorldProfile; sphere segmentation and procedural shader formulas live in SkyManager.
- `ModuleConfigs/lightConfig.ts`: sun shadow budget and preset intensities/ambient/fill position. WorldProfile overrides primary sun color/bearing/intensity, hemisphere/fill colors and ambient scaling. Twilight/night turn off direct sunlight; daylight hides stars.
- `constants.ts`: exports merged CONFIG and derived camera vectors. Its old BIOMES array is not used by current terrain generation.

Retained legacy biome lengths, canyon configuration, palette hopping, per-biome height parameters, secondary-sun settings and timing delta-smoothing values do not drive current generation/simulation. Trace consumers before tuning a setting; comments in older config blocks may describe superseded behavior. Old screen CSS files, including `frontier.css`, are not imported by `src/index.css`.

## Lifecycle and state rules

App creates GameEngine inside the playing effect, capturing the selected world and pilot equipment at launch. Cleanup cancels animation frames, stops music and disposes the engine. Preserve cleanup through React StrictMode setup/teardown and failed initialization paths.

Engine disposal removes input/resize listeners, tears down terrain/ship/sky/rechargers/effects/post-processing, releases renderer resources and removes its canvas. The preview owns a separate renderer and must also dispose replaced aircraft meshes and its WebGL context. Never skip teardown on retries.

Pause clears ship inputs and the fixed-step accumulator. Window blur pauses a flight. Native dialog cancellation resumes it. Credit banking has a completion guard: manual end and crash must not both award the same flight.

## Extension rules

- Preserve the low-poly terrain/aircraft style and use the shared UI system.
- Keep flight orientation as incremental quaternion rotations. A/D bank left/right; Q/E provide rudder. W/S control pitch; Shift supplies boost; Space brakes. W boosts only when `legacyPitchBoost` is explicitly enabled.
- Maintain bounded chunk streaming and GPU resource ownership.
- Keep `getHeight()` consistent with rendered triangles, including negative coordinates and chunk boundaries. Add regression tests when changing terrain.
- Change world identity through WorldProfile, not the legacy BIOMES list. Profiles must not mutate shared CONFIG/defaults.
- World codes identify seeds within the current generator/configuration. Terrain stays at v1; independent sky revision 4 reduces haze, not terrain/names. Version fields are metadata, not an implemented old-version migration system.
- Terrain/rocks and sky composition are seeded; plasma offsets and visual effects still use unseeded randomness. Do not claim deterministic full-flight replay.
- Hull health is not reduced by gameplay. Do not sell reinforcement or show a functioning hull HUD until damage exists.
- Fuel/collection can be disabled with `fuel.enabled`; altitude loss and terrain collision still apply. Do not couple future weapons to fuel.
- Add weapons/asteroids as independent systems with explicit collision, pooling and disposal, not as terrain decorations.

## Verification and Git

Run `npm test`, `npm run build` and `git diff --check`. Browser-check screen flows, shaders, pause/retry and resource cleanup when changing rendering or UI. CPU tests do not compile WebGL shaders or certify cross-browser performance.

Use conventional commit messages (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`). Do not add a Co-Authored-By trailer. Preserve unrelated user changes; never commit build output, local browser profiles, credentials or dependency caches.
