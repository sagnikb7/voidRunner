# Garuda Aerospace · Flight Operations

Gameplay now uses a wider 26-back/6.5-up chase offset, render-interpolated ship/camera targets and a translation-stable follow. Default speed buffet is disabled; hangar framing is unchanged. Plasma pickups use the original ground-pad/conical-beam towers with refined visuals and one-shot fly-through collection. New destinations intentionally contrast lighting moods and terrain families.

High-speed hull vibration is distinct from camera buffet: `SpeedBuffet.ts` ramps a smooth envelope from 85–100% of absolute top speed, eases intensity at a frame-rate-independent rate, then applies bounded sine-wave roll/pitch only during rendering. Maximum roll is 0.009 rad (~0.52°); pitch is 40% of that. Physical transforms are restored immediately after rendering. Aim, collisions and chase targets remain untouched; effects Off and reduced motion disable vibration, Low scales it to 35%.

The interface should feel like a well-made exploration instrument: calm, precise, and useful. The landscape provides spectacle; the surrounding product provides clarity. Low-poly terrain and aircraft remain deliberate stylistic choices. Distant celestial silhouettes can be smooth to communicate scale.

## Source of truth

- `src/styles/system.css`: semantic tokens, controls, layout, screen styles, responsive rules.
- `src/components/Interface.tsx`: shared Button, Metric, Brand, Modal, Controls, WorldArt, and preview error boundary.
- `src/components/ShipPreview.tsx`: responsive, disposable scout flight study with manual orbit and pause/reduced-motion support.
- `src/components/FlightHUD.tsx`: compact split instruments; sampled speed and immediate safety telemetry.
- `src/components/WorldPreview.tsx`: seeded illustrative globe, cloud shell and atmospheric rim; exported as WorldArt by Interface.
- `src/App.tsx`: pilot / mission / hangar / flight / report state and persistence integration.
- `src/index.css`: imports only the new system. Older screen styles are not part of the active interface.

Use existing primitives and tokens for new screens. Do not revive legacy neon/glitch styling or introduce a separate combat UI theme.

## Foundations

Current surface rule: cards, buttons, preview controls, dialogs and HUD panels are square and borderless. Use glass fill, spacing and typography for separation; selected controls use a stronger fill. Keyboard focus outlines and input boundaries remain visible. This supersedes earlier rounded/outlined treatments.

| Token / category | Value | Role |
| --- | --- | --- |
| `--bg` | `#090c10` | Page canvas |
| `--surface` / `--surface-raised` | `#11161c` / `#1c232c` | Dialogs and controls |
| `--text` / `--muted` | `#f0f3f6` / `#a4afbc` | Primary and supporting text |
| `--accent` / `--on-accent` | `#e4ebf2` / `#101820` | Primary action and selected equipment |
| `--warning` / `--danger` | `#e1b782` / `#efaca0` | Flight warning and actionable error |
| `--focus` | `#c2dce5` | Keyboard focus ring |
| `--border` / `--control-border` | `#2b3541` / `#596a7d` | Section dividers / input boundaries |
| Spacing | 4, 8, 12, 16, 20, 24, 32, 40, 48 px | Shared rhythm |
| Radius | 0 px controls, dialogs and cards | Square glass surfaces |

Native system sans-serif with Helvetica/Arial fallbacks avoids font downloads and rendering shifts. Page headings remain quiet 20 px, 500-weight sentence-case labels; previews lead the page. Buttons use 13 px, 500-weight sentence-case text with .005em tracking. Metadata uses compact tracked sans-serif, while codes and instrument values retain monospace. Body copy is 13–14 px, secondary notes 12 px. Main controls retain a minimum height of 44 px.

Use lightly translucent graphite cards with 12 px backdrop blur, square edges and no enclosing outline. An opaque gradient fallback preserves readability without blur support. The workspace retains a faint dotted grid; hangar artwork uses soft radial lighting without diagonal lines. Labels and badges are unboxed. Keep descriptions operational and brief; do not add fake telemetry or decorative status lights.

