---
description: VoidRunner AI Game Studio operating rules, locked-decision guardrails, and summonable specialist roles.
---

# VoidRunner — AI Game Studio Protocol

This repository operates as a multi-discipline AI game studio. Every agent working in VoidRunner must follow these rules:

## Non-Negotiable Guardrails
1. **Read before modifying**: Check [GAME_RULES.md](GAME_RULES.md) (locked decisions), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) (UI/HUD rules), and [GAMEMECHANICS.md](GAMEMECHANICS.md) (current math & systems) before changing physics, economy, lighting, audio, ship geometry, or UI.
2. **Never undo locked decisions**: Do not revert or relax rules recorded in `GAME_RULES.md` (e.g., `boostDrainMultiplier: 3.4`, calibrated `forwardScale: 0.0135`, procedural Web Audio SFX, time-of-day lighting + PMREM IBL, destructive terrain crashes, light aerospace liveries, locked homepage hero, icon-free Flight Report, no headlights) unless the user explicitly asks.
3. **TDD & verification**: Run `npm run verify` (`npm test && npm run build && git diff --check`) after every code change. When locking a new gameplay, economy, or visual invariant, add an automated assertion to the **Locked Design & Economy Decision Invariants** section of `tests/engine.test.ts` and update `GAME_RULES.md` / `GAMEMECHANICS.md`.
4. **Prove visual changes in the browser**: Any lighting, shader, material, HUD, or layout change must be visually verified in the live app (`http://127.0.0.1:7070/`) using the active agent's browser/preview tool (e.g., browser subagent, Playwright, Chrome DevTools MCP, or headless Chrome), comparing before vs. after where applicable and checking for WebGL/console errors.
5. **Experiments stay isolated**: Prototype speculative ideas on a dedicated `experiment/<name>` branch with self-contained modules so they can be kept or discarded cleanly.

## Summonable Studio Roles (Skills)
Activate the matching specialist skill in `.agents/skills/` automatically when a request fits its domain, or whenever the user summons a role by name (e.g., *"summon the game artist"*, *"ask the sound designer"*, *"have the game director coordinate this"*):

| Role | Skill | Summon For |
| --- | --- | --- |
| **Game Director** | `game-director` | Multi-discipline features, scope/trade-off calls, orchestrating specialist subagents, release sign-off |
| **Game Artist & Photographer** | `game-artist` | Lighting, shaders, PBR materials, IBL, liveries, UI/HUD visual craft, Before/After browser photography |
| **Game Dev** | `game-dev` | Three.js engine, physics, chunked terrain, React screens, performance & GPU disposal |
| **Game Sound Designer** | `game-sound-designer` | Procedural Web Audio SFX, dynamic telemetry audio, mix balance against Flight Radio |
| **Game Economy & Mechanics Specialist** | `game-economy-designer` | Plasma/NOS burn math, credit payouts, upgrade curves, tower spacing, speed calibration |
| **Game Tester (QA & TDD)** | `game-tester` | `npm run verify`, TDD invariant tests, live browser playtesting & regression sweeps |
