# Persistence

> What gets saved, seeds vs. player changes, and save versioning.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->
The world keeps running while the game is closed, so closing it must never lose anything: the player puts the phone away mid-orbit and finds the orbit carried on when they come back. Several save slots let them keep separate universes (a serious one and a test bed), each running in real time. Export / Import keeps a backup and moves a game between the desktop and the phone.

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | device storage (IndexedDB) | from `platform` | data |
| Consumes | clock and event queue to save | from `time-and-simulation` | data |
| Consumes | game mode and creative settings to save | from `progression` | data |
| Consumes | design library to save | from `vehicle-assembly` | data |
| Consumes | astronaut to save (name, position) | from `astronaut` | data |
| Consumes | vessels to save (parts, state, controls, nodes) | from `orbits-and-flight` | data |
| Consumes | switch save slot, export, import | from `ui-mobile` | event |
| Consumes | colonies to save | from `colonies` | data |
| Produces | galaxy seed | to `galaxy-generation` | data |
| Produces | saved clock and event queue | to `time-and-simulation` | data |
| Produces | saved vessels | to `orbits-and-flight` | data |
| Produces | saved astronaut | to `astronaut` | data |
| Produces | design library | to `vehicle-assembly` | data |
| Produces | saved game mode and creative settings | to `progression` | data |
| Produces | saved colonies | to `colonies` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
**Saved:**
- Save format version.
- Galaxy seed and game mode (creative in milestone 1).
- Clock: universe time, real time at saving, and the paused flag (`foundations/time-and-simulation.md`).
- The astronaut: their name, and their surface position on a body or which vessel they are inside.
- Every vessel: its parts (with fuel left and which stages are used up), its state and position (landed angle and height, orbit elements, or the full physics state if flying), and its controls (throttle, SAS).
- The event queue.
- Every vessel's own parts and paint (copied from its design at launch, so later design changes don't touch it).
- Creative-mode settings: infinite fuel and power, auto-delete debris.
- Each vessel's stored electricity (part of its parts' state).
- Each vessel's maneuver nodes.

**Not saved:** anything rebuilt from the seed and universe time: terrain, plants, clouds and weather, stars and planets, and predicted paths.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
Persistence doesn't change anything while the game is closed; it holds what catch-up starts from. A save is the world at one moment: universe time, the real time of saving, and every vessel's state, with the event queue for the vessels finishing their flight. On load, universe time = saved universe time + (now − saved real time) (unless paused), and the catch-up step (`time-and-simulation.md`) runs from the saved universe time to that. A slot that isn't loaded works the same way, however long it waits: loading it catches it up from its last save.

**What the last save misses:** whatever happened between the last save and the game being killed (at most one autosave interval, and normally nothing, since the game also saves when it goes to the background). That time is not lost: the world simply carries on from the last save, as if the player had closed the game then.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Where saves live (milestone 1)
No server in milestone 1 ([0010](../decisions/0010-no-server-in-milestone-1.md)). The save is a versioned JSON file kept in the browser's storage (IndexedDB) on the device. **Export** and **Import** buttons write it to a file and read it back, for backups and for moving saves between the desktop and the phone. The same file is uploaded once the server exists ([0007](../decisions/0007-server-stores-saves-phone-simulates.md)).

### The design library
Rocket designs (with their paint colours) are stored **outside the save slots**, in one design library shared by all slots, in the same device storage. It has its own format version, and Export / Import works on single designs (`systems/vehicle-assembly.md`).

### Save slots
Several named save slots, picked from a save-picker screen. Each slot is its own universe, with its own seed and epoch. **A slot that isn't loaded keeps running in real time:** when it is loaded, catch-up runs from its last save to now, as for any return. Creative mode's pause is per slot. Export / Import works on one slot at a time.

### When it saves
- Every 30 seconds while playing (`autosave_interval` in [`../data/simulation.csv`](../data/simulation.csv)).
- On leaving: when the app goes to the background, or the page is closed or hidden.
- On key moments: launch, staging, landing, a vessel destroyed, a rocket design saved, switching slots.

### Save versions
Every save carries a format version number. Each format change comes with an upgrade function from the old version to the new one (v1 → v2). Loading an old save runs every upgrade in order, like database migrations (Django or Alembic in Python), so old saves keep working.

### Built in milestone 1 so far
Step 13 (2026-12-09):

- **The format** (`src/save/format.ts`, browser-free): `writeSave(world, realTime)` and `readSave(data, system, realTime)`, plain JSON. Format version 1 holds: the seed and mode; the clock (universe time, real time at saving, paused); creative settings (infinite fuel and power); every vessel; which one is active; the event queue (each event names its vessel by its place in the list); and a few game notes (the design RESET rolls out, launched, liftoff time, the zoom).
- **A vessel** is saved as its own part list (part id, placement, fuel, lit, charge, parachute state) plus its body id, universe time, position and velocity in the body's frame, angle, spin, controls (throttle, turn, SAS) and state flags. Not a design name: staging and breaking leave vessels that match no design. Sums (mass, centre of mass, contacts) are rebuilt from the parts. A few numbers of step-to-step memory are kept too (time since touching the ground, SAS's hold direction, the last solar reading), so a flying vessel carries on exactly as it would have; a vessel on rails restarts its rails from its position and velocity, which is the same orbit to rounding. Tests save a vessel in each state (landed on the Moon, mid-ascent, on rails, pending, a leg just snapped, pieces broken off, parachutes half open with a half-drained battery) and check the copy flies on the same.
- **Upgrades:** `UPGRADES` and `upgradeSave`, which runs them in order and refuses a save from a newer game.
- **Storage** (`src/platform/saveStore.ts`): IndexedDB, one record per slot (id, name, when created and saved, universe time, the save) and the id of the slot played last. Without IndexedDB, slots live in memory for the session and the save-picker says so.
- **Slots** (`src/slots.ts`): the game opens straight into the slot played last, caught up to now, or a new "Game 1". Autosave every `autosave_interval` (30 s real time), when the page is hidden or closed, and at key moments (liftoff, staging, touchdown, parts breaking, a crash, a vessel destroyed, switching slots, a catch-up). Step 15 adds "rocket design saved".
- **Galaxy seed:** every slot uses `WORLD_SEED` in milestone 1 (there is one star system); the seed is saved so later milestones can give slots their own.

