# Handoff: Phase E (saving and time away)

Written 2026-12-09 at the end of Phase D. Phase E is steps 13–14 of [the build order](../01-build-order.md).

## Read first
`CLAUDE.md`, `design/glossary.md`, `design/foundations/time-and-simulation.md` (vessel states, "Flying vessels nobody is watching", the catch-up step), then:
- `design/foundations/persistence.md` (still `draft`: its Offline behavior, Mobile UI and Edge cases sections are empty; fill them, and add the save-picker to `systems/ui-mobile.md`, before coding step 13).
- Decisions `0007-server-stores-saves-phone-simulates.md` and `0010-no-server-in-milestone-1.md` (no server in milestone 1: IndexedDB plus Export / Import).
- `design/systems/orbits-and-flight.md`, the "Built" notes for steps 9–12: what a vessel is now.

## What Phase D left in place
- **A vessel** is a `Rocket` (`src/physics/rocket.ts`) holding an `Assembly` (`src/vessel/assembly.ts`): a list of `LivePart`s, each a placed part (`PlacedPart` from `src/vessel/design.ts`: `def`, `index`, `parent`, `side`, `a`, `b0`, `b1`, `a0`, `a1`, `stage`) plus its live state (`fuel`, `lit`, `group`, `charge`, `output`, `chute`). `Assembly.refresh()` rebuilds every summed number (mass, centre of mass, contacts…) from the parts, so **save the parts, not the sums**.
- **A vessel's parts are not always a design.** Staging (`separate`) and breaking (`breakParts`) split an `Assembly` into pieces whose parts keep their original positions and `index`/`parent` links. So save each vessel's own part list (part id from `def.id`, the placement numbers and the live state), never just a design name. `new Assembly(parts)` rebuilds one (it works out the fuel groups itself).
- **The rest of a vessel's state** to save: `body` (by id), `x, y, vx, vy` (body frame, fixed against the stars), `angle`, `spin`, `throttle`, `sas`, `turn` (normally 0 on save), `nextStage`, `infiniteFuel`, `landed`, `touching`, `crashed`, `onRails`, `name` and `time` (the universe time its state belongs to: ahead of the clock while it is *finishing its flight*). On load, an on-rails vessel can restart its rails from `x, y, vx, vy` (`startRails` is private: add a small public "restore" that does this rather than saving `railStart`/`railTime`). Fields that are only caches or one-step scratch (`solar`, `solarAt`, `wheelDraw`, `powerFlow`, `airTime`, `contactImpact`, `sasTarget`) need not be saved; `sasTarget = null` just means HOLD takes the current direction.
- **Many vessels:** `Fleet` (`src/sim/fleet.ts`): `vessels`, `active`, and `pending` (vessels finishing their flight, whose `time` is ahead of universe time). `bringTo(v, time)` is the exact catch-up for landed and on-rails vessels; `finishFlight(v, time)` runs a flight to its end (on rails, landed or destroyed) and marks it pending. Pieces that break off during it are added and finished too.
- **The clock:** `UniverseClock` (`src/sim/clock.ts`): `offsetFrom(now())` is what to save; universe time = real time + offset on load. Paused and warp state are on it.
- **Electricity over a jump** (warp, skip, time away): `Rocket.chargeOverJump` averages sunlight over up to 48 moments, so a long absence costs the same as a short one. "Battery full" is not an event yet.
- **Determinism:** everything in the simulation is deterministic (no `Math.random()`; particles and effects only). The same save run forward the same way gives the same pieces, crashes and landings. Catch-up relies on this.
- **Game-level state** in `src/game.ts`: `design` (what RESET rolls out), `launched` and `liftoffTime` (the "T+" and LIFTOFF message), `infiniteFuel` (the creative switch), the camera zoom. The built-in designs are `BUILT_IN_DESIGNS` in `design.ts` until the design library exists (step 15).

