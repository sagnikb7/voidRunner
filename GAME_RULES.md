# VoidRunner — Game Rules, Decisions & Invariant Harness

Canonical locked engineering, economy, and game-feel rules. **Check before changing physics, economy, lighting, VFX, audio, camera, ship geometry, UI, or world props. Do NOT undo or relax these rules unless explicitly requested.**

## 1. Economy, Plasma Drain & Speed Calibration (Locked)

| Rule | Locked Value / Contract | Owner |
| --- | --- | --- |
| Tactical NOS burn | `fuel.boostDrainMultiplier: 3.4` (`~8.16 plasma/s` vs `2.4 plasma/s` cruise → `~12.2 s` max continuous NOS on a full tank, ~`1.6×` higher plasma cost/km than cruise). `NosCapacitor` (`CONFIG.nos`) caps bursts at **`3.5 s`** with **proportional `10.0 s` full recharge** (`1.75 s` burn → `5.0 s` cool); exhausting to `0%` locks boost until cooled to **`35%`** (`~3.5 s`). Strictly synced across speed, plasma burn, plumes, and `BoostSound`. | `masterConfig.ts`, `NosCapacitor.ts`, `ShipController.ts`, `GameEngine.ts` |
| Credit & upgrade economy | Distance pays `0.20 cr/m` (`200 cr/km`); plasma passes pay `250 + round(350 × precision)` (`250–600 cr`, rewarding risky low-center passes). Drive efficiency uses a `~1.9×` geometric 5-tier curve `[0, 2500, 5000, 9500, 17500, 30000]` (`64,500 cr` total ≈ 18–25 solid flights) with diminishing `%` reductions `[0, 0.10, 0.19, 0.27, 0.34, 0.40]` so every tier adds `~+5–6 s` cruise and `+1.4–1.8 s` NOS (shown live in Hangar). | `masterConfig.ts`, `PlasmaRecharger.ts`, `GameEngine.ts`, `App.tsx` |
| 1:1 physical speed calibration | `shipControls.forwardScale: 0.0135`. True world speed is `currentSpeed × forwardScale × 60` m/s (`~81 m/s` / `292 km/h` cruise, `~117 km/h` airbrake, `~729 km/h` terminal NOS/dive). HUD speed, `FlightRecord` telemetry, and debrief `Average speed` MUST all use `currentSpeed × forwardScale × 60 × 3.6` so distance ÷ time matches km/h 1:1. | `masterConfig.ts`, `GameEngine.ts`, `FlightReportCharts.tsx` |
| Speed-honest motion cues | Braking (`Space`, `speedDelta < 0`) must **never** spike `motionIntensity` or speed lines. Ramps smoothly from calm at stall/brake → steady cruise → intense rush under NOS/dives. Camera FOV spans `73° → 88°`. | `ShipController.ts`, `FlightEffects.tsx`, `masterConfig.ts` |
| Radar-guided plasma range | `renderDist: 4` (`9×9 = 81` chunks, `1.8 km` span). Towers spawn at `firstDistance: 500`, `minDistance: 320`, `maxDistance: 950`, `maxSearchDistance: 1050`, `lifetime: 30 s` (final `6 s` amber pulse) so healthy-fuel towers spawn into haze/past ridges and require the radar. | `terrainConfig.ts`, `masterConfig.ts`, `PlasmaPlacement.ts` |
| Safe departure corridor | Flat radial pad (`padRadius: 140`, `padBlendRadius: 280`) + forward `+Z` runway (`corridorLength: 620`, `corridorBlendLength: 860`, `corridorHalfWidth: 180`, `corridorBlendWidth: 320`, `floorHeight: -35`) ensuring unobstructed reaction space past the `3.6 s` cloud-break drop (`~292 m` at `81 m/s`). | `terrainConfig.ts`, `TerrainManager.ts` |

## 2. Thrusters, Nitrous Boost & Bloom Safety

