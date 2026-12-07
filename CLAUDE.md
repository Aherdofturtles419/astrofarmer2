# AstroFarmer

A 2D portrait mobile game: Kerbal Space Program crossed with Factorio, in a procedurally generated galaxy that keeps running in real time while the game is closed. TypeScript + Canvas 2D + Vite, no engine.

- How to run, test and find things in the code: `README.md`.
- What the game is and why: `design/` (start at `design/README.md`).
- The original brief and concept art: `reference_material/`.

## The developer

Strong in Python, newer to TypeScript and web development. Explain changes in plain language next to the code, and compare to Python where it helps.

## Planning phase rules

The project is in a planning phase. Design docs come before code for anything new.

- **Before working on a system,** read `design/glossary.md`, `design/foundations/time-and-simulation.md`, and that system's doc in `design/systems/`. Use glossary terms exactly; if a new term is needed, add it to the glossary.
- **Every system doc keeps the template** described in `design/README.md`. Don't drop sections; write "none" or "not yet" instead.
- **Offline behavior is mandatory.** The game runs in real time while closed, with no time warp. Any mechanic you propose must say how it is computed when the player returns after hours or days away. If it can't, flag it.
- **Consumes / Produces tables are the source of truth** for how systems connect. When one changes, update `design/systems-map.md` in the same change.
- **Decisions:** never edit an accepted record in `design/decisions/`. Write a new numbered one (copy `0000-template.md`) and mark the old one "replaced by NNNN".
- **Numbers** (costs, rates, masses, recipes) go in `design/data/*.csv`, not in prose.
- **Open questions** that block work go in `design/open-questions.md`. Ask the developer rather than silently deciding something a pillar or foundation doc hasn't settled.
- **When a system is built,** set its doc's status to `built` and fill in its **Code** line with the `src/` path.

## Code rules

- Small, incremental steps; every change leaves the game playable.
- If an approach isn't working, restart that piece rather than piling on patches.
- Before calling a change done: `npm run check`, `npm test`, and `npm run shots` (look at the screenshots and the console errors).
- Tuning numbers live in `src/config.ts`.
- Simulation code (physics, production, ecosystem, autopilot, catch-up) must not touch the browser: no DOM, canvas or `window`. It must be able to run in Node, for tests and possibly on the server later (decision 0007).
- The world is deterministic: the same seed builds the same world. Use the seeded RNG and noise in `src/math/`, never `Math.random()` for world content.
