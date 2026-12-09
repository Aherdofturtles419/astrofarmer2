# Progression

> Research, unlocks, and the path from manual gathering to an interstellar industry.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | saved game mode and creative settings | from `persistence` | data |
| Consumes | change mode, creative settings | from `ui-mobile` | event |
| Produces | game mode: free parts, editor anywhere | to `vehicle-assembly` | data |
| Produces | creative settings: infinite fuel and power, auto-delete debris | to `orbits-and-flight` | data |
| Produces | whether pause, warp and skip are allowed | to `time-and-simulation` | data |
| Produces | game mode and creative settings to save | to `persistence` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Creative mode (milestone 1)
Gathered from decisions made across milestone 1:
- **Every part unlocked, no costs.** Parts carry a cost field that creative mode ignores (`../data/parts.csv`).
- **Fuel and electricity are used**, with an **infinite fuel and power** switch (`orbits-and-flight.md`).
- **Time tools:** pause, time warp (rails up to 1,000×, physics up to 4×) and time skip, which normal play doesn't have ([0001](../decisions/0001-no-time-warp.md), `../foundations/time-and-simulation.md`).
- **Debris tools:** delete all debris, and an auto-delete setting.
- **Recover any vessel anywhere** from the vessel list (`vehicle-assembly.md`).
- **Rocket editor from anywhere**, as well as in the VAB.
- **The astronaut can die** in a crash; a new astronaut appears at the VAB (`astronaut.md`).
- **The mode is stored in the save**, so later modes (survival) share the same code and check the mode where they differ.
- **A save slot can change mode** (☰ Menu), for development and testing. This will probably be revisited once survival exists, since switching would let survival progress be skipped.
- Creative mode deliberately skips pillar 4 ("Do it by hand first, then automate it"); that pillar applies to the later survival mode.


## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
