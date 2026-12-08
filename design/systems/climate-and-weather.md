# Climate and Weather

> Clouds, rain, storms, and long-term climate as it ties to the ecosystem.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** —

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
Calculable for any moment: clouds and weather are not saved, so they must be worked out from the seed **and universe time**, not drifted along only while the game is open. Otherwise they would jump when the player returns. (The prototype's clouds drift frame by frame; this needs changing.)

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Sky and sunset colours (decided 2026-12-08)
- **Real light scattering, precomputed.** When a save loads, each atmosphere gets a small colour table: the colour of the sky and of sunlight for every Sun angle and height. It is computed from the physics (Rayleigh scattering, and Mie scattering for haze and the glow around the Sun). Each frame only looks colours up, which keeps it fast on the phone.
- **Clouds** are no longer pre-painted with fixed light. Each cloud stores its shape and thickness, and is coloured when drawn with the table's sunlight colour (golden at sunset, grey-blue at night).
- Other planets' air gets its own colours from the same code (for example, blue sunsets on Mars). Each atmosphere will need scattering settings in `../data/bodies.csv`; their exact form is not decided yet.

Developer's requirement (2026-12-08): on planets with an atmosphere, sunrise and sunset colours are shown accurately in the sky, the air and the clouds. The method is not decided yet (milestone 1, section 6).

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
