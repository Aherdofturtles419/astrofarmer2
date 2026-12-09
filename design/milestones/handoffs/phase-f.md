# Handoff: Phase F (building and the astronaut)

Written 2026-12-09 at the end of Phase E. Phase F is steps 15–17 of [the build order](../01-build-order.md): the rocket editor, the astronaut, maneuver nodes.

## Read first
`CLAUDE.md`, `design/glossary.md`, `design/foundations/time-and-simulation.md` (vessel states, the catch-up step and its "Built" notes for step 14), `design/foundations/persistence.md` (what a save holds, "Built in milestone 1 so far"), then the doc of the step: `systems/vehicle-assembly.md` (15), `systems/astronaut.md` (16), `systems/orbits-and-flight.md` (17), and `systems/ui-mobile.md` for each screen.

## What Phase E left in place
- **The save format** (`src/save/format.ts`, browser-free): `writeSave(world, realTime)` / `readSave(data, system, realTime)`. A `World` is `{ seed, clock, fleet, infiniteFuel, game }`; `Game.world` builds one and `Game.loadWorld(world, awaySeconds)` plays one. Format version 1 (`SAVE_VERSION`); `UPGRADES` is empty. Each vessel is its own part list plus its state (`writeVessel` / `readVessel`); `Rocket.memory` and `Rocket.restoreRails()` are the two public hooks that make a reloaded flight carry on exactly.
- **Adding to a save:** anything new that keeps running or matters on reopening (the astronaut, maneuver nodes, the design library's link) needs a place in the format. Either bump to version 2 with an upgrade in `UPGRADES` that fills the new field for old saves, or add it as optional with a default in `readSave`. Prefer the upgrade: it is what the chain is for, and `format.test.ts` shows how to test one. Extend the round-trip tests in `format.test.ts` for each new kind of state.
- **Save slots** (`src/slots.ts`): opens the last slot (or a new "Game 1"), autosaves every 30 s, on hide/close, and when `Game` sets `saveSoon` (key moments; add "rocket design saved" when the library exists). Storage is `src/platform/saveStore.ts` (IndexedDB, two object stores: `slots` and `meta`). **The design library** (step 15) is meant to live outside the slots, in the same database with its own format version (`persistence.md`, "The design library"): add an object store for it (bump `DB_VERSION` in `saveStore.ts`; `onupgradeneeded` creates missing stores).
- **The save-picker** (`src/ui/savePicker.ts`) is opened by the ☰ button. Step 18 turns ☰ into the full menu (settings, creative settings), with save slots as one entry.
- **The event queue and catch-up** (`src/sim/events.ts`, `Fleet.queue`, `Fleet.catchUp(to)`): the queue holds `flightEnds` events (a pending vessel is exactly one with an event). Catch-up treats the active vessel like an unwatched one up to `to`. `Game.catchUpBy(seconds)` runs it for time skip and time away; time away is a frame gap over `AWAY_GAP` (2 s). Debug helpers are wrapped so the time they take isn't counted as time away.
- **Step 16 (the astronaut) and catch-up:** an astronaut on a surface is "landed" in the same sense (angle + height, turning with the body), so it needs no events; one inside a vessel goes with it. Decide with the developer what happens to an astronaut on EVA while the game is closed (stands still on the ground, as a landed vessel does, is the simple answer).
- **Step 17 (maneuver nodes) and catch-up:** a node is saved with its vessel. "Burn due" becomes an event for notifications later, but nothing burns by itself in milestone 1: a node in the past is simply passed.

## Decisions made in Phase E (in the docs, no decision record needed)
- **Time skip is the full catch-up** (`time-and-simulation.md`): it no longer stops at the edge of the air; a vessel skipped into the air carries on into it as a flight. Still allowed only while the active vessel could warp on rails.
- **The active vessel during catch-up** carries on with its throttle as it was, rotate buttons let go, engines off after 10 minutes, as the docs already said for a closed game.
- **Slow frames vs time away:** a gap over 2 s between frames is time away (catch-up); a frame with more than 64 physics steps due still gives the leftover back to the clock.
- **"Battery full" isn't an event:** the charge just caps at capacity during a jump. It becomes one when something depends on its moment.
- **Every slot uses `WORLD_SEED`** in milestone 1; the seed is saved for later.

## Loose ends
- **Two tabs on one slot:** both save, the last write wins (`persistence.md`, edge cases).
- **Export / Import** use a file download and a file picker; not yet tried on the S23's Chrome (step 19).
- **A burning rocket that ends its flight out of fuel** reopens with the throttle still up (it was left that way); fine, but the HUD shows 100% with 0% fuel.
- **The probe-drain question** from Phase D is still open (`orbits-and-flight.md`, open questions): catch-up uses no power during jumps.
- From Phase D (still open): breaking is generous; a toppled lander can't be stood up; water has no sinking or splash; the Moon rocket's Δv readout lists the parachute stage; other vessels aren't on the map; electricity isn't per stage.
- From Phases B and C (still open): no map panning by drag; the Moon's disc doesn't show its real maria; buildings are only tinted by the light; frame time in the headless browser is about 45–50 ms (no GPU), not yet checked on the S23.
- `npm run shots`'s keyboard check "D turns right" runs in real time, so it depends on the headless browser's frame rate; it now holds D for 1 s (was 0.7 s), which passed reliably here. If it fails again, look at the frame time before the controls.

## Checks
Run `npm run check`, `npm test` and `PHONE_BROWSER=/opt/pw-browsers/chromium npm run shots`, then look at the screenshots. `node scripts/shots.mjs name …` runs only the named shots (`saves` runs the save/reload/slots check). Don't edit files under `src/` while the shots run: the dev server reloads the page and the run fails.

Debug helpers on `window.__game.debug`, new in Phase E: `away(seconds)` (pretend the game was closed that long), `rows()` (the vessel list as text). `window.__game.slots.save()` saves now and returns a promise.