## Step 13 (saving): where to start
- Write a pure, browser-free `serialize(world) → object` and `deserialize(object) → world` first (in `src/sim/` or a new `src/save/`), with a test that a vessel in each state (landed on the Moon, on rails, flying, pending, broken into pieces, with chutes open, half-drained battery) round-trips and then flies on exactly as the original does. Only then add IndexedDB, autosave and the slots, which are browser-only and belong outside the simulation code.
- Save format version 1 and the upgrade chain (`persistence.md`, "Save versions"). Keep the JSON plain: numbers, strings, arrays; part ids, not part objects; body ids, not bodies.
- Autosave every `autosave_interval` (`design/data/simulation.csv`), on `visibilitychange`/`pagehide`, and at key moments. The game already has the key moments as events: liftoff, staging (`fleet.stage`), touchdown, `broke`, fleet `destroyed`.

## Step 14 (event queue and catch-up): notes
- **What runs while away, by vessel state:** landed and on rails: `Rocket.jump` (exact, any length; it stops at the edge of the air or near an airless body's ground, after which the vessel is flying). Flying: `Fleet.finishFlight`, then the result waits as a scheduled event. Today `fleet.update` does this every frame; the event queue makes it a list of future moments instead.
- **The game loop gives time back** when it can't keep up (`time-and-simulation.md`, "Until catch-up exists"); step 14 replaces that with catch-up, and time skip becomes the same catch-up.
- **Speed:** a background flight is up to 7,200 s × 120 steps; one minute of falling takes a fraction of a second here. Measure a week of catch-up with several vessels (the build order's spike) before optimising anything.
- **Open question (not blocking):** a probe uses no power during warp, skip or time away, but its probe core drains at 1× (`orbits-and-flight.md`, open questions). Catch-up inherits this; decide with the developer whether survival should count the drain.

## Loose ends from Phase D
- **Breaking is generous:** each part that breaks slows the whole vessel by its full crash speed, so a capsule can survive a fall that strips everything else off (`orbits-and-flight.md`, edge cases). Tune with crash speeds if the developer finds it too kind.
- **A lander that loses a leg** usually topples onto its side and stays there, landed; nothing can stand it back up yet.
- **Water:** floating is just a level surface with less friction and twice the crash speed. No sinking, waves, drifting or splash effects; there is no "SPLASHDOWN" message (it says TOUCHDOWN). Only Earth's lakes have water (`Terrain.waterLevel`).
- **Parachutes:** drag ignores which way the vessel faces; canopies collapse (aren't drawn) once landed and can't be cut or repacked.
- **The Moon rocket's Δv readout** lists the parachute stage as a stage with 0 m/s (it has no engine); the STAGE button counts it.
- **Other vessels** are drawn in the world view but not on the map yet. The vessel list shows them.
- **Electricity** is shown for the whole vessel, not per stage.
- From Phases B and C (still open): no map panning by drag; the Moon's disc doesn't show its real maria; buildings are only tinted by the light; frame time in the headless browser is about 45 ms (no GPU), not yet checked on the S23.

## Checks
Run `npm run check`, `npm test` and `PHONE_BROWSER=/opt/pw-browsers/chromium npm run shots`, then look at the screenshots. `node scripts/shots.mjs name …` runs only the named shots.

The debug helpers on `window.__game.debug` set up a scene: `at(t)` (universe time and a fresh prototype on the pad), `orbit()`, `moonTransfer()`, `landOnMoon()`, `crash()`, `drop(name, body, height, speed)` (e.g. `drop('Lander', 'moon', 2, 15)`), `rollOut(name)`, `stage()`, `chutes()`, `sas(mode)`, `setCharge(ec)`, `switchTo(n)`, `vessels()`, `advance(seconds)`, `zoom(z)`, `state()`. For step 13, a shot (or a controls check) that saves, reloads the page and finds the same vessels is worth adding; for step 14, one that skips a day and finds a dropped stage gone and an orbiting vessel moved on.
