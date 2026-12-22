# VoidRunner — Game Rules, Decisions & Invariant Harness

Canonical engineering, economy, and game-feel rules for humans and AI agents working on VoidRunner.
Every rule here exists because of an explicit design decision or a regression caught in playtesting. **Check this file before changing flight physics, economy, lighting, VFX, audio, camera, ship geometry, UI, or world props. Do NOT undo or relax these locked decisions unless the user explicitly asks.**

---

## 1. Economy, Plasma Drain & Speed Calibration (Locked)

| Rule | Locked Value / Contract | Owner |
| --- | --- | --- |
| Tactical NOS burn (not free) | `fuel.boostDrainMultiplier: 3.4` (`~8.16 plasma/s` vs `2.4 plasma/s` cruise → `~12.2 s` max continuous NOS on a full tank, ~`1.6×` higher plasma cost per km than cruising). NOS is a deliberate tactical burst, making Hangar Drive Efficiency upgrades meaningful. Never revert to `1.6` or make NOS cheaper per km than cruise. | `masterConfig.ts`, `GameEngine.ts` |
| Calibrated credit & upgrade economy | Distance pays `0.20 cr/m` (`200 cr/km`); plasma tower passes pay `250 + round(350 × precision)` (`250–600 cr`, rewarding risky low-center passes). Drive efficiency uses a ~1.9× geometric 5-tier curve `[2,500, 5,000, 9,500, 17,500, 30,000]` (`64,500 cr` total ≈ 18–25 solid flights) with diminishing `%` reductions `[0, 10%, 19%, 27%, 34%, 40%]` so every tier delivers an evenly balanced `+5–6 s` cruise and `+1.4–1.8 s` NOS gain (shown live in Hangar). | `masterConfig.ts`, `PlasmaRecharger.ts`, `GameEngine.ts`, `App.tsx` |
| True 1:1 physical speed calibration | `shipControls.forwardScale: 0.0135`. True world speed is `currentSpeed × forwardScale × 60` m/s (`~81 m/s` / `292 km/h` cruise, `~117 km/h` airbrake, `~729 km/h` terminal NOS/dive). HUD speed, `FlightRecord` telemetry, and debrief `Average speed` MUST all use `currentSpeed × forwardScale × 60 × 3.6` so distance ÷ time matches displayed km/h 1:1. | `masterConfig.ts`, `GameEngine.ts`, `FlightReportCharts.tsx` |
| Speed-honest motion cues | Braking (`Space`, `speedDelta < 0`) must **never** spike `motionIntensity` or speed lines. `motionIntensity` ramps cleanly from calm at stall/brake → gentle steady airflow at cruise → intense rush under NOS/dives. Dynamic camera FOV spans `73° → 88°`. | `ShipController.ts`, `FlightEffects.tsx`, `masterConfig.ts` |
| Radar-guided plasma range | `renderDist: 4` (`9×9 = 81` chunks, `1.8 km` span). Plasma towers spawn at `firstDistance: 500`, `minDistance: 320`, `maxDistance: 950`, `maxSearchDistance: 1050`, `lifetime: 30s` (final `6s` amber pulse) so healthy-fuel towers spawn into the haze/past ridges and the HUD radar is genuinely needed. | `terrainConfig.ts`, `masterConfig.ts`, `PlasmaPlacement.ts` |

---

## 2. Thrusters, Nitrous Boost & Bloom Safety

