# Void Runner · Flight Division

The interface should feel like a well-made exploration instrument: calm, precise, and useful. The landscape provides spectacle; the surrounding product provides clarity. Low-poly terrain and aircraft remain deliberate stylistic choices. Distant celestial silhouettes can be smooth to communicate scale.

## Source of truth

- `src/styles/system.css`: semantic tokens, controls, layout, screen styles, responsive rules.
- `src/components/Interface.tsx`: shared Button, Metric, Brand, Modal, Controls, WorldArt, and preview error boundary.
- `src/components/ShipPreview.tsx`: responsive, disposable Three.js product preview with pointer and keyboard rotation.
- `src/App.tsx`: pilot / mission / hangar / flight / report state and persistence integration.
- `src/index.css`: imports only the new system. Older screen styles are not part of the active interface.

Use existing primitives and tokens for new screens. Do not revive legacy neon/glitch styling or introduce a separate combat UI theme.

## Foundations

| Token / category | Value | Role |
| --- | --- | --- |
| `--bg` | `#101416` | Page canvas |
| `--surface` / `--surface-raised` | `#181e21` / `#20272b` | Panels and controls |
| `--text` / `--muted` | `#eeefe9` / `#a0aaa9` | Primary and supporting text |
| `--accent` / `--on-accent` | `#bfcec1` / `#17221c` | Primary action and selected equipment |
| `--warning` / `--danger` | `#e1b782` / `#efaca0` | Flight warning and actionable error |
| `--focus` | `#c2dce5` | Keyboard focus ring |
| `--border` / `--control-border` | `#343e40` / `#64716d` | Panel dividers / visible control boundaries |
| Spacing | 4, 8, 12, 16, 20, 24, 32, 40, 48 px | Shared rhythm |
| Radius | 6 px controls / 10 px panels | Restrained, consistent corners |

System sans-serif avoids font downloads and rendering shifts. Use regular/medium-weight headings with tight tracking. Use monospace only for instrument values, codes, and small technical labels. Sentence case is the default; uppercase is reserved for eyebrows and metadata. Body copy is 14 px; secondary notes 12 px. Page headings scale from 32 to 46 px. Main controls have a minimum height of 44 px.

World colors belong in the scene and the destination illustration—not in changing button or text palettes. A volcanic planet must still feel like the same application as an ice planet.

## Components and interaction

- **Button:** primary for the next meaningful action; secondary for alternatives; quiet for navigation. Disabled upgrades explain the missing credits or maximum level in adjacent text. Avoid competing primary actions in one panel.
- **Panel:** one subject per card, 22–28 px content padding, 1 px border. Use a section heading, supporting copy, then details/actions. Do not nest decorative cards excessively.
- **Metric:** label, value, optional unit. Instrument values use tabular numerals. Do not display invented health, weapon, connectivity, or mission-completion statistics.
- **Form:** persistent visible label, useful placeholder, native submit semantics, explicit validation. World-code errors appear beside the field with `aria-invalid` and `aria-describedby`. Pilot access is a local profile, not remote authentication.
- **Modal:** native dialog for focus containment, Escape cancellation, and background inertness. Closing pause resumes; ending flight explicitly banks earned credits.
- **Livery:** named swatch buttons with `aria-pressed`; selection is indicated by both surface and border. Existing custom finishes and saved upgrades remain valid.
- **Aircraft preview:** pointer drag and focused arrow-key rotation; reduced-motion disables automatic rotation. If WebGL fails, finishes remain accessible via a fallback panel.
- **Flight HUD:** translucent instrument surfaces only near the edges, readable altitude/clearance/fuel, one heading marker, restrained warning region. Non-interactive overlays do not capture pointer input.

## Screen hierarchy

Pilot access → Mission → Flight → Report. Hangar and Flight manual are available from mission/report navigation. The report offers an explicit same-world retry or a new destination; it never silently changes the world behind a retry button.

Mission pairs destination identity with readiness and a reproducible world code. Hangar pairs the actual 3D craft with finishes and propulsion upgrades. Results explain the outcome, distance and credit transaction, followed by the next action. Returning from a flight must award credits only once.

## Responsive and accessibility rules

The workspace is capped at 1184 px. At 900 px, spacing compresses; below 680 px, columns stack and navigation becomes a full-width row. Menus were checked at 390 px and 320 px; flight still needs a keyboard (no touch-flight controls are implied).

Preserve visible focus, native buttons/inputs, meaningful labels, programmatic selection, and text explanations for unavailable actions. Do not announce rapidly changing instrument values continuously. Reduced-motion removes UI animation and automatic preview rotation, but is not a full reduced-camera-motion flight mode.

## Extension rules for combat

Keep propulsion, cosmetics, and future weapons as separate modules. A weapons panel should reuse the upgrade structure with real heat, fire rate, and projectile statistics once implemented. Extend the existing flight heading marker with hit feedback only when firing exists. Reserve amber for heat/warnings and use shape/text alongside color. Do not add fake locks, enemies, or weapon-ready labels now.

## Verification checklist

Run `npm test` and `npm run build`. In a browser check fresh/resumed pilot profiles, invalid/valid world codes, livery persistence, unaffordable/affordable/max upgrades, manual Escape/focus handling, flight pause/resume, credit banking, same-seed retry, and new-world selection. Inspect desktop and narrow menus, reduced-motion preview, shader errors and WebGL failure fallback. The current pass was checked in an isolated headless Chrome session at 1360 × 940, 390 × 844 and 320 × 740, including a narrow-HUD overlap check. These were separate checks, not a committed browser suite or a cross-browser accessibility certification.
