# Void Runner

A browser-based, low-poly exploration flight game built with React, TypeScript and Three.js. Fly across seeded alien terrain, manage momentum and plasma, and return to a destination using its world code.

## Run

```sh
pnpm install --frozen-lockfile
npm run dev
npm test
npm run build
```

The checked-in lockfile is `pnpm-lock.yaml`; prefer pnpm for dependency installation. The npm script commands above also work with pnpm. Use a modern Node version compatible with your package manager; tests use modern APIs such as `toReversed`.

The production output is `dist/`. Deploy it to a static host. Menus are responsive; flying requires a keyboard and WebGL. Vite prints its actual development URL/port when it starts.

## Controls

| Key | Action |
| --- | --- |
| W / Arrow Up | Pitch up |
| S / Arrow Down | Pitch down |
| A / D, Left / Right | Bank and turn |
| Q / E | Rudder left / right |
| Shift | Boost |
| Space | Airbrake |
| Escape | Pause / resume |

The aircraft advances automatically. Follow the terrain, brake before sharp ridges, and collect plasma markers if fuel is enabled. Stay below 150 m altitude; above 200 m, descend within three seconds. Ground clearance and altitude are different instruments. Terrain contact ends the flight. Credits are awarded for distance and plasma pickups, then banked once when the flight ends.

Weapons and destructible asteroids are future work. The current flight marker indicates the ship's forward aim direction, not an active weapon.

## Mission and aircraft

Enter a callsign to create or resume a **local** pilot profile; this is not server authentication. Existing profiles, credits, upgrades and custom finishes remain supported. Browser storage failures fall back to session memory.

Mission shows the selected destination and an eight-character hexadecimal world code. Load a code to revisit that landscape, choose New destination to generate another, or retry the exact same world from the flight report. Hangar provides four included finishes, an interactive craft preview, and five drive-efficiency upgrades. Unaffordable upgrades explain the credit deficit. Ineffective hull upgrades are not sold.

The visual foundation and rules for future screens live in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). One shared stylesheet and reusable primitives serve pilot access, mission, hangar, HUD, pause, manual and results.

## World generation

`src/engine/WorldProfile.ts` is the world identity source. A seed selects a coherent desert, ice, volcanic or mineral family, then varies terrain scale, region layout, haze, sunlight and celestial composition. Regions come from domain-warped spatial noise, not concentric distance bands. Only the safe launch clearing is radial.

Terrain and aircraft retain flat-shaded geometry. Distant bodies use smooth silhouettes, procedural surface detail, directional lighting, atmospheric extinction, restrained limbs and translucent rings. Their bearings remain fixed as the camera translates. This is stylized distant scenery, not an orbital or volumetric simulation.

A world code reproduces geography and sky composition within the current generator/configuration. The version field is metadata; old-version dispatch/migration is not implemented. Recharge offsets and effects still use unseeded randomness, so a code is not a full-flight replay. The selected code is not automatically restored after page reload. Example v1 codes: `00000000` desert, `00000001` mineral, `00000003` ice, `00000005` volcanic.

## Where to tune

Paths below are relative to `src/`. Some shaping formulas still live in their engine classes; configuration comments for legacy fields may describe inactive behavior.

| Source | Active responsibility |
| --- | --- |
| `engine/WorldProfile.ts` / `engine/TerrainManager.ts` | World families, parameters and colors / active landform shaping formulas |
| `engine/ModuleConfigs/skyConfig.ts` / `engine/SkyManager.ts` | Shared defaults / geometry segmentation and procedural shaders; WorldProfile overrides atmosphere and celestial parameters |
| `engine/ModuleConfigs/terrainConfig.ts` | Chunk resolution/budget, base height, FBM stacking, rocks, craters, surface material |
| `engine/ModuleConfigs/lightConfig.ts` | Shadow quality and fill/ambient intensity |
| `engine/masterConfig.ts` | Speed, flight handling, camera, plasma, altitude limits, upgrade costs and effects |
| `styles/system.css` | Semantic UI tokens, component and responsive styles |
| `components/Interface.tsx` | Shared buttons, metrics, dialogs, controls and destination artwork |

The older biome arrays, canyon rules, color hopping, secondary-sun settings and per-biome height parameters are retained for reference but no longer drive world profiles. Tune the active sources above. `fuel.enabled` independently disables collection/drain; it does not implement combat. `shipControls.legacyPitchBoost` restores the old coupled pitch/boost behavior. `camera.aimDistance` controls marker convergence. `terrain.seed` optionally fixes the initial destination for development; New destination still requests a fresh seed.

## Verification and limits

`npm test` covers fixed-step movement at 30/60/120/144 Hz, terrain triangle/collision agreement, deterministic revisits, all four world families, 100 profile seeds, spatial continuity, code validation, mirrored wing normals, storage fallback and sky resource teardown.

This pass also received isolated Chrome UI checks and screenshots at desktop and narrow widths, including all four world atmospheres. Cross-browser/device performance and full accessibility certification remain separate release checks. The build currently reports a large Three.js bundle warning.

See [GAMEMECHANICS.md](GAMEMECHANICS.md) for current algorithms, [FRONTIER.md](FRONTIER.md) for caveats, [TODO.md](TODO.md) for release checks and proposed combat work, and [CLAUDE.md](CLAUDE.md) for contributor guidance. Isolated browser checks are not part of `npm test`.

## License

MIT