| Rule | Value / Contract | Owner |
| --- | --- | --- |
| Thrusters stay ON during boost | `sheath.visible`, `core.visible`, `halo.visible`, and thruster `PointLight` remain active during `Shift`/boost and **surge** smoothly via an ignition/decay envelope (`attack ~0.12s`, `decay ~0.28s`) with a soft Fresnel outer sheath + shock-diamond inner core needle. Never hide or zero them when `boosting === true`. | `ShipModel.ts`, `ShipThrusters.ts` |
| No feedback loop on emissive glow | `ShipController` tracks unscaled logical thrust (`thrusterLeft`, `thrusterRight`) separately. **Never** read `glowMaterial*.emissiveIntensity` back into a `lerp()` target—any display multiplier turns into an exponential bloom explosion. | `ShipController.ts`, `ShipModel.ts` |
| Bloom-safe emissive cap | `ShipModel.setThrusterGlow` clamps `emissiveIntensity` to `[0, 2.6]` at cruise and `[0, 4.2]` during boost so `UnrealBloomPass` (`threshold: 0.8`, `baseStrength: 0.35`, `speedBoost: 0.15`) never blows out into a white rectangle. | `ShipModel.ts`, `masterConfig.ts` |
| No wingtip NOS trails & no headlights | Boost exhaust comes exclusively from the main twin engine nozzles. Forward-firing headlights were tested and explicitly **rejected** as distracting—do not re-add them. | `ShipThrusters.ts`, `ShipModel.ts` |
| Shadow map budget | Local thruster `PointLight`s must never set `castShadow = true`. | `ShipThrusters.ts` |

**Crossover check**: `ShipController.isThrusting` drives **four** systems simultaneously: speed acceleration, plasma burn (`boostDrainMultiplier: 3.4`), thruster surge/plume, and `BoostSound`. Keep `isThrusting` pure and consistent across all four.

---

## 3. Audio, Procedural SFX & Flight Radio (Locked)

- **Flight Radio (`MusicManager.ts`, `masterConfig.ts`)**:
  - **Config switch**: `CONFIG.radio.playlist` (`'space' | 'synthwave'`, default `'space'`) switches between the 3 eerie deep-space tracks in `music/radio/space/` (`Deep Orbit`, `Void Signal`, `Event Horizon`, compressed to **96 kbps CBR stereo MP3, 44.1 kHz**, ~5.7 MB total) and the 4 legacy synthwave tracks retained on disk in `music/radio/`.
  - **True lazy loading**: Both playlists use dynamic `import()` loaders (`RADIO_PLAYLISTS`). Inactive playlist tracks are never fetched; at flight start only Track 0 loads (and **0 tracks** load if radio is muted); the next track lazily preloads **16 s** before track end and the finished deck is unloaded after fade-out.
  - **Crossfade & entry handover**: Two streaming `HTMLAudioElement` decks at `TARGET_VOLUME = 0.26` with **4.2 s** track-to-track crossfade (`CROSSFADE_MS = 4200`). Flight begins silently during the `3.4 s` cloud-break drop (no radio static), then Flight Radio fades in smoothly over **3.2 s** once pilot control hands over.
