# VoidRunner — Game Rules, Decisions & Invariant Harness

Canonical engineering and game-feel rules for humans and AI agents working on VoidRunner.
Every rule here exists because of an explicit design decision or a regression caught in playtesting. **Check this file before changing flight physics, VFX, audio, camera, ship geometry, or world props.**

---

## 1. Thrusters, Nitrous Boost & Bloom Safety

| Rule | Value / Contract | Owner |
| --- | --- | --- |
| Thrusters stay ON during boost | `sheath.visible`, `core.visible`, `halo.visible`, and thruster `PointLight` remain active during `Shift`/boost and **surge** smoothly via an ignition/decay envelope (`attack ~0.12s`, `decay ~0.28s`) with a soft Fresnel outer sheath + shock-diamond inner core needle. Never hide or zero them when `boosting === true`. | `ShipModel.ts`, `ShipThrusters.ts` |
| No feedback loop on emissive glow | `ShipController` tracks unscaled logical thrust (`thrusterLeft`, `thrusterRight`) separately. **Never** read `glowMaterial*.emissiveIntensity` back into a `lerp()` target—any display multiplier turns into an exponential bloom explosion. | `ShipController.ts`, `ShipModel.ts` |
| Bloom-safe emissive cap | `ShipModel.setThrusterGlow` clamps `emissiveIntensity` to `[0, 2.6]` at cruise and `[0, 4.2]` during boost so `UnrealBloomPass` (`threshold: 0.8`, `baseStrength: 0.35`, `speedBoost: 0.15`) never blows out into a white rectangle. | `ShipModel.ts`, `masterConfig.ts` |
| No wingtip NOS trails | Boost exhaust comes exclusively from the main twin engine nozzles. Do **not** attach cone trails to outer wingtips during boost. | `ShipThrusters.ts` |
| Shadow map budget | Local thruster `PointLight`s must never set `castShadow = true`. | `ShipThrusters.ts` |

**Crossover check**: `ShipController.isThrusting` drives **four** systems simultaneously: speed acceleration, fuel drain (`boostDrainMultiplier: 1.6`), thruster surge/plume, and `BoostSound`. Keep `isThrusting` pure and consistent across all four.

---

## 2. Camera Shake, Speed Buffet & Hull Vibration

| System | Onset | Max Amplitude | Layer |
| --- | --- | --- | --- |
| High-speed camera shake (`speedBuffet`) | `155 m/s` (~558 km/h, `speedBuffetOnsetSpeed`) | `0.42` world units (`speedBuffetAmplitude`) | Chase camera `_idealCamPos` |
| Airframe hull buffet (`hullBuffet`) | `85%` of `speed.max` (`212.5 m/s`, `hullBuffetOnset`) | `0.009 rad` (~0.52° roll, 40% pitch) | Render-only ship transform (restored in `finally`) |
| Boost activation kick (`boostKick`) | Edge of `isThrusting: false → true` | `0.008 rad` over `0.24s` | Camera pitch |
| Ground proximity warning (`shakeTimer`) | `< groundWarningOffset` (`15` units) | `warningShakeTimer: 0.08s` | Chase camera `_idealCamPos` |

**Crossover checks**:
- **Cruising clarity**: `speed.cruise` is `100 m/s` (360 km/h). `speedBuffetOnsetSpeed` (`155 m/s`) sits comfortably above cruise so normal flight stays rock-solid; shake engages smoothly during sustained **diving or nitrous boost**.
- **Stacking safety**: Between `155–212 m/s`, only camera shake ramps in; above `212.5 m/s`, subtle render-only hull buffet layers on top without feeding back into physics, aim projection, or collisions.
- **Accessibility**: `prefers-reduced-motion: reduce` and `effectsIntensity === 0` MUST suppress all four shake layers cleanly.

---

## 3. Continuous Boost Audio

- **No HTML5 `<audio>` loop handoffs**: `BoostSound` uses Web Audio API (`AudioContext` + decoded `AudioBufferSourceNode` with `loop = true`) and smooth exponential gain ramps (`0.09s` attack, `0.12s` release) so holding `Shift` plays a **continuous** burn with no `hiss - hiss - hiss` seam.
- **Key-repeat guard**: `ShipController.onKeyDown` ignores `e.repeat` and tracks `this.keys.shift` before calling `boostSound.start()`.
- **Clean teardown**: `dispose()` fades/stops active loop nodes and closes the `AudioContext`.

---

## 4. Spacecraft Geometry & Control Surfaces

- **Silhouette & bounds**: Keep the wide ~2:1 scout silhouette (`SHIP_SCALE = 2.25`, wingspan within `±8.8` world units). Preserve `skinColor` / `accentColor` customization for Hangar finishes.
- **Intake clearance**: Inner wing leading edge (`WING_STATIONS`) and wing-root strakes must terminate cleanly **behind/inboard** of the dark nacelle intake throat (`x ∈ [0.64, 1.36], z > 0.18`). No boxes, trim, or glow slits may poke across the intake opening.
- **Cohesive joints**: Loft continuous rings (`loftRings` / `loftVertical`) with verified outward CCW normals, solid dorsal collars under both swept vertical fins, and flush wing surface patches sampled from `sampleWing()`.
- **Movable elevons & airbrakes**: Flaps pivot on their trailing-edge hinge line with slight overlap into the wing so no gap opens at full deflection:
  - Pitch (`W/S`): symmetric (`±0.42 rad`)
  - Roll / bank (`A/D`): differential (`±0.52 rad`)
  - Yaw trim (`Q/E`): subtle differential (`±0.12 rad`)
  - Airbrake (`Space`): both deploy downward (`+0.78 rad`)
  - Clamped to `[-0.85, 0.95] rad`.

---

