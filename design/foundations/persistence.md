# Persistence

> What gets saved, seeds vs. player changes, and save versioning.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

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
| Produces | galaxy seed | to `galaxy-generation` | data |
| Produces | saved clock and event queue | to `time-and-simulation` | data |
| Produces | saved vessels | to `orbits-and-flight` | data |
| Produces | saved astronaut | to `astronaut` | data |
| Produces | design library | to `vehicle-assembly` | data |
| Produces | saved game mode and creative settings | to `progression` | data |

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

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