- **Procedural NOS synthesizer (`BoostSound.ts`)**: Zero-latency, cross-browser Web Audio synthesis (no OGG/Vorbis decode dependency on Safari, no HTML5 `<audio>` loop seams). Three layers: ignition sub-kick + pressurized valve whoosh + plasma snap; continuous 4s stereo pink/brown afterburner roar with dual-LFO turbulence + nitrous air-rush hiss + turbine spool whine modulated by `update(highSpeedFactor)`; release spool-down + two-stage blowoff purge.
- **Procedural Plasma Recharge chime (`RechargeSound.ts`)**: Triggers right when `plasmaResult.fuel > 0` (synced with the ship's sky-blue glow and particle burst): rising plasma absorption sweep + ascending harmonic chime (`D5 → A5 → D6`, brightened by pass precision) + soft `D3` sub-pulse.
- **Key-repeat guard & clean teardown**: `ShipController.onKeyDown` ignores `e.repeat` and tracks `this.keys.shift`. Both `BoostSound.dispose()` and `RechargeSound.dispose()` cleanly disconnect nodes and close their `AudioContext`.

---

## 4. Lighting, Sky IBL & Shadows (Locked)

- **Procedural Sky PMREM IBL (`scene.environment`)**: `LightingManager` generates a lightweight PMREM cube map from `world.sky` (`zenith`, `middle`, `horizon`, `ground`) + a restrained specular lobe (kept below bloom threshold) so metallic & clearcoat ship surfaces reflect the active world's sky. Always disposed on teardown.
- **Time-of-day 3-point rig (`MOOD_RIGS`)**: Never revert to a flat white `AmbientLight(0xffffff)` or static high `hemiIntensity: 0.85`. Use chromatic sky-tinted low ambient (`0.04–0.08`), darkened ground bounce, counter-azimuth cool sky fill opposite the key light, and a cross-angled horizon rim light (never stacked in the same quadrant as the key light, to prevent grazing wing specular bloom flares).
- **Nocturnal planetlight key**: At `Night` and `Twilight`, `WorldProfile.lighting.intensity` remains `0` (preserving world-code invariants), while `LightingManager` aligns a cool directional planetlight key (`#9ec2ef` / `#d8a8be`) with the ringed planet's azimuth at clean elevation (`y ≥ 0.58`) so night mountains have dramatic sculptural shadows.
- **Shadows**: Terrain chunks and ship meshes both set `castShadow = true` and `receiveShadow = true` (`shadowMapSize: 2048`, `shadowBounds: 240`, `normalBias: 0.35`). Renderer uses `lighting.recommendedExposure` per mood (`0.98` Night → `1.18` Golden hour).

---

## 5. Spacecraft Geometry, Light Aerospace Liveries & Control Surfaces

- **Silhouette & bounds**: Keep the wide ~2:1 scout silhouette (`SHIP_SCALE = 2.25`, wingspan within `±8.8` world units). Satin hull `clearcoatRoughness: 0.48` (light) / `0.32` (dark) prevents flat wing facets from blowing out bloom.
- **Light aerospace fleet liveries (Locked)**: Keep **Ceramic** (`#dce4ec` / `#e07a3d`) as the flagship finish and keep all 6 liveries high-value light aerospace composites (**Ceramic, Alabaster, Glacier, Titanium, Nimbus, Quartz**) with distinct high-visibility flight-test accents so the craft stays unmistakable over dark/night/volcanic terrain and contrasts sharply with its dark nacelles. Do not reintroduce dark muddy hulls.
- **Intake clearance & movable elevons**: Inner wing leading edge terminates behind the intake throat (`x ∈ [0.64, 1.36], z > 0.18`). Flaps deflect for pitch (`±0.42`), roll (`±0.52`), yaw trim (`±0.12`), and airbrake (`+0.78`), clamped `[-0.85, 0.95] rad`.

---

## 6. Plasma Recharge Towers & Destructive Death Cycles

### Plasma Recharge Towers
- **Preserve the blue aura**: Sky-blue beam (`BEAM_COLOR = 0x66ccff`), 8-point perimeter slope-anchored foundation skirt (`polygonOffset`), strictly non-coplanar base rings, and clean deactivation on collect/expiry.

### Death Cycles (`1.45 s` presentation window)
- **`CRASHED INTO TERRAIN` (Destructive impact)**:
  - Calls `terrain.deformImpact(x, z, 28, 12)` to physically carve a jagged crater and upturned rubble rim into the live chunk vertices, recompute flat-shaded normals, char/scorch vertex colors, and blast nearby instanced rocks outward.
  - Hides ship and spawns `CrashEffect` at the exact impact point with `22` world-tinted & soot-varied shattered terrain rock slabs, `10` livery-colored broken hull/wing panels, `24` metallic debris shards, `26` molten sparks, white-hot → ember fireball, thin trajectory-aligned shockwave ring, billowing smoke, flash `PointLight`, `crash-explosion.wav`, and an upward impact camera pullback.
  - Never add flat horizontal floating discs on steep slopes.
- **`PLASMA DEPLETED`**: Dead-stick flameout — clears inputs/boost and drifts nose-down with gentle roll and sink.
- **`LOST IN UPPER ATMOSPHERE`**: Thin-air stall — pitches weakly back and tumbles as control fades.

---

## 7. HUD, Homepage, Branding & Flight Report (Locked)

- **Branding**: Clean **`VOIDRUNNER`** wordmark only (no `Flight division` subtitle), optically aligned with the mirrored Scout / 01 emblem (`Interface.tsx`, `system.css`). Pilot callsign & credits beside the crest in the header are **left-aligned**.
- **Homepage hero (`App.tsx`, `ShipPreview.tsx`, `WorldPreview.tsx`)**:
  - Hero ship uses locked elevated 3/4 angle `(7.5, 11.5, 6.5)`, `0.68` fit scale, positioned close above `"Beyond known airspace."`, **non-draggable / non-interactive** (`pointer-events: none`, no `OrbitControls`), keeping yaw/pitch/roll + full cyan nitro burst animation. Hangar remains orbitable.
  - Background uses `HeroPlanet` (3D procedural rotating globe matching `WorldPreview`'s shader pipeline, slow `0.014 rad/s` orbital drift, soft outward atmospheric glow, no hard blue outline, subtle distant DoF fade `blur(3px)` / `opacity: 0.74`, framed cleanly left of `"Your callsign"`).
- **Flight HUD**:
  - Heading-up circular radar with rotating 30° compass bezel ticks, fixed 12 o'clock lubber notch, and upright `N / E / S / W` markers (`N` sky-blue accented).
  - Plain `Cruise / Boost / Impact` mode label (no extra NOS glow dot or accent hairline on the HUD).
- **Flight Report (`FlightReportCharts.tsx`, `App.tsx`)**: Black-box flight-recorder layout — sharp `2px` tone-coded left bar (no rounded icon box, no redundant `Flight debrief` eyebrow), 2-column hero band (`Distance flown` + mint `Credits banked`), full-bleed recessed `Airspeed` & `Altitude` telemetry traces (`preserveAspectRatio="none"`, non-overlapping reference captions, peak markers, time ticks), plain 3-column icon-free secondary strip (`Flight time`, `Average speed`, `Plasma pickups` — no duplicated peak stats), and side-by-side CTAs.
- **Persistence**: Client-side only, sealed v1 format (`{ v: 1, d, s }`) in `localStorage`. Dev/preview port is `7070`.

---

## 8. Camera Shake, Speed Buffet & Hull Vibration

| System | Onset | Max Amplitude | Layer |
| --- | --- | --- | --- |
| High-speed camera shake (`speedBuffet`) | `155` internal (`~452 km/h`) | `0.0` (disabled by default; tunable) | Chase camera `_idealCamPos` |
| Airframe hull buffet (`hullBuffet`) | `85%` of `speed.max` (`212.5`) | `0.009 rad` (~0.52° roll, 40% pitch) | Render-only ship transform (restored in `finally`) |
| Boost activation kick (`boostKick`) | Edge of `isThrusting: false → true` | `0.008 rad` over `0.24s` | Camera pitch |
| Ground proximity warning (`shakeTimer`) | `< groundWarningOffset` (`15` units) | `warningShakeTimer: 0.08s` | Chase camera `_idealCamPos` |

`prefers-reduced-motion: reduce` and `effectsIntensity === 0` MUST suppress all shake layers cleanly.

---

## 9. Automated TDD Verification Harness

Run **`npm run verify`** after every meaningful change:

```bash
npm run verify   # runs: npm test && npm run build && git diff --check
```

`tests/engine.test.ts` automatically guards both engine correctness AND locked design/economy decisions:
- **Economy & range invariants**: NOS plasma cost/km > cruise cost/km (`boostDrainMultiplier >= 3.0`), full-tank NOS burn `< 16s`, radar-guided plasma range (`maxDistance >= 900`, `renderDist >= 4`), and true 1:1 physical speed calibration (`forwardScale` × `60` × `3.6`).
- **Speed-honest motion**: Airbrake (`Space`) never spikes `motionIntensity` above steady cruise; FOV expansion `>= 12°`.
- **Lighting invariants**: All 5 `TimeOfDay` moods produce directional key illumination (including nocturnal planetlight), chromatic non-white `AmbientLight`, and bounded `recommendedExposure`.
- **Destructive crash & audio**: `terrain.deformImpact` carves/scorches live vertices, `CrashEffect` disposes cleanly and suppresses flash under reduced motion, and `BoostSound` + `RechargeSound` pass full Web Audio lifecycle & teardown tests.
- **Core simulation**: Fixed-step parity (`30/60/120/144 Hz`), terrain determinism & raycast agreement, ship geometry/wingspan/flaps/thrusters, plasma swept collection & site placement, and 100 deterministic world profiles.
