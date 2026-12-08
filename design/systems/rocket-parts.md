# Rocket Parts

> The parts catalog: what each part does and what it costs.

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
### How parts attach (decided 2026-12-08)
[0013](../decisions/0013-parts-stack-and-side-attach.md): stack parts snap into a column through top and bottom attach points; side parts (fins, legs, solar panels, reaction wheels, parachutes, side boosters through a side decoupler) attach to the sides of stack parts. Mirror symmetry (left/right) is on by default. Stack parts come in three diameters to start with (small 1.5 m, medium 3 m, large 5 m; placeholders in [`../data/sizes.csv`](../data/sizes.csv)), with adapters between them.


## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
