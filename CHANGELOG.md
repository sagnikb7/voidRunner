# Changelog

All notable changes to VOIDRUNNER are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- **Engine teardown / memory leak.** Each game session now fully disposes itself.
  Added `dispose()` to `GameEngine`, `ShipController`, and `TerrainManager`, called
  from `App.tsx` cleanup. Removes the `resize` and ship keydown/keyup listeners,
  disposes all geometries/materials/textures, and releases the WebGL context
  (`forceContextLoss`). Previously every session leaked a WebGL context and the
  browser killed the canvas after ~16 sessions.
- **Plasma difficulty carried across games.** `globalCollectCount` is now reset in
  the `PlasmaRechargerManager` constructor, so a new game starts at baseline
  difficulty (rechargers spawn directly ahead again).

### Changed
- **Hid the unused hull/health HUD.** `GameEngine.health` is never reduced, so the
  permanently-full "HULL INTEGRITY" bar and its unreachable "HULL AT x%" alert were
  removed from the HUD. The engine still emits `health`/`maxHealth`; re-enable the UI
  alongside the planned hull-damage feature (see `TODO.md`).

### Docs
- Revamped all markdown to match the current code: `README.md`, `CLAUDE.md`,
  `GAMEMECHANICS.md`, `TODO.md`.
- Documented the refactored config layout (`masterConfig.ts` +
  `ModuleConfigs/{terrainConfig,lightConfig}.ts`) and `LightingManager.ts`.
- Added docs for systems that had none: CANYON terrain, terrain colour palettes,
  night sky (horizon glow / galactic band / nebulae), lighting presets, and the
  sun-intensity random walk.
- Corrected stale numbers (chunk triangle counts, biome list, plasma spawn/fuel,
  altitude thresholds) and removed references to the non-existent `gameConfig.*`.
- Removed `GEMINI.md` (CLAUDE.md is the single source of truth).
