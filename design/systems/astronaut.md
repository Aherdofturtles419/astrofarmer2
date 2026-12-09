# Astronaut

> The player character: EVA, walking, manual gathering, inventory.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | saved astronaut | from `persistence` | data |
| Consumes | gravity; the Sun's direction | from `star-systems` | data |
| Consumes | ground height and slope, water | from `planets-and-terrain` | data |
| Consumes | sunlight colour for drawing the astronaut | from `climate-and-weather` | data |
| Consumes | astronaut put by the VAB when their vessel is recovered | from `vehicle-assembly` | event |
| Consumes | vessel landed (can get out); vessel destroyed with the astronaut inside | from `orbits-and-flight` | event |
| Consumes | walking controls | from `ui-mobile` | data |
| Produces | enter the VAB | to `vehicle-assembly` | event |
| Produces | board a vessel; get out | to `orbits-and-flight` | event |
| Produces | astronaut to save (name, position) | to `persistence` | data |
| Produces | astronaut position; context buttons | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Astronauts and spawning (decided 2026-12-09)
- The game will have **several astronauts, like KSP**, each a named person. The building to hire and manage them (an astronaut complex) is not in milestone 1.
- **In milestone 1, one astronaut exists at a time.** A new game starts with one astronaut next to the VAB at sunrise, with the Moon up and the pad in view.
- **Danger:** the astronaut dies if the vessel they are in is destroyed (a crash). There is no fall damage from walking or jumping.
- **When the astronaut dies,** a new astronaut (a new person, with a new name) appears next to the VAB on Earth.
- **Stranded astronauts** (for example on the Moon with a wrecked rocket) are not handled in milestone 1; rescue comes later.

### Look (decided 2026-12-09)
Drawn in code in the rocket's and launch site's style: a white suit, a dark reflective visor, a small backpack, and a stripe in the accent colour of the design they last flew. A simple walk cycle (swinging arms and legs), plus jump and fall poses. Lit by the Sun like the parts. When zoomed out, a marker shows where they are.

### Walking (decided 2026-12-09)
Numbers are placeholders in [`../data/astronaut.csv`](../data/astronaut.csv); height 1.8 m in [`../data/sizes.csv`](../data/sizes.csv).
- Walk and run on the round surface; "up" always points away from the body's centre.
- Jumps, and a steepest walkable slope (steeper ground and the astronaut slides back).
- **Buildings don't block the astronaut:** the astronaut is drawn on a layer in front of buildings and walks past them. Entering a building (such as the VAB) is a button shown while standing in front of it.
- **Deep water does block:** the astronaut stops at the shore. Swimming may come later.

### Getting in and out (decided 2026-12-09)
- **Only while the vessel is landed** on a body. No getting out in flight or in space.
- **Getting out:** the astronaut appears on the ground at the base of the vessel.
- **Getting in:** standing near the base of a landed crewed vessel shows a board button; the astronaut disappears into it. No ladders, tower arms or climbing animation in milestone 1.
- **EVA in space** (floating outside a vessel, jetpack) is not in milestone 1.

### Low gravity (decided 2026-12-09)
Movement comes from physics, not per-body rules, so it works on any body:
- Jumps use the same push everywhere, so a ~1 m hop on Earth is a ~6 m hop on the Moon and lasts about six times longer.
- Speeding up, braking and turning are limited by grip × local gravity, so low gravity feels floaty and slippery, and Apollo-style bunny hops come naturally.


## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
