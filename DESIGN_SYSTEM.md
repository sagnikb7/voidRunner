# VoidRunner · Design System

Calm, precise low-altitude exploration instrument. The landscape delivers spectacle; the UI delivers clarity. Low-poly terrain and aircraft remain intentional; distant celestial silhouettes can be smooth. Locked product invariants live in [GAME_RULES.md](GAME_RULES.md).

## 1. Source of Truth (`src/`)
| File | Owns |
| --- | --- |
| `styles/system.css` | Semantic tokens, square borderless controls, layouts, responsive rules |
| `components/Interface.tsx` | `Brand`, `Button`, `Metric`, `Modal`, `Controls` (`invertWSPitch`), `WorldArt`, `PreviewBoundary` |
| `components/FlightHUD.tsx` | Split lower instruments, `10 Hz`/`5 Hz` sampling, radar, NOS bar, stacked alerts, radio |
| `components/FlightEffects.tsx` | Edge warning tint, speed streaks, `EffectsControl`, `InvertPitchControl` |
| `components/FlightReportCharts.tsx` | Full-bleed recessed airspeed & altitude telemetry traces |
| `components/ShipPreview.tsx` | Locked homepage hero ship & orbitable Hangar flight study |
| `components/WorldPreview.tsx` | Seed-scaled spinning globe (`data-globe-radius`) + locked `HeroPlanet` |
| `components/PilotCrest.tsx` | Deterministic 24-icon × 20-palette pilot crest |
| `App.tsx` | `onboarding / mission / hangar / sandbox / playing / result` state & persistence |
| `index.css` | Imports only `styles/system.css` (old screen CSS like `frontier.css` is unused) |

World colors live in the 3D scene and planet artwork — **never** recolor buttons, HUD chrome, or text palettes per planet.

## 2. Foundations & Design Tokens
All cards, buttons, preview controls, dialogs, and HUD panels are **square (`0 px` radius) and borderless**. Separation comes from glass fill, spacing, and typography; selected controls use a stronger fill. Keyboard focus rings and input boundaries remain visible.

| Token / Category | Value | Role |
| --- | --- | --- |
| `--bg` | `#090c10` | Page canvas |
| `--surface` / `--surface-raised` | `#11161c` / `#1c232c` | Dialogs and controls |
| `--text` / `--muted` | `#f0f3f6` / `#a4afbc` | Primary and supporting text |
| `--accent` / `--on-accent` | `#e4ebf2` / `#101820` | Primary action and selected equipment |
| `--warning` / `--danger` | `#e1b782` / `#efaca0` | Flight warning and actionable error |
| `--focus` | `#c2dce5` | Keyboard focus ring |
| `--border` / `--control-border` | `#2b3541` / `#596a7d` | Section dividers / input boundaries |
| Spacing | `4, 8, 12, 16, 20, 24, 32, 40, 48 px` | Shared rhythm |
| Radius | `0 px` | Square glass surfaces across controls, dialogs, cards |

- **Typography**: Native system sans-serif (Helvetica/Arial fallback) avoids font shifts; Outfit / Fira Code are loaded in `index.html`. Page headings: `20 px` / `500` sentence-case (previews lead). Buttons: `13 px` / `500` sentence-case, `.005em` tracking, `>= 44 px` min height. Body: `13–14 px`, secondary notes `12 px`. Metadata uses compact tracked sans-serif; world codes & instrument values use tabular monospace.
- **Surfaces**: Translucent graphite cards (`12 px` backdrop blur, opaque gradient fallback, no outline) over faint dotted `--workspace-background`. HUD pods use `76–80%` opaque dark gradient + `10 px` blur; warning cues use denser backing. Labels/badges are unboxed. No fake telemetry or decorative status lights.
- **Branding**: Clean **`VOIDRUNNER`** wordmark only (no `Flight division` subtitle), optically aligned with the mirrored Scout / 01 SVG emblem (`Interface.tsx`). Pilot callsign & credits beside the crest in the header are **left-aligned**. No header bottom rule.

