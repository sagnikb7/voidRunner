# TODO

Legend: **FEATURE** = new gameplay · **ATD** = attend to / polish · **TEST** = needs testing

## HIGH priority

- **FEATURE** — Hull damage system (e.g. cosmic mines) to give the hull bar meaning.
  Health is currently never reduced; the HUD hull bar is hidden until this lands.
- **FEATURE** — Auto-regenerate plasma while flying in eco mode; regen rate scales with upgrades.
- **FEATURE** — Show gameplay hints on first login; let the player open help later.
- **ATD** — Investigate screen shake when over-speeding.
- **ATD** — Slight gap in the ship 3D model at the fuselage ↔ wing junction.
- **ATD** — Use flaps while banking (3D model + ship-control interaction changes).

## LOW priority

- **ATD** — Re-enable the HULL INTEGRITY HUD bar + alerts once hull damage exists
  (currently hidden in `App.tsx`; engine still emits `health`/`maxHealth`).
- **ATD** — Plasma recharger cone should shimmer/animate more.
- **ATD** — Fix text alignment on the 3rd (right) HUD block.
- **TEST** — `Spaceship.glb` model.
- **TEST** — Plasma-shooter concept.