Step 15 (2026-12-09):

- **Format version 2:** each vessel saves its paint (the colours of the design it was built from), and the game notes keep the whole design RESET rolls out instead of a built-in design's name (so it doesn't depend on the design library). The upgrade from version 1 gives old vessels the prototype's paint and looks the design up by name among the built-in ones (the prototype if not found); a test upgrades a version-1 save.
- **The design library** (`src/designs.ts`, format in `src/vessel/designFile.ts`): a third IndexedDB store, `designs` (database version 2), one record per design (id, when last changed, the design format version, the design). Its own format version (`DESIGN_VERSION` 1, with `DESIGN_UPGRADES` like the slots'); a design that can't be read is skipped with a warning. The first time, the built-in designs (prototype, Moon rocket, probe, lander) are put in it. The design open last is remembered in `meta`. Designs save half a second after each change, and that is also a key moment for the slot's save. Export writes `<name>.rocket.json` (`{ kind: "astrofarmer-design", version, design }`); Import checks it (every part known, the parts lay out) and adds it under a free name.

Step 16 (2026-12-09):

- **Format version 3:** the astronaut (`SavedAstronaut`): name and serial, the vessel they are inside (its place in the list) or the body, arc position and height where they stand, whether the player is walking them, and the stripe colour. Speeds aren't saved: on loading, an astronaut on foot stands on the ground where they were. The upgrade from version 2 puts the first astronaut aboard the active vessel (someone was flying it). Tests: the astronaut comes back aboard the same vessel, or on foot on the Moon mid-jump (standing, walking, same place), and a version-2 save upgrades.

Step 17 (2026-12-09):

- **Format version 4:** each vessel saves its maneuver nodes (time, prograde and radial Δv, the body's id and the planned state just after the burn), so a plan comes back exactly as it was. The upgrade from version 3 gives every vessel an empty list. Tests: nodes come back on the same vessel, and a version-3 save upgrades.

Step 18 (2026-12-09):

- **Format version 5:** the creative settings gain **auto-delete debris** (`creative.autoDeleteDebris`), and the game notes' `zoom` changes meaning: it is the world view's zoom (CSS pixels per metre) once the player has pinched, or `null` while the camera zooms by itself (it was a factor on top of the automatic zoom). The upgrade from version 4 turns auto-delete off and sets the zoom to `null`. Tests: a version-4 save upgrades; the settings and a pinched zoom come back.
- **Device settings** are not in any slot: "Show frame time" (☰ › THIS DEVICE) is kept in the browser's localStorage (`src/platform/deviceSettings.ts`), shared by every slot on the device and not exported with a save.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
- **Opening the game** goes straight into the slot played last (no screen in between). After time away, a message says how long ("AWAY 3 h 12 m") and how many vessels were destroyed meanwhile.
- **The save-picker** opens from the ☰ menu's SAVE SLOTS (☰ under VESSELS, or Esc on the keyboard; since step 18 the ☰ button opens the whole menu first). It lists every slot, most recently saved first: its name, universe time and when it was saved, with PLAY, RENAME, EXPORT and DELETE. The slot being played says PLAYING and can't be deleted; DELETE asks again ("SURE?") before it deletes. Under the list: NEW GAME, IMPORT and CLOSE, and a line saying saves stay on this device (or that this browser won't keep them).
- **Export** downloads the slot as `<name>.json`; **Import** picks a file, checks it loads (running any upgrades), and adds it as a new slot. Importing never overwrites a slot.
- *Built (step 13, `src/ui/savePicker.ts`).*

## Edge cases and failure modes
- **The game is killed without warning** (dead battery, the OS closing it): the last save stands; the world carries on from it. At most `autosave_interval` of play is lost, and usually nothing, because going to the background saves first.
- **Saving fails** (storage full, private browsing): a "SAVE FAILED" message once, and the game keeps running. EXPORT still works.
- **No IndexedDB** (some private modes): slots are kept in memory for the session; the save-picker says the browser won't keep them.
- **A save from a newer version of the game:** refused, with a message; the slot is left untouched.
- **A save that can't be read** (damaged, or an import of the wrong file): a message, and nothing changes. On opening, a last slot that can't be read is skipped and a new game started; the old slot stays in the list.
- **The phone's clock went backwards since the save:** nothing to catch up; universe time never runs backwards.
- **Two tabs playing the same slot:** both save to it, and the last save wins. Accepted for milestone 1 (one player, one device at a time).
- **A crash in the seconds before saving:** the save holds the wreck; on loading it the game rolls out a new rocket as usual.
- **Vessel and part data change during development:** old saves get an upgrade, or can simply be thrown away (build order, "Risks").

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- Not blocking: should two tabs on the same slot be stopped (a lock), rather than the last save winning?

## Out of scope
- Cloud saves and syncing (they come with the server, 0007).
- Undoing to an older save of the same slot: each slot keeps only its latest save.