## 3. Components & Interaction
- **Button**: Primary for next meaningful action; secondary faint glass fill (borderless, square); active nav uses stronger fill. Disabled upgrades explain credit deficit or max level adjacent to control.
- **Panel & Metric**: Square borderless frosted card (`22–28 px` padding, compact `16–24 px`). Heading → concise copy → details/actions; no nested boxes. Metrics show label, tabular value, optional unit.
- **Form & Pilot Access**: Persistent label, native submit, `aria-invalid` / `aria-describedby` errors. Callsign is plain text `pilot-callsign` with `autocomplete="off"` on input and form (local profile, not remote auth).
- **Modal & Settings**: Native `<dialog>` for focus trap, `Escape` cancel, inert background. Closing pause resumes; manual end banks credits once. Both **Flight manual** and **Flight paused** modals include:
  - `EffectsControl`: `Off / Low / Standard` (session-only).
  - `InvertPitchControl` (`Settings` group, **M4**): `Standard / Inverted` (`aria-pressed`), persisted to `flight_sim_invert_ws_pitch` (leaves `flight_sim_users` untouched), flips `W/S` only while `ArrowUp/Down` remain fixed, live-syncs to `GameEngine` & `SandboxEngine`. `Controls` legend stays synced.
  - **Flight paused desktop layout (M7)**: Wide multi-column modal (`min(980px, calc(100vw - 48px))`) with 2-column controls paired beside settings and Flight Radio, zero vertical scroll at `1280×720`/`1024×640`, collapsing to a single column at `<= 760px`.
- **Liveries**: **6** light aerospace finishes (**Ceramic**, **Alabaster**, **Glacier**, **Titanium**, **Nimbus**, **Quartz**), 2-column grid with `aria-pressed` and two equal `24×24 px` square primary/trim swatches. Stronger fill marks selection (no border).
- **Aircraft preview (`ShipPreview.tsx`)**:
  - **Homepage hero**: Locked elevated 3/4 `(7.5, 11.5, 6.5)`, `0.68` fit scale, **non-draggable** (`pointer-events: none`, no `OrbitControls`), full motion + cyan nitro burst.
  - **Hangar**: Same Scout / 01 (`SHIP_SCALE = 2.25`, clean dorsal spine, recessed intakes, clearcoat canopy, `atmosphereBackground(world)` backdrop, per-mood `recommendedExposure` `0.98–1.18`), **orbitable** via drag / arrow keys + `Home` / Reset view (pan/zoom disabled). `24 s` cruise/burst choreography (accel `6–9 s`, thrust to `12 s`, cruise by `17 s`); pause/reduced motion freeze auto motion only. `30 fps` / `1.5×` DPR cap, offscreen/hidden suspension, static fallback.
