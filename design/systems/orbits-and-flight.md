# Orbits and Flight

> Rocket physics, orbits on rails, patched conics, spheres of influence.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | | | |
| Produces | | | |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### The predicted path across spheres of influence
KSP style, decided 2026-12-08. Numbers in [`../data/map.csv`](../data/map.csv).

- The predicted path shows up to **3 patches** ahead (for example Earth orbit → Moon flyby → back to Earth). Each patch is drawn in its own colour.
- **Encounter markers** where the path switches sphere of influence, with a countdown: "Moon encounter in 2 h 10 m", "Leave Moon SOI".
- Each patch shows its own **Ap and Pe**, with height. If the path hits a surface, an impact marker with a countdown ("Impact in 31 m").
- **Ghosts:** when a patch passes close to a body's orbital path (within 2× that body's sphere of influence), a ghost of the body is drawn where it will be at the moment the vessel is closest to that orbital path. With a real encounter, the ghost shows where the body will be on arrival. Without one, it shows by how much the vessel will miss, and whether it is early or late.
- All of this is worked out from orbit elements and universe time, so it costs nothing to keep correct while the game is closed.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
