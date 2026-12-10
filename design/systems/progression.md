# Progression

> Research, unlocks, and the path from manual gathering to an interstellar industry.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-10

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->
In survival mode, better parts and machines are earned by settling ever farther, stranger places: the Moon, another planet, another star, a black hole ([0015](../decisions/0015-progression-through-colonies.md)). Each tier is a colony that has to be reached by rocket, built by robots and kept supplied, so the rocket game and the factory game both feed progress, and the progress stays in the world as colonies the player can see. Creative mode skips all of this.

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | saved game mode and creative settings | from `persistence` | data |
| Consumes | change mode, creative settings | from `ui-mobile` | event |
| Consumes | tier reached | from `colonies` | event |
| Produces | game mode: free parts, editor anywhere | to `vehicle-assembly` | data |
| Produces | creative settings: infinite fuel and power, auto-delete debris | to `orbits-and-flight` | data |
| Produces | whether pause, warp and skip are allowed | to `time-and-simulation` | data |
| Produces | game mode and creative settings to save | to `persistence` | data |
| Produces | game mode and creative settings, to show in the ☰ menu | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
- `mode`: the game mode of the slot. Only `creative` exists in milestone 1.
- `creative`: the creative settings, `infiniteFuel` (infinite fuel and power) and `autoDeleteDebris` (save format 5, `../foundations/persistence.md`). Infinite fuel and power is also kept on each vessel.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
Settings, not a simulation: nothing changes while the game is closed. They shape the catch-up: infinite fuel and power is on each vessel, so a background flight burns no fuel; with auto-delete debris on, debris that ended up outside the physics bubble during the catch-up is deleted at the next frame. Debris touches nothing, so deleting it afterwards gives the same world as deleting it the moment it left the bubble.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Creative mode (milestone 1)
Gathered from decisions made across milestone 1:
- **Every part unlocked, no costs.** Parts carry a cost field that creative mode ignores (`../data/parts.csv`).
- **Fuel and electricity are used**, with an **infinite fuel and power** switch (`orbits-and-flight.md`).
- **Time tools:** pause, time warp (rails up to 1,000×, physics up to 4×) and time skip, which normal play doesn't have ([0001](../decisions/0001-no-time-warp.md), `../foundations/time-and-simulation.md`).
- **Debris tools:** delete all debris, and an auto-delete setting: debris is deleted as soon as it is outside the physics bubble of the active vessel (2.5 km), so a dropped stage is seen falling away and then is gone. *Built (step 18).*
- **Recover any vessel anywhere** from the vessel list (`vehicle-assembly.md`).
- **Rocket editor from anywhere**, as well as in the VAB.
- **The astronaut can die** in a crash; a new astronaut appears at the VAB (`astronaut.md`).
- **The mode is stored in the save**, so later modes (survival) share the same code and check the mode where they differ.
- **A save slot can change mode** (☰ Menu), for development and testing. This will probably be revisited once survival exists, since switching would let survival progress be skipped.
- Creative mode deliberately skips pillar 4 ("Do it by hand first, then automate it"); that pillar applies to the later survival mode.

### Survival mode (draft, from 0015)
- **Tiers come from colonies** (`colonies.md`, [`../data/colony-tiers.csv`](../data/colony-tiers.csv)). A tier unlocks when a colony at a place of that tier is stable at or above the tier's population.
- **Unlocks are for the whole save and permanent.** A colony that later shrinks loses output, not unlocks.
- **Unlocked does not mean free.** Every part and building costs materials to make (no money); the tier only makes the recipe available. Where it can be made depends on the factories built (`production.md`).
- **The order is set by distance and strangeness:** each tier needs a farther flight than the last, so every tier is also a rocket and logistics challenge.
- Pillar 4 still holds: the first colony is prepared by one robot the player controls by hand ([0014](../decisions/0014-robots-prepare-worlds-for-colonists.md)); automation comes after.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
*Built (step 18, `src/ui/menu.ts`):* the ☰ menu's CREATIVE SETTINGS section has an ON / OFF switch for each setting (infinite fuel and power, auto-delete debris), and its MODE section shows CREATIVE, with SURVIVAL greyed out until survival exists (`ui-mobile.md`, "☰ Menu").

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- What switching a slot from creative to survival (and back) does to what it already has: parts unlocked, vessels built for free, time skipped. Not needed until survival exists; the switch is shown greyed out until then.

## Out of scope