- **Destination preview (`WorldPreview.tsx`)**: Transparent-canvas rotating globe over `atmosphereBackground(world)` radial gradient (no decorative rings or split panel). Radius scales deterministically via `getWorldGlobeRadius(world.seed)` in `[0.66, 1.06]` (**M5**, `data-globe-radius`, matching `.planet-fallback`; max atmosphere `1.1183 < 1.32` camera bound). Homepage `HeroPlanet` stays locked/unchanged (`0.014 rad/s`, `blur(3px)`, `opacity: 0.74`, left of `"Your callsign"`). `30 fps` / `1.5×` DPR cap, pause/reduced motion & static fallback.
- **Flight HUD (`FlightHUD.tsx`)**:
  - Leaves center unobstructed. Lower-left pod: airspeed (`10 Hz` / `100 ms`, `1 km/h` round, tabular), secondary altitude (`5 Hz` / `200 ms`, `1 m` round), plain `Cruise / Boost / Impact` mode label, ground-clearance bar (`0–100 m`), and heading-up circular plasma radar (rotating `30°` ticks, fixed 12 o'clock lubber notch, upright `N/E/S/W` with `N` sky-blue).
  - Lower-right pod: plasma meter, reserved-height `10 px` pickup/low-reserve line, NOS capacitor bar (overheat lockout readout), and Flight Radio track + toggle (only interactive HUD control).
  - Upper-left hint: `"Press ESC to pause"` / `"F Fullscreen"` (omitted if Fullscreen API unavailable). Safety warnings use bottom-center stacked red cue (`buildFlightAlerts`, `1.8 s` pulse, static under Off/reduced motion) reading live telemetry, never sampled values.
  - Layout grouping informed by [NASA HUD scanning research](https://ntrs.nasa.gov/citations/20040121943) and [FAA information-grouping guidance](https://hfcc.dot.gov/publications/docs/GeneralGuidance/zz_FAA_GeneralGuidanceDoc_Chapter_03_Section_08.html).
- **Reticle**: `14 px` ring, `24 px` tick span, small center dot, restrained shadow at `180`-unit boresight.
- **Effects & Buffet**: Warning edge tint, peripheral speed/ground streaks, `boostKick` (`0.008 rad` / `240 ms`), FOV `73° → 88°`. Render-only `speedBuffet` (`onset: 155`, `0.22` units, `0.0055 rad` roll) and `hullBuffet` (`onset: 60%`, `0.028 rad` roll, `55%` pitch, `0.24` local shudder) restored in `finally`. Off / `prefers-reduced-motion` suppress all shake, streaks, kick, and FOV expansion.
- **Crash & Startup**: Destructive `1.45 s` terrain impact (`deformImpact` + `CrashEffect`: rock slabs, hull panels, shards, sparks, fireball, shockwave, smoke, flash pulse; reduced motion slows debris and disables pulse/camera impulse). Terrain startup shows a subtle spinner painted before WebGL init; disappears on first stats update.

## 4. Screen Hierarchy & Motion
- **Flow**: `Pilot access → Mission → Flight → Report` (`Hangar`, `Flight manual`, and orbital `Sandbox` reachable from nav). Navigation stays strictly in header (no duplicate body links). Info-left / actions-right on Mission & Hangar; heading focused on page transition.
- **Flight Report (`FlightReportCharts.tsx`, `App.tsx`)**: Black-box flight-recorder layout — sharp `2 px` tone-coded left rule (no rounded icon box, no `Flight debrief` eyebrow), 2-column hero band (`Distance flown`, mint `Credits banked`), full-bleed recessed `Airspeed` & `Altitude` charts (`preserveAspectRatio="none"`, non-overlapping captions, peak markers, time ticks), plain 3-column icon-free secondary strip (`Flight time`, `Average speed`, `Plasma pickups` — no duplicate peaks), side-by-side same-world retry & new-destination CTAs.
- **UI motion**: Screen/form entry `220 ms` fade + `4 px` travel; dialogs `160 ms`; controls `150–160 ms`. Never animate live telemetry or loop decorative cards. Reduced motion disables all CSS animations/transitions and preview auto motion.

## 5. Responsive, Accessibility & Extension Rules
- **Desktop entry**: The game targets laptops and desktops with keyboards. At entry, widths below `900` CSS pixels and touch-only browsers show a branded notice with no gameplay controls. At `>= 900 × 640 px`, Mission/Hangar/Report fit `100dvh` (max width `1880 px`) with flexing previews and visible actions. Supported shorter windows can scroll. All browser layout checks use desktop viewports unless the user explicitly requests mobile testing.
- **Accessibility**: Visible focus, native semantics, text explanations for disabled actions, no continuous screen-reader spam on fast telemetry.
- **Combat extensions**: Keep propulsion, cosmetics, and future weapons separate. Reuse upgrade panel grammar with real heat/fire-rate/projectile stats; reserve amber for heat/warnings with shape+text; add hit feedback to reticle only once firing exists. Never show fake locks, enemies, or weapon-ready labels.

## 6. Verification History
Targeted checks have passed via `npm run verify` and isolated headless Chrome across desktop (`900×640` → `1920×1080`) covering hangar orbit/reset, liveries, reduced motion, context-loss fallback, HUD non-overlap, flight banking, world-code globe updates, and zero-scroll Flight Reports. Browser scripts are temporary QA artifacts, not a committed automation suite; cross-browser Safari/Firefox certification remains open in [TODO.md](TODO.md).
