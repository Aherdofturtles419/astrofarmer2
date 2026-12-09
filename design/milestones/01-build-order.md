# Milestone 1: Build order

The order to build [milestone 1](01-foundation.md) in. Each step is small enough to finish on its own and **leaves the game playable**, so every step ends with something to try on the phone.

The order follows dependencies: the world's scale and clock first, because everything else stands on them; then the Sun and Moon, so the trip exists; then light; then vessels made of parts; then saving and time away, once the vessel model is stable; then the editor and the astronaut; then polish.

**Every step ends with:** `npm run check`, `npm test` and `npm run shots` passing (screenshots looked at, no console errors); the docs it touches updated (a system doc's status is set to `built` and its **Code** line filled in only when the whole system is done); and its box ticked here.

**Every phase ends with a handoff:** a short note for the next phase in [`handoffs/`](handoffs/) (`phase-X.md`, named after the phase it is for): what is built and where, what the next phase starts from, decisions made along the way, loose ends, and the files to read first. A fresh session should be able to start the next phase from it plus the docs.

**Simulation code stays browser-free** (decision 0007): physics, orbits, the clock, catch-up, parts and the astronaut's movement must run in Node, so they can be tested and later run on a server. The prototype already keeps `src/physics/`, `src/world/` and `src/math/` free of the browser; new simulation code goes alongside them, never in `src/render/` or `src/ui/`.

---

## Phase A: the world at its new scale

- [x] **1. The body format, and Earth at 30 km.** *Done 2026-12-09: about 61 s to orbit, Δv about 680 m/s (before Earth spins), terrain builds in about 0.25 s in Node, so no need to build it in pieces yet.*
  One typed description per body, in the five groups of `systems/planets-and-terrain.md`, filled from `data/bodies.csv`. Earth becomes 30 km, 7 m/s², 3 km of air. Re-tune what the size change breaks: terrain feature sizes, the launch site's flattening, cloud heights, the camera's zoom range, and the prototype rocket's thrust so the climb to orbit takes about a minute.
  *Risk:* the terrain table goes from 55,000 to about 750,000 heights. If building it all at start is too slow or too big, generate it in pieces as the camera needs them.
  *Try it:* launch to orbit in about a minute; orbit in about 8 minutes.

- [x] **2. The universe clock, and creative time tools.** *Done 2026-12-09 (`src/sim/clock.ts`). Until step 14, time skip stops at the edge of the air instead of running catch-up.*
  Universe time as real time plus an offset, read through one `now()`. Pause, on-rails warp (up to 1,000×), physics warp (up to 4×) and time skip, with the KSP-style limits. A small time bar on screen.
  *Try it:* coast in orbit at 1,000×; pause; skip an hour.

- [x] **3. Earth spins.** *Done 2026-12-09: Δv to orbit about 630 m/s east, 727 m/s west. Physics in the space frame, drawing in the surface frame (`src/world/arc.ts`).*
  The surface frame turns once an hour. The launch site, the landed rocket and the ground ride along; the air turns with the ground, so drag is measured against moving air.
  *Try it:* watch the launch site turn under the sky from orbit; launching east needs less Δv than west.

## Phase B: the Sun, the Moon and the map

- [x] **4. Nested coordinates, and the Sun and Moon on rails.** *Done 2026-12-09 (`src/world/system.ts`, `src/physics/soi.ts`): a new game opens at sunrise with the Moon high in the west; a Hohmann transfer from a 3.6 km orbit reaches the Moon's sphere in 22–30 minutes; warp and skip follow the path through a flyby exactly. The galaxy level waits for a second star.*
  The galaxy → star system → body → surface levels (`foundations/time-and-simulation.md`), drawing relative to the camera. The Sun fixed; Earth and the Moon on elliptical rails worked out from universe time. The Moon as a plain sphere with gravity. Vessels switch spheres of influence (patched conics).
  *Try it:* the Moon visible in the sky, moving; a rocket thrown hard enough falls into the Moon's gravity.

- [x] **5. The map.** *Done 2026-12-09 (`src/render/mapView.ts`, `src/physics/ghosts.ts`): pinch from one orbit out to the whole system, tap a body to centre on it; patches with encounter, exit and impact markers; ghosts for encounters and near misses. A test flies the first Moon trip: burn until the encounter shows, coast, capture. Dragging to pan is not in yet.*
  The diagram view: bodies as discs, fixed orientation, pinch zoom out to the whole system, tap to focus. The predicted path with up to 3 patches, encounter and impact markers, and ghosts.
  *Try it:* **the first Moon trip**, with the prototype rocket (no fuel limit yet): aim using the ghost, enter the Moon's sphere of influence, crash or orbit.

- [x] **6. The Moon's surface.** *Done 2026-12-09 (`src/world/moonTerrain.ts`, `src/render/moonGround.ts`): seed 1969, maria over 30% (one big one on the near side), highlands and mountains up to 600 m, power-law craters from 5 m to 2 km; a test hops and lands on a flat mare.*
  Craters of every size, flat dark maria, light highlands and mountains, the grey crust, from a fixed seed. No air, plants or weather.
  *Try it:* land the prototype rocket in a mare.

- [x] **Handoff:** [`handoffs/phase-c.md`](handoffs/phase-c.md) for Phase C.

## Phase C: light

- [x] **7. Sunlight.** *Done 2026-12-09 (`src/world/sunlight.ts`, `src/world/light.ts`, `src/render/light.ts`): day and night from the Sun's real direction, sunrise as the disc crosses the horizon, phases, solar eclipses (total near the Moon's closest point, with a corona) and red lunar eclipses; the world drawn on a layer multiplied by the light; the rocket, trees and clouds lit from the Sun's side. Every full and new Moon is an eclipse somewhere, since the game is flat.*
  The Sun's disc (213 km); day and night sides on every body; vessels shaded from the Sun's real direction; a dim blue night light, brighter under the Moon; Moon phases; eclipses dimming the light.
  *Try it:* a night launch; watch an eclipse with time warp.