## 5. Plasma Recharge Towers & Death Cycles

### Plasma Recharge Towers
- **Preserve the blue aura**: Keep the sky-blue beam shader (`BEAM_COLOR = 0x66ccff`) and additive searchlight cone feel.
- **Slope anchoring**: `PlasmaRechargerManager.spawnNext` samples terrain height at `8` perimeter points (`baseRadius * 1.65`) and passes `foundationDepth = Math.max(3.0, (site.y - lowestY) + 2.0)` (clamped `[2.5, 18]`) so the tapered octagonal foundation skirt (`polygonOffset` enabled) never floats or z-fights on slanted terrain.
- **Zero z-fighting**: Stacked base layers stay strictly non-coplanar with matched concentric radial segments:
  - `skirt`: `y ≤ 0.50` (8-sided, flared wide with `polygonOffset`)
  - `collar`: `y: 0.48 → 0.96` (8-sided)
  - `basePad`: `y: 0.96 → 1.18` (16-sided)
  - `well`: `y: 1.18 → 1.32` (16-sided)
  - `rim`: `y = 1.28`, outside `well` (16-sided)
  - `glowRing`: `y = 1.40` (24-sided)
  - `beamMesh`: starts at `y = 1.38` with `smoothstep(0.0, 0.035, vHeight)` bottom fade
- **Deactivation**: On collect or expiry, hide beam/light/ring and zero emissive intensity on both the pad and pylon indicator beacons.

### Death Cycles (1.1s presentation window)
- **`CRASHED INTO TERRAIN`**: Hides ship, plays `CrashEffect` (white-hot → amber → ember fireball core, expanding horizontal shockwave ring, 24 tumbling debris shards, 18 sparks, 7 smoke puffs, transient flash light + camera jolt), and plays `crash-explosion.wav`.
- **`PLASMA DEPLETED`**: Dead-stick flameout — clears inputs/boost and drifts the ship nose-down with a gentle roll and sink.
- **`LOST IN UPPER ATMOSPHERE`**: Thin-air stall — pitches nose weakly back and tumbles in yaw/roll as control fades.

---

## 6. Performance, FPS & Rendering Budget

| Rule | Contract | Owner |
| --- | --- | --- |
| Half-resolution bloom | Initialize and resize `UnrealBloomPass` at `Math.floor(w / 2) × Math.floor(h / 2)` (~4× fillrate saving). | `GameEngine.ts` |
| No redundant MSAA | Keep `WebGLRenderer({ antialias: false })` when rendering through `EffectComposer`. | `GameEngine.ts` |
| Shadow map cap | Keep `shadowMapSize: 1024` (not `2048`). | `ModuleConfigs/lightConfig.ts` |
| Shared chunk rock assets | Reuse `rockGeometry`, `rockMaterial`, `rockTransform`, and `rockTint` across all chunks; never allocate/dispose per-chunk rock buffers. | `TerrainManager.ts` |
| Chunk boundary cache | Guard `unloadDistantChunks()` and `loadChunksAroundPlayer()` with `lastChunkX`/`lastChunkZ`; always unload **before** load updates the cache. | `TerrainManager.ts` |
| Dirty-gated GPU uploads | Only set `attr.needsUpdate = true` in `updateParticles()` when active particles exist; only call `camera.updateProjectionMatrix()` when `fov` changes; reuse `_terrainHeightAtShip`. | `GameEngine.ts` |

---

## 7. Persistence, Identity & Branding (No Backend)

- **Hard rule — no backend**: All progression, credits, upgrades, and pilot crests stay client-side only.
- **Strict sealed save format (v1-only)**: `PersistenceService` writes `{ v: 1, d: <XOR+Base64>, s: <2-lane salted FNV-1a checksum> }` to `localStorage`. Invalid/tampered or legacy plain-JSON entries are ignored cleanly (no backward-compatible migration).
- **Alphanumeric callsigns & Coat of Arms**: Single continuous word (`^[A-Za-z0-9]{1,20}$`). New pilots receive a deterministic JSON-persisted `PilotCrestData` (`8` icons × `12` palettes) and see the commissioning onboarding screen once.
- **Plasma weave, precision economy & radar**: `maxAngleOffset: 0.85`, `difficultyRampCount: 8`, `minDistance: 280`, `maxDistance: 600`, `lifetime: 26s` (last `6s` amber pulse), precision fuel reward (`75` max, `18` floor), precision credits (`300 + round(400 × precision)`), distance credits `traveled * 0.25`. Exposed via `TowerTelemetry` to the heading-up HUD radar.
- **Branding**: **VoidRunner · Flight division** using the mirrored Scout / 01 silhouette SVG (`public/favicon.svg`, `Interface.tsx`, `PilotCrest.tsx`). Dev/preview default port is `7070` (`vite.config.ts`).

---

## 8. Automated Verification Harness

Run **`npm run verify`** after every meaningful change:

```bash
npm run verify   # runs: npm test && npm run build && git diff --check
```

`tests/engine.test.ts` guards these invariants automatically:
- Fixed-step flight parity across `30 / 60 / 120 / 144 Hz` and stall clamp
- Terrain determinism, query-order independence, and triangle-matched raycast collision
- Ship wing normals, wingspan bounds, thruster ON-during-boost, bloom-safe emissive cap after 180 sustained boost frames, no wingtip NOS trails, differential flap & airbrake deflection, and full GPU disposal
- Plasma tower swept collection, expiry, terrain-aware site selection, and GPU disposal
- Speed buffet envelope and frame-rate independent easing
- World profile determinism, day/night illumination, and sky teardown

When changing visuals, shaders, or UI, also browser-check the live Hangar preview and an active flight (including sustained `Shift` boost and a plasma tower approach).