World colors belong in the scene and the destination illustration—not in changing button or text palettes. A volcanic planet must still feel like the same application as an ice planet.

## Components and interaction

HUD pods use a 76–80% opaque dark gradient with 10 px backdrop blur: scenery remains subtly visible without fading the text, meters or controls. Warning cues retain a denser background for legibility.

HUD group labels use small 12 px decorative Gauge/Zap icons for airspeed/plasma; pause and warnings retain their action/safety icons. Smaller altitude, mode and clearance readouts remain plain to avoid icon clutter.

Mission and Hangar use an information-left/action-right layout: left holds the preview and identity; right holds world-code controls above launch/discovery, or upgrades and finishes. Preview-local pause/orbit controls stay with their artwork. Finish options use two columns with equal square swatches to avoid clipping. Page transitions focus the heading after mount, not the world-code field; its resting outline remains subdued. A small decorative Lucide User icon accompanies the pilot name.

The live HUD uses two compact bottom-edge groups, leaving the center unobstructed. Left: airspeed, a secondary altitude readout, Cruise/Boost/Impact and a ground-clearance gauge capped at 100 m. Right: plasma meter, quiet receipt/low-reserve text and a labelled icon-plus-text pause control with a 44 px target height. Airspeed is sampled every 250 ms and rounded to 5 km/h steps; tabular digits keep its width stable. Altitude updates every 500 ms in 5 m steps. Safety warnings and meters use current telemetry, never the sampled speed. Exact clearance, destination/region and earned credits remain available when paused. Only the heading marker, urgent warning and edge effects sit outside these groups. Related-information grouping follows [NASA HUD scanning research](https://ntrs.nasa.gov/citations/20040121943) and [FAA information-grouping guidance](https://hfcc.dot.gov/publications/docs/GeneralGuidance/zz_FAA_GeneralGuidanceDoc_Chapter_03_Section_08.html); this particular layout is a game design choice, not a certified flight display.

Only the right-hand pilot-entry section uses the app's `--workspace-background` dotted/radial canvas. The left story section retains its original blue atmospheric gradient, slowly drifting glow and orbital-ring animation, without dots. The callsign form sits in a square borderless glass card, with 24–40 px padding and a 24 px title. On mobile, the dotted background stays with the stacked form section. Reduced motion disables the orbit and glow animations.

Branding uses Garuda Aerospace / Flight operations with Lucide's 30 px Bird symbol, not an official company logo. The avian mark references the Garuda name and aviation. Action icons use 15 px size and 1.6 px strokes alongside visible labels, with decorative SVGs hidden from assistive technology. Planet previews use only the soft atmosphere gradient, without decorative rings. The entry screen uses a 36-second orbit and 20-second atmosphere drift; reduced motion disables both.

Hangar inspection now supports direct drag and arrow-key orbit, with Home/Reset view restoring the initial elevated three-quarter angle. Pan/zoom are disabled; framing is recalculated for the viewing direction. Manual inspection remains usable while automatic motion is paused or reduced. Camera controls and their listeners are disposed with the preview. This replaces the earlier fixed-camera-only restriction; gameplay camera behavior is unchanged.

Flight effects are adjustable in the manual and pause dialog: Off / Low / Standard, held for the current app session. Warning-driven red edge shading leaves the center clear; peripheral streak opacity follows speed and ground proximity. Boost engagement uses a single 240 ms pitch impulse (under half a degree) and existing smooth speed-FOV expansion. Off disables these overlays and camera effects; reduced motion suppresses streaks, kick and FOV expansion, retaining only quiet warning tint and text. No full-screen motion blur or fake loading delays.

Scout refinement preserves the original wing/fuselage silhouette and scale. Engines use recessed intakes, low-segment alloy rims and tapered nozzle collars; a slightly raised blue clearcoat canopy is framed with one narrow roof bow. Painted panels, dark machinery and exposed alloy use distinct roughness/metalness rather than dense decorative details. Both flight and hangar use the same model; no new textures or lights are required for this detail pass.

The app header has no bottom rule; its dark gradient and spacing separate navigation. Hangar and planet previews share `atmosphereBackground(world)` so both use the selected world's zenith, middle and horizon colors. This affects the preview backdrop only, not the hangar camera or lighting.

Flight instruments use matching dark-glass surfaces, tabular readouts with reserved width, and 10 px minimum primary instrument labels. Boost changes the mode label without a looping telemetry animation. Plasma has a labelled native meter and explicit low-reserve text; danger messages use a compact red bottom-center cue with a warning icon and slow 1.8-second color pulse; Off/reduced motion keeps it static. At narrow widths, left-side instruments stack to avoid overlap. The reticle remains unchanged. Reduced motion removes entry/pulse animations.

Planet and aircraft cards share an artwork-first hierarchy: edge-to-edge preview, name and specifications in the lower details section. Finish controls occupy the right sidebar. No separate title bar above the aircraft. Keep preview controls near the lower edge and avoid repeating the object's name in artwork captions.

UI motion: screen/form entry is a single 220 ms fade with 4 px travel, dialogs 160 ms, control surface feedback 150–160 ms. Never animate live telemetry or loop decorative card movement. Terrain startup shows a small rotating indicator over a quiet canvas, painted before WebGL initialization; it disappears on the first stats update with no artificial delay. Synchronous setup may briefly pause the spinner. Reduced-motion mode removes all CSS animations/transitions while retaining loading text.

Keep navigation in the header: Mission and Hangar must not be repeated as body links. Mission contains destination conditions, terrain regions, launch/discovery and world-code loading; equipment details belong in Hangar. Report shows the outcome, distance and credits earned, with retry/discovery actions; the current balance stays in the header. Instructions belong in the manual, not separate tip cards. Avoid repeated page eyebrows, completion labels, branding footers and profile explanations. Preserve input labels, errors, upgrade affordability feedback and safety instruments.

Terrain impact uses a bounded 1.1-second world-space low-poly debris burst, a single short light pulse and a decaying camera impulse before the report. No full-screen strobe. Reduced motion disables the pulse and camera impulse and slows debris travel. Flight simulation and scoring stop at impact; this does not add hull damage or combat mechanics.

Plasma pickup receipts belong below the fuel meter in a reserved-height, 10 px status line. Do not reuse the central warning overlay for successful pickups; the bottom-center warning region is for terrain/altitude danger only. Receipts are polite announcements, with no large toast or layout jump.

Hangar and gameplay share `ShipThrusters`: emissive nozzles, soft-fading plumes, bounded non-shadowing point-light spill and short wing speed trails driven by normalized thrust. The hangar uses the selected world's LightingManager and gameplay's ACES exposure (1.15), with soft neutral inspection fill and a subtle extra light sweep; its chosen camera angle stays stable until manually orbited. Bloom, surrounding terrain and sky can still make gameplay look different. Gameplay adds bounded speed buffet controlled by `motion.speedBuffetAmplitude`; reduced motion suppresses camera shake. Trails are short ship-local visual cues, not simulated persistent condensation.

The hangar flight study follows a smooth 24-second cruise/burst cycle: acceleration at 6–9 seconds, sustained thrust to 12 seconds, and easing back to cruise by 17 seconds. Booster glow, anchored plume length, reflected engine light and particle speed move together. A slow light sweep reveals the hull; bounded wobble and ±0.22 vertical / up to 1 world-unit depth drift do not automatically orbit the camera. Pause/reduced motion freeze all of these effects. This is presentation only, not actual fuel or boost state.

- **Button:** primary for the next meaningful action; secondary uses a faint glass fill without borders or rounded corners. Active navigation uses a stronger filled rectangle. Preserve keyboard focus rings. Disabled upgrades explain missing credits or maximum level in adjacent text. Avoid competing primary actions in one panel.
- **Panel:** square, borderless frosted graphite card, 22–28 px content padding (compact workspaces 16–24 px). Use a section heading, concise copy, then details/actions. Avoid nested cards and additional boxes around metadata.
- **Metric:** label, value, optional unit. Instrument values use tabular numerals. Do not display invented health, weapon, connectivity, or mission-completion statistics.
- **Form:** persistent visible label, useful placeholder, native submit semantics, explicit validation. World-code errors appear beside the field with `aria-invalid` and `aria-describedby`. Pilot access is a local profile, not remote authentication. Callsign is a plain text field named `pilot-callsign`, with autocomplete off on both the input and form; never mark it as a username or password credential.
- **Modal:** native dialog for focus containment, Escape cancellation, and background inertness. Closing pause resumes; ending flight explicitly banks earned credits.
- **Livery:** named buttons with `aria-pressed`, two equal 24 × 24 px square primary-hull and secondary-trim chips. Selection uses stronger fill and text weight, without an enclosing border. Existing finishes and saved upgrades remain valid.
- **Flight reticle:** 14px ring with short, translucent ticks (24px total span), a small center dot and restrained shadow. Keep the flight path unobstructed.
- **Aircraft preview:** initial elevated side/three-quarter camera, manual drag/arrow-key orbit and Home/Reset view. Automatic motion uses ±8° bank, ±2° pitch, subtle bob, coordinated flaps and restrained exhaust. Dark atmospheric color and sparse particles imply flight without camera shake. Pause/reduced motion freezes automatic motion, not manual inspection. Rendering is capped at 30 fps / 1.5 pixel ratio and suspended offscreen or in a hidden tab. WebGL failure retains a static silhouette and usable finishes.
- **Destination preview:** one unified planet card, with a transparent-canvas rotating globe over soft radial atmosphere colors on a dark backdrop. No hard split, empty gradient panel or terrain scene. A single conditions label and pause control keep the artwork quiet. Honor reduced motion, suspend offscreen/hidden rendering, and retain a static fallback. Animation is capped at 30 fps and pixel ratio at 1.5.
- **Flight HUD:** lower-left flight instruments (airspeed, altitude, mode/clearance bar, and heading-up circular plasma radar with rotating 30° compass ticks and upright `N / E / S / W` markers) and lower-right plasma/radio pod; radio displays the current track and an on/off button. A small “Press ESC to pause” / “F Fullscreen” hint sits at upper left, and Escape opens the pause dialog (while fullscreen, Escape leaves fullscreen first and the next press pauses). `F` toggles fullscreen on the app root while the hint updates from `fullscreenchange`; the hint is omitted where the Fullscreen API is unavailable and stays non-interactive. Keep warnings and the heading marker clear of these controls; only the radio toggle captures pointer input.

## Screen hierarchy

Flight reports follow a black-box flight-recorder layout without decorative metric icons, boxed outcome badges, or repeated debrief eyebrows. A sharp 2 px tone-coded left rule anchors the status tag and outcome title, followed by a two-column hero summary band (distance flown and banked credits in restrained mint), full-bleed airspeed and altitude telemetry traces (with non-overlapping reference captions, peak markers, and duration ticks), a plain three-column secondary operational strip (flight time, average speed, plasma pickups — avoiding duplication of chart peak values), and a side-by-side retry/discovery action row. Values appear immediately; a brief staggered opacity/4 px reveal adds life without count-up numbers or looping decoration. Reduced motion disables the reveal.

Pilot access → Mission → Flight → Report. Hangar and Flight manual are available from mission/report navigation. The report offers an explicit same-world retry or a new destination; it never silently changes the world behind a retry button.

Mission pairs destination identity with readiness, a reproducible world code and a Local sky metric (time of day / weather). Sky variation must not recolor the interface controls. Hangar pairs the actual 3D craft with finishes and propulsion upgrades. Results explain the outcome, distance and credit transaction, followed by the next action. Returning from a flight must award credits only once.

## Responsive and accessibility rules

At widths of at least 900 px and heights of at least 640 px, mission, hangar and report use a 100dvh workspace with fluid width capped at 1880 px. Preview space flexes; primary actions, world-code controls, upgrades and finishes remain visible. Compact-height rules reduce spacing and redundant helper copy. Sidebars retain overflow fallback for unusually long content. Smaller/shorter screens use natural vertical scrolling for readability; below 680 px, columns stack and navigation becomes a full-width row. Flight still needs a keyboard (no touch-flight controls are implied).

Preserve visible focus, native buttons/inputs, meaningful labels, programmatic selection, and text explanations for unavailable actions. Do not announce rapidly changing instrument values continuously. Reduced-motion removes UI animation and automatic preview motion, but is not a full reduced-camera-motion flight mode.

## Extension rules for combat

Keep propulsion, cosmetics, and future weapons as separate modules. A weapons panel should reuse the upgrade structure with real heat, fire rate, and projectile statistics once implemented. Extend the existing flight heading marker with hit feedback only when firing exists. Reserve amber for heat/warnings and use shape/text alongside color. Do not add fake locks, enemies, or weapon-ready labels now.

## Verification checklist

September 16, 2026 follow-up: engine tests and TypeScript/production build pass, including buffet threshold/easing checks at 30/60/120/144 Hz. Isolated Chrome exercised hangar motion/orbit/reset, all finishes, reduced motion, context-loss fallback, flight banking and report layouts (900–1920 px desktop, 320/390 px narrow). HUD flight checks covered 1366 × 768, 320 × 844 and 844 × 390. Component fixtures checked sampled speed, altitude presentation, low reserve, labelled Pause and warning non-overlap at 320/390/844/900/1366 px, plus static warnings for Off/reduced motion. These are targeted regressions, not exhaustive gameplay/Safari certification. Browser scripts and screenshots are temporary QA artifacts, not a committed automation suite. Vite still reports a large main bundle; the local npm/Node version pairing also emits a compatibility warning.

The scout flight-study/report follow-up checked all four finishes, pause/resume controls, reduced motion, context-loss fallback, scene remounting and an in-flight bank. Report layouts at 900 × 640, 1024 × 768, 1280 × 720, 1366 × 768 and 1920 × 1080 showed all actions without document or report-panel scrolling; 320/390 px layouts retain vertical scrolling without horizontal overflow. Isolated Chrome reported no shader/runtime errors. The original scout silhouette is retained; model tests use named wings/flaps and check bounds and resource disposal.

The viewport/globe follow-up was checked in isolated headless Chrome at 900 × 640, 1024 × 768, 1280 × 720, 1366 × 768, 1440 × 900 and 1920 × 1080: both workspaces had no page/sidebar scrolling and all action buttons were inside the viewport. Narrow menus at 320/390 × 844 had no horizontal overflow. Screenshot comparisons verified rotation, pause and reduced motion; world-code changes updated the preview, with no browser shader/runtime errors. These checks are not yet a committed browser suite.

Run `npm test` and `npm run build`. In a browser check fresh/resumed pilot profiles, invalid/valid world codes, livery persistence, unaffordable/affordable/max upgrades, manual Escape/focus handling, flight pause/resume, credit banking, same-seed retry, and new-world selection. Inspect desktop and narrow menus, reduced-motion preview, shader errors and WebGL failure fallback. The current pass was checked in an isolated headless Chrome session at 1360 × 940, 390 × 844 and 320 × 740, including a narrow-HUD overlap check. These were separate checks, not a committed browser suite or a cross-browser accessibility certification.