| Rule | Locked Value / Contract | Owner |
| --- | --- | --- |
| Thrusters stay ON during boost | `sheath.visible`, `core.visible`, `halo.visible`, and thruster `PointLight` remain active during `Shift`/boost and **surge** smoothly (`attack ~0.12 s`, `decay ~0.28 s`) with a soft Fresnel outer sheath + shock-diamond inner core needle. Never hide or zero them when `boosting === true`. | `ShipModel.ts`, `ShipThrusters.ts` |
| No emissive feedback loop | `ShipController` tracks unscaled logical thrust (`thrusterLeft`, `thrusterRight`) separately. **Never** read `glowMaterial*.emissiveIntensity` back into a `lerp()` target. | `ShipController.ts`, `ShipModel.ts` |
| Bloom-safe emissive cap | `ShipModel.setThrusterGlow` clamps `emissiveIntensity` to `[0, 2.6]` cruise / `[0, 4.2]` boost so `UnrealBloomPass` (`threshold: 0.8`, `baseStrength: 0.35`, `speedBoost: 0.15`) never blows out into a white rectangle. | `ShipModel.ts`, `masterConfig.ts` |
| No wingtip trails / headlights | Boost exhaust comes solely from the main twin engine nozzles. Forward-firing headlights and wingtip vapor/NOS trails were tested and explicitly **rejected**—do not re-add them. | `ShipThrusters.ts`, `ShipModel.ts` |
| Shadow map budget | Local thruster `PointLight`s must never set `castShadow = true`. | `ShipThrusters.ts` |

**Crossover check**: `ShipController.isThrusting` drives **four** systems simultaneously: speed acceleration, plasma burn (`boostDrainMultiplier: 3.4`), thruster surge/plume, and `BoostSound`. Keep it pure and consistent across all four.

## 3. Audio, Procedural SFX & Flight Radio (Locked)

- **Flight Radio (`MusicManager.ts`, `masterConfig.ts`)**:
  - `CONFIG.radio.playlist` (`'space' | 'synthwave'`, default `'space'`) selects between 3 deep-space tracks in `music/radio/space/` (`Deep Orbit`, `Void Signal`, `Event Horizon`, **96 kbps CBR stereo MP3, 44.1 kHz**, ~5.7 MB) and 4 legacy synthwave tracks retained in `music/radio/`.
  - **Lazy loading**: Dynamic `import()` loaders (`RADIO_PLAYLISTS`). Inactive playlist is never fetched; only Track 0 loads on launch (**0 tracks** if muted); next track preloads **16 s** before track end; finished deck unloads after fade-out.
  - **Crossfade & handover**: Two streaming `HTMLAudioElement` decks at `TARGET_VOLUME = 0.26`, **4.2 s** crossfade (`CROSSFADE_MS = 4200`). Flight starts silently during the **`3.6 s`** cloud-break drop (`entryDuration = 3.6`, no static), then fades in over **3.2 s** on pilot handover.
- **Procedural NOS synth (`BoostSound.ts`)**: Zero-latency cross-browser Web Audio (no OGG/Vorbis dependency, no HTML5 loop seams). Ignition sub-kick + valve whoosh + plasma snap; 4 s stereo pink/brown afterburner roar with dual-LFO turbulence + nitrous hiss + turbine spool whine (`update(highSpeedFactor)`); release spool-down + two-stage blowoff purge.
- **Procedural Plasma chime (`RechargeSound.ts`)**: Fires when `plasmaResult.fuel > 0` (synced with sky-blue glow + burst): rising absorption sweep + ascending chime (`D5 → A5 → D6`, brightened by precision) + soft `D3` sub-pulse.
- **Key-repeat & teardown**: `ShipController.onKeyDown` ignores `e.repeat` and tracks `keys.shift`. `BoostSound.dispose()` and `RechargeSound.dispose()` disconnect nodes and close their `AudioContext`.

## 4. Lighting, Sky IBL & Shadows (Locked)

- **Procedural Sky PMREM IBL (`scene.environment`)**: `LightingManager` builds a PMREM cube map from `world.sky` (`zenith`, `middle`, `horizon`, `ground`) plus a restrained specular lobe below bloom threshold for clearcoat/metal reflections. Disposed on teardown.
- **Time-of-day 3-point rig (`MOOD_RIGS`)**: Never revert to flat white `AmbientLight(0xffffff)` or static `hemiIntensity: 0.85`. Use chromatic sky-tinted low ambient (`0.04–0.08`), darkened ground bounce, counter-azimuth cool sky fill, and cross-angled horizon rim light (never stacked with the key light).
- **Nocturnal planetlight key**: At `Night` and `Twilight`, `WorldProfile.lighting.intensity` remains `0` (preserving world-code invariants), while `LightingManager` aligns a cool directional planetlight key (`#9ec2ef` / `#d8a8be`) with the ringed planet's azimuth at `y ≥ 0.58`.
- **Shadows**: Terrain chunks and ship meshes set `castShadow = true` and `receiveShadow = true` (`shadowMapSize: 2048`, `shadowBounds: 240`, `normalBias: 0.35`). Exposure uses `lighting.recommendedExposure` per mood (`0.98` Night → `1.18` Golden hour).