- [x] **8. Sky colours and deterministic weather.** *Done 2026-12-09 (`src/world/scattering.ts`, `src/render/skyView.ts`, `src/world/clouds.ts`; spike [`spikes/sky-colour-table.md`](../spikes/sky-colour-table.md)): a real scattering table, built once at load (50 ms), colours the sky, the Sun and the light (0.6 ms a frame in the browser here; to confirm on the S23 in step 19); clouds and rain worked out from the seed and universe time.*
  *Spike first* (`spikes/`): can a precomputed scattering colour table run at 60 fps on the S23? Then: the sky, the Sun's disc and the air coloured from the table; clouds coloured at draw time; clouds and rain worked out from the seed and universe time (removing `Math.random()` from `src/world/clouds.ts`).
  *Try it:* a red sunset with golden clouds; skip an hour and the clouds are where they should be.

- [x] **Handoff:** [`handoffs/phase-d.md`](handoffs/phase-d.md) for Phase D.

## Phase D: vessels made of parts

- [x] **9. Parts and fuel.** *Done 2026-12-09 (`src/vessel/`; parts copied from the CSV by `npm run parts`): parts kept at their real sizes (the developer's choice), so the prototype is now a 17.5 m capsule-tanks-engine design with thrust-to-weight 1.4 and about 1,000 m/s of Δv; it reaches orbit with about 320 m/s left, short of a Moon landing. The camera's ground view and the launch tower follow the vessel's size.*
  Part definitions from `data/parts.csv`. A vessel's mass, centre of mass and inertia come from its parts and change as fuel drains. Engines with thrust and exhaust speed. The prototype rocket rebuilt as a fixed design made of parts. Infinite fuel and power switch. Fuel and Δv readouts.
  *Try it:* run out of fuel; see that orbit is reachable but the Moon isn't, without staging.

- [x] **10. Staging and many vessels.** *Done 2026-12-09 (`src/sim/fleet.ts`, staging in `src/physics/rocket.ts`, `src/ui/vesselList.ts`): a two-stage Moon rocket joins the prototype as a built-in design (ROLL OUT in the vessel list). Other vessels are drawn in the world view but not yet on the map.*
  The stage list and hold-to-stage button; decouplers splitting vessels; the physics bubble; unwatched flying vessels finishing their flight at once; debris; the vessel list with switch, recover and delete all debris.
  *Try it:* a two-stage flight; watch the first stage fall; switch to it.

- [x] **11. Turning from parts, and electricity.** *Done 2026-12-09 (`Rocket.updateSpin` and `updatePower` in `src/physics/rocket.ts`, numbers in `src/vessel/assembly.ts`): big rockets now turn slowly in space on their capsule's wheel. The probe core's battery and drain were tuned so a probe without a battery part runs flat in one low-orbit night. A third built-in design, the Probe.*
  Reaction wheels, fins and gimbaled engines; off-centre thrust spinning the vessel. Electricity: built-in and part batteries, solar panels (sunlight only), engine alternators; probes losing control when empty. SAS modes (hold, prograde, retrograde; node comes in step 17).
  *Try it:* a probe running flat on the night side.

- [x] **12. Breaking, legs and parachutes.**
  Parts breaking one at a time at their own crash speeds, pieces becoming vessels. Landing legs. Parachutes that tear if opened too fast. Landing in water.
  *Try it:* snap a leg on a hard Moon landing; parachute into a lake.

- [x] **Handoff:** write `handoffs/phase-e.md` for Phase E.

## Phase E: saving and time away

- [x] **13. Saving.** *Done 2026-12-09 (`src/save/format.ts`, `src/platform/saveStore.ts`, `src/slots.ts`, `src/ui/savePicker.ts`): each vessel saved as its own parts and state; a test saves a vessel in every state and checks the copy flies on the same. The game opens straight into the last slot; ☰ opens the save-picker.*
  Save format version 1 (`foundations/persistence.md`) in IndexedDB; autosave every 30 s, on leaving and at key moments; version upgrades; named save slots and the save-picker; Export / Import.
  *Try it:* close the game mid-orbit and reopen it; two slots running side by side.

- [x] **14. The event queue and catch-up.** *Done 2026-12-09 (`src/sim/events.ts`, `Fleet.catchUp` in `src/sim/fleet.ts`): a week away with 9 vessels catches up in about 0.3 s here (to confirm on the S23 in step 19). Time away is noticed as a gap of more than 2 s between frames; time skip is the same catch-up. "Battery full" isn't an event yet (nothing needs its moment).*
  The catch-up step from `foundations/time-and-simulation.md`: the event queue, `advance(from, to)`, background flight results as events (with the 10-minute limit), solar charging while away. Time skip runs the same catch-up.
  *Spike or test:* a week of catch-up in under 2 s on the S23.
  *Try it:* close the game with a rocket burning; reopen to find where it ended up.

- [x] **Handoff:** [`handoffs/phase-f.md`](handoffs/phase-f.md) for Phase F.

## Phase F: building and the astronaut

- [x] **15. The rocket editor.**
  The editor layout on the phone: part tray, drag to add, snap and mirror, long-press to move, undo and redo, the centre-of-mass and thrust overlay, readouts. The staging panel with automatic order and warnings. Paint colours. The design library (shared by all slots, autosaved, Export / Import). Launch to the pad, one vessel on the pad, recover.
  *Try it:* build a three-stage Moon rocket from scratch.
  *Done 2026-12-09: model in `src/vessel/editor.ts` and `staging.ts` (tested in Node), screens in `src/ui/editorScreen.ts` and `designLibrary.ts`, library in IndexedDB (`src/designs.ts`), save format 2. Staging is changed by tap-then-tap instead of long-press drag (to try on the S23).*

- [x] **16. The astronaut.**
  Walking, running and jumping on a round surface, low-gravity movement from physics, drawn in front of buildings, the look and walk cycle, the marker when zoomed out. Enter the VAB; board and get out of landed vessels; death in a crash, and a new astronaut at the VAB.
  *Try it:* **the milestone's goal**: walk to the VAB, build a rocket, fly to the Moon, land, get out and hop around.
  *Done 2026-12-09: movement in `src/sim/astronaut.ts` (tested in Node: about 1 m jumps on Earth, over five times higher and longer on the Moon), drawing in `src/render/astronautDraw.ts`, walking mode, boarding and death in `src/game.ts`, save format 3. On foot while closed, the astronaut stands still. A new game opens on foot by the VAB, close up (the pad isn't in view: for step 18). Crew capsules still fly without the astronaut aboard.*

- [x] **17. Maneuver nodes.**
  Tap the path to place a node, prograde and radial handles, Δv, burn time and countdown, several nodes in a row, the point-at-node SAS mode.
  *Try it:* plan the Moon transfer with a node instead of by eye.
  *Done 2026-12-09: model and plan in `src/physics/nodes.ts` (tested in Node: Hohmann chains, early and late burns, a Moon encounter found by sliding a node), drawing in `src/render/overlay.ts`, input and SAS NODE in `src/game.ts`, save format 4. A node keeps the state it was planned to reach, so the plan holds still while burning. Handles are pulled (rate grows with distance) rather than dragged to a value: to try on the S23.*

- [x] **Handoff:** [`handoffs/phase-g.md`](handoffs/phase-g.md) for Phase G.

## Phase G: finishing

- [x] **18. Screens, menu and camera polish.**
  All screens and buttons from `systems/ui-mobile.md`, the ☰ menu with creative settings and the mode switch, gentle auto-zoom in flight, the zoom animation between world view and map, desktop keyboard keys.
  *Done 2026-12-09: the ☰ menu in `src/ui/menu.ts` (save slots, creative settings with auto-delete debris, the mode, and "Show frame time" for step 19), save format 5. Auto-zoom also follows speed, and a pinch takes over until the next vessel. Every vessel and the astronaut are icons on the map, with tap and SWITCH TO; one finger pans the map. A new game opens on a wide shot of the VAB and pad. [ and ] switch vessel; the STAGE button names what the next stage fires. The mode switch shows SURVIVAL greyed out, since survival doesn't exist yet. The world-to-map zoom animation was already there (step 5).*

- [ ] **19. The S23 pass and tuning.**
  Check the budgets in `data/performance.csv` on the real phone (60 fps, catch-up time). Play-test and tune the placeholder numbers (parts, engines, walking). Then set milestone 1 to `built`.

- [ ] **Handoff:** write `handoffs/milestone-2.md`: what milestone 1 left in place for milestone 2.

---

## Risks to watch

| Risk | Where | What to do |
|---|---|---|
| Terrain at 30 km is too big or slow to build at start | Step 1 | Build it in pieces as the camera needs them |
| Sky scattering too slow on the phone | Step 8 | Spike first; fall back to a hand-tuned colour ramp by Sun angle |
| Catch-up too slow for a week away | Step 14 | Measure early; keep everything that can be on rails on rails |
| The rocket editor is fiddly with thumbs | Step 15 | Try it on the S23 early, with a rough version before the polish |
| Vessel and part data keep changing after saving exists | Steps 13 onward | Save version upgrades; during development, old saves can simply be thrown away |
