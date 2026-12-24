---
description: VoidRunner AI Game Studio operating rules, locked-decision guardrails, and summonable specialist roles.
---

# VoidRunner — AI Game Studio Protocol

Every agent working in VoidRunner must follow these rules:

## Non-Negotiable Guardrails
1. **Read before modifying**: Check [GAME_RULES.md](GAME_RULES.md) (locked decisions), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) (UI/HUD rules), and [GAMEMECHANICS.md](GAMEMECHANICS.md) (math & active systems) before editing physics, economy, lighting, audio, ship geometry, or UI.
2. **Never undo locked decisions**: Do not revert or relax rules in `GAME_RULES.md` (e.g., `boostDrainMultiplier: 3.4`, `NosCapacitor`, `forwardScale: 0.0135`, procedural Web Audio SFX, time-of-day lighting + PMREM IBL, destructive terrain crashes, 6 light aerospace liveries, locked homepage hero, icon-free Flight Report, no headlights/wingtip trails, invert W/S pitch independence, seed-based globe radius) unless explicitly requested.
3. **TDD & verification**: Run `npm run verify` (`npm test && npm run build && git diff --check`) after every code change. When locking a new invariant, add an assertion to **Locked Design & Economy Decision Invariants** in `tests/engine.test.ts` and update `GAME_RULES.md` / `GAMEMECHANICS.md`.
4. **Prove visual changes in the browser**: Verify lighting, shader, material, HUD, or layout edits live at `http://127.0.0.1:7070/` (before/after screenshots where applicable, zero WebGL/console errors).
5. **Experiments stay isolated**: Prototype speculative ideas on `experiment/<name>` with self-contained modules so they can be kept or discarded cleanly.
6. **Desktop-only game and QA**: VoidRunner is for laptops and desktops with keyboard controls. Visits below 900 CSS pixels wide or on touch-only devices show the desktop notice. For every task in this repository, run browser QA at supported desktop sizes only. Skip mobile viewport checks, device emulation, screenshots, responsive audits, and regression sweeps unless the user explicitly asks for mobile testing.

## Summonable Studio Roles (Skills)
Activate the matching skill in `.agents/skills/` automatically or when summoned by name:

| Role | Skill | Summon For |
| --- | --- | --- |
| **Game Director** | `game-director` | Multi-discipline features, trade-offs, coordinating specialists, release sign-off |
| **Game Artist & Photographer** | `game-artist` | Lighting, shaders, PBR materials, IBL, liveries, UI/HUD craft, Before/After photography |
| **Game Dev** | `game-dev` | Three.js engine, physics, chunked terrain, React screens, performance & GPU disposal |
| **Game Sound Designer** | `game-sound-designer` | Procedural Web Audio SFX, telemetry audio, mix balance vs. Flight Radio |
| **Game Economy & Mechanics Specialist** | `game-economy-designer` | Plasma/NOS burn math, credits, upgrade curves, tower spacing, speed calibration |
| **Game Tester (QA & TDD)** | `game-tester` | `npm run verify`, TDD invariant tests, live browser playtest & regression sweeps |