## 5. Spacecraft Geometry, Liveries & Controls

- **Silhouette & bounds**: Wide ~2:1 scout (`SHIP_SCALE = 2.25`, wingspan within `±8.8` units). Satin hull `clearcoatRoughness: 0.48` (light) / `0.32` (dark). **Clean dorsal spine**: protruding `ventGeo` and buried `trimGeo` behind the cockpit were removed in `ShipModel.ts`—do not reintroduce overlapping dark box geometry on the dorsal spine.
- **6 light aerospace liveries (Locked)**: **Ceramic** (`#dce4ec` / `#e07a3d`, flagship), **Alabaster** (`#ede0d8` / `#c84238`), **Glacier** (`#cde2f2` / `#2c7cc4`), **Titanium** (`#dcd9cc` / `#d9a12b`), **Nimbus** (`#cfe4df` / `#24947f`), **Quartz** (`#d5d9e8` / `#3a5683`). Do not reintroduce dark muddy hulls.
- **Intake clearance & elevons**: Inner wing leading edge terminates behind the intake throat (`x ∈ [0.64, 1.36], z > 0.18`). Flaps deflect for pitch (`±0.42`), roll (`±0.52`), yaw trim (`±0.12`), airbrake (`+0.78`), clamped `[-0.85, 0.95] rad`.
- **Invert W/S pitch setting (Locked — M4)**: Dedicated key `flight_sim_invert_ws_pitch` (`PersistenceService.getInvertWSPitch()` / `setInvertWSPitch()`, default `false`, **leaves sealed v1 `flight_sim_users` schema untouched**). Enabling inverts **`W`/`S` ONLY** (`W` pushes down, `S` pulls up); **`ArrowUp` / `ArrowDown` remain fixed** (Up = pull up, Down = push down). Live-syncs to `GameEngine` and `SandboxEngine` without WebGL remount via `InvertPitchControl` (`Settings` group in Flight manual & Flight paused modals), keeping the `Controls` legend synced.

## 6. Plasma Recharge Towers & Destructive Death Cycles

- **Plasma towers**: Sky-blue beam (`BEAM_COLOR = 0x66ccff`), 8-point slope-anchored octagonal skirt (`polygonOffset`), strictly non-coplanar base rings, clean deactivation on collect/expiry.
- **Death cycles (`1.45 s` window)**:
  - **`CRASHED INTO TERRAIN`**: Calls `terrain.deformImpact(x, z, 28, 12)` to carve/scorch live chunk vertices, recompute flat-shaded normals, and blast nearby rocks outward. Hides ship and spawns `CrashEffect` (22 world-tinted rock slabs, 10 livery hull panels, 24 metallic shards, 26 sparks, fireball, trajectory-aligned shockwave ring, smoke, flash `PointLight`, `crash-explosion.wav`, upward camera pullback). Never add flat floating discs on steep slopes.
  - **`PLASMA DEPLETED`**: Dead-stick flameout — clears inputs/boost, drifts nose-down with gentle roll and sink.
  - **`LOST IN UPPER ATMOSPHERE`**: Thin-air stall — pitches weakly back and tumbles as control fades.

## 7. HUD, Homepage, Branding, Planet Globes & Flight Report (Locked)

