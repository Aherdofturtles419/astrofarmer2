# Handoff: Phase G (finishing)

Written 2026-12-09 at the end of Phase F. Phase G is steps 18–19 of [the build order](../01-build-order.md): screens, menu and camera polish, then the S23 pass and tuning. After it, milestone 1 is `built`.

## Read first
`CLAUDE.md`, `design/glossary.md`, `design/foundations/time-and-simulation.md`, `design/systems/ui-mobile.md` (the whole screen plan; each section says what is built so far), `design/data/performance.csv` (the budgets step 19 checks), then the "Built" notes of `systems/vehicle-assembly.md`, `systems/astronaut.md` and `systems/orbits-and-flight.md` (step 17) for what Phase F added.

## What Phase F left in place
- **The rocket editor** (step 15): the model is browser-free in `src/vessel/editor.ts` (placing, snapping, mirror, undo and redo) and `src/vessel/staging.ts` (automatic order, warnings); the screens are `src/ui/editorScreen.ts` and `src/ui/designLibrary.ts`. BUILD (B) opens the design open last. The library lives in IndexedDB outside the slots (`src/designs.ts`, `designs` store, its own `DESIGN_VERSION` 1), with Export / Import of `.rocket.json` files. Launch puts the design on the pad (one vessel on the pad at a time; `vehicle-assembly.md` says what happens when it is taken).
- **The astronaut** (step 16): movement in `src/sim/astronaut.ts` (browser-free, tested), drawing in `src/render/astronautDraw.ts`. `Game.crew` is `{ astronaut, inside, walking, accent }`. While walking, the game's `body` is the astronaut's body, the flight UI is hidden (`#phone.walking` in `style.css`) and the walk buttons and green context button (ENTER VAB, BOARD, GET OUT) show. The vessel list has an astronaut row. A crash with the astronaut aboard kills them; the next astronaut (a new name) waits by the VAB. **A new game opens on foot by the VAB, close up:** the pad isn't in view, which step 18's camera work should look at.
- **Maneuver nodes** (step 17): model and plan in `src/physics/nodes.ts` (browser-free, tested). A node keeps the state it was planned to reach (`target`), recomputed only when it is edited (`retargetFrom` in `game.ts`), so the dashed plan holds still while the player burns. The game's `legs` is the planned path, one list of patches per leg; `viewPaths` is what is drawn. Handles and nodes are drawn in `src/render/overlay.ts` (`drawNodes`, `nodeHandles`), input goes through `Controls.press / drag / release` into `Game.pressNode / dragNode`. SAS NODE is `Rocket.nodeAngle`. The node panel is `#node-panel`, filled by `Hud.setNode`.
- **Save format 4** (`src/save/format.ts`): 2 added paint and the reset design, 3 the astronaut, 4 nodes. Each has an upgrade in `UPGRADES` and a test in `format.test.ts`.
- **The ☰ button** still opens only the save-picker. Step 18 makes it the full menu (settings, creative settings with infinite fuel and power, the mode switch), with save slots as one entry. `INFINITE_FUEL_AND_POWER` and `debug.infiniteFuel()` are the only way to set infinite fuel today.
- **Camera:** `MAX_ZOOM` is 60 (so the astronaut is about 100 px tall); the camera follows `focusPoint` (the astronaut on foot, else the vessel). There is no auto-zoom in flight and no animation between world view and map yet: both are step 18.

## Decisions made in Phase F (in the docs, no decision record needed)
- **Staging is changed by tap-then-tap**, not long-press drag: tap a part's chip, then the stage to move it to (`vehicle-assembly.md`). To try on the S23.
- **On foot while the game is closed, the astronaut stands still** where they were (as a landed vessel does); speeds aren't saved. Inside a vessel they go with it.
- **Crew capsules still fly without the astronaut aboard**, as before step 16, so RESET, the debug helpers and old saves keep working (`astronaut.md`, "Built"). Whether an uncrewed capsule should be flyable is for milestone 2 or the developer.
- **Launch boards the astronaut** when they are on foot on Earth and the design has a capsule; otherwise the rocket goes up uncrewed.
- **A node keeps its planned state**: what is left to burn is the target velocity minus the ship's velocity at the node moment (traced back for a passed node), so a burn started early still lands on the plan. Done at 0.5 m/s left, or on an overshoot while thrusting.
- **Node handles are pulled, not dragged to a value:** the Δv changes at a rate that grows with how far the handle is held out (`NODE_DV_RATE`, KSP's feel). To tune on the S23.
- **Nodes never fire on their own** in milestone 1; a missed node stays as a plan until deleted.

## Loose ends
- **The node handle rate and size** (46 px out, 20 px to grab, 4 m/s per second at 40 px) are untried on a real thumb (step 19). Handles can sit on top of Ap / Pe labels when a node is placed near them.
- **The node panel** sits under the status, over the world; on the map it can cover a high orbit's top. Step 18 may want it lower or smaller.
- **Burn time** ignores the fuel burnt during the burn (it uses the current mass), so long burns read a little long.
- **A new game opens close on the astronaut**, with the pad out of view (above).
- **The astronaut row** in the vessel list is always first; with many vessels a filter may help.
- **Staging is tap-then-tap** (above).
- **`npm run shots`'s walking check** now waits for the walk buttons to show before pressing them: in a full run they could still be hidden for a frame after the editor closed.
- From Phase E (still open): two tabs on one slot (last write wins); Export / Import not yet tried on the S23's Chrome; a rocket that ends its flight out of fuel reopens with the throttle up; the probe-drain question.
- From Phases B–D (still open): breaking is generous; a toppled lander can't be stood up; water has no sinking or splash; other vessels aren't on the map; no map panning by drag; the Moon's disc doesn't show its real maria; buildings are only tinted by the light.
- **Frame time** in the headless browser is about 50–55 ms (software drawing, no GPU), up a little with the astronaut and nodes. Not yet measured on the S23: that is step 19's first job.

## Checks
Run `npm run check`, `npm test` and `PHONE_BROWSER=/opt/pw-browsers/chromium npm run shots`, then look at the screenshots. `node scripts/shots.mjs name …` runs only the named shots or input sections (`controls`, `saves`, `editor`, `walking`, `nodes`). A shot can report a number with `console.info` inside the page; the script prints it (the node shots print the planned and flown Ap). Don't edit files under `src/` while the shots run: the dev server reloads the page and the run fails.

Debug helpers on `window.__game.debug`, new in Phase F: `walk(s, body)` (on foot at arc s), `walkFor(seconds, dir, run, jump)`, `action()` (the context button), `astronaut()` (where they are); `node(seconds, prograde, radial)` (a node that far ahead), `nodes()` (the nodes, what is left, the plan's Ap and Pe, whether it meets a moon), `pointAtNode()` (turn to the node at once). `window.__game.designs` is the design library.