- **Desktop-only entry**: The game opens at a viewport width of at least 900 CSS pixels and requires a keyboard for flight. Touch-only browsers show the same desktop notice regardless of width. The notice replaces the game before WebGL mounts. Browser QA across the repository uses desktop viewports unless the user explicitly requests mobile testing.
- **Branding**: Clean **`VOIDRUNNER`** wordmark only (no `Flight division` subtitle), mirrored Scout / 01 emblem (`Interface.tsx`). Pilot callsign & credits beside the crest are **left-aligned**.
- **Homepage hero (`App.tsx`, `ShipPreview.tsx`, `WorldPreview.tsx`)**: Non-draggable locked elevated 3/4 ship `(7.5, 11.5, 6.5)`, `0.68` fit scale, positioned close above `"Beyond known airspace."` (`pointer-events: none`, no `OrbitControls`), keeping motion + cyan nitro burst. Hangar stays orbitable. Background `HeroPlanet` (3D rotating globe, `0.014 rad/s`, soft glow, `blur(3px)` / `opacity: 0.74`, framed left of `"Your callsign"`) stays **unchanged**.
- **Seed-based planet globe radius (Locked — M5)**: `getWorldGlobeRadius(seed)` in `WorldProfile.ts` uses an independent XOR stream (`0x4b91e7`) returning `[GLOBE_RADIUS_MIN: 0.66, GLOBE_RADIUS_MAX: 1.06]` (max outer atmosphere `1.06 × 1.055 = 1.1183 < 1.32` camera framing bound). Applied in `WorldPreview.tsx` (Mission & Flight Report) and `.planet-fallback`, exposed as `data-globe-radius`; never mutates `createWorld(seed)` or `HeroPlanet`.
- **Flight HUD**: Heading-up circular radar (30° bezel ticks, fixed 12 o'clock lubber notch, upright `N / E / S / W` with `N` sky-blue accented), NOS capacitor bar, multi-alert stacking, plain `Cruise / Boost / Impact` mode label (no extra NOS glow dot or hairline).
- **Flight Report (`FlightReportCharts.tsx`, `App.tsx`)**: Black-box recorder layout — sharp `2 px` tone-coded left bar (no rounded icon box, no `Flight debrief` eyebrow), 2-column hero band (`Distance flown` + mint `Credits banked`), full-bleed recessed `Airspeed` & `Altitude` charts (`preserveAspectRatio="none"`, non-overlapping captions, peak markers, time ticks), plain 3-column icon-free secondary strip (`Flight time`, `Average speed`, `Plasma pickups` — no duplicated peaks), side-by-side CTAs.
- **Persistence & dev port**: Client-side sealed v1 `{ v: 1, d, s }` in `localStorage` (`flight_sim_users`). Dev/preview port is **`7070`**.

## 8. Camera Shake, Speed Buffet & Hull Vibration

| System | Onset | Max Amplitude | Layer |
| --- | --- | --- | --- |
| High-speed camera shake (`speedBuffet`) | `155` internal (`~452 km/h`) | `0.22` units + `0.0055 rad` roll | Render-only post-lerp camera (restored in `finally`) |
| Airframe hull buffet (`hullBuffet`) | `60%` of `speed.max` (`150` / `~437 km/h`) | `0.028 rad` (~1.6° roll, 55% pitch) + `0.24` local shudder | Render-only ship transform (restored in `finally`) |
| Boost activation kick (`boostKick`) | `isThrusting: false → true` | `0.008 rad` over `0.24 s` | Camera pitch |
| Ground proximity warning (`shakeTimer`) | `< groundWarningOffset` (`15` units) | `warningShakeTimer: 0.08 s` | Chase camera `_idealCamPos` |

`prefers-reduced-motion: reduce` and `effectsIntensity === 0` MUST suppress all shake layers cleanly.

## 9. Automated TDD Verification Harness

Run **`npm run verify`** (`npm test && npm run build && git diff --check`) after every change. `tests/engine.test.ts` guards:
1. Tactical NOS economy (`boostDrainMultiplier >= 3.0`, full-tank burn `< 16 s`)
2. Radar-guided plasma range (`maxDistance >= 900`, `renderDist >= 4`)
3. 1:1 physical speed calibration & speed-honest motion (brake never spikes `motionIntensity`, FOV expansion `>= 12°`)
4. `LightingManager` 3-point rig & nocturnal planetlight across all 5 moods + chromatic ambient + bounded `recommendedExposure`
5. Destructive crash (`terrain.deformImpact`, `CrashEffect` disposal/reduced motion) & `BoostSound`/`RechargeSound` Web Audio lifecycle + no headlights
6. Flight Radio playlist switch & lazy loading
7. Onboarding orbital flight sandbox progression (`SandboxEngine`)
8. Safe departure corridor past the `3.6 s` cloud-break drop
9. `SurfaceMaterials` registry & `GroundEffectParticles` single-pool downwash/boost/bank trigger
10. `NosCapacitor` proportional burn/cooldown & `35%` overheat lockout hysteresis
11. Expanded pilot crests (`>= 24` icons × `>= 20` palettes, deterministic)
12. **R4 — Invert W/S pitch**: persistence key `flight_sim_invert_ws_pitch` (leaves `flight_sim_users` untouched), constructor & live toggle, W/S swap while Arrow keys stay fixed
13. **R5 — Seed-based globe radius**: deterministic `[0.66, 1.06]`, framing margin `< 1.32`, seed variety across 200 seeds, independence from `createWorld(seed)`
- Plus core simulation: fixed-step parity (`30/60/120/144 Hz`), terrain determinism/raycast agreement, ship geometry/wingspan/flaps/thrusters, plasma swept pickup & placement, and 100 deterministic world profiles.
