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
| Consumes | universe time | from `time-and-simulation` | data |
| Consumes | the Sun's direction and eclipses | from `star-systems` | data |
| Consumes | atmosphere settings | from `planets-and-terrain` | data |
| Produces | sky and sunlight colours | to `planets-and-terrain` | data |
| Produces | sunlight colour for drawing vessels | to `orbits-and-flight` | data |
| Produces | sunlight colour for drawing the astronaut | to `astronaut` | data |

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

### What the prototype already does
Built in milestone 0 (the one-planet prototype). Tuning values are in `src/config.ts` under the names given. Where a milestone 1 decision changes it, that is noted.

Code: `src/world/clouds.ts`, `cloudImage.ts`, `src/render/weather.ts`, `sky.ts`.

- **Clouds:** about 20 cumulus clouds made of round puffs, a few hand-placed so the first view matches the concept art. Low clouds drift one way and high ones the other, so they never cross.
- **Rain:** each cloud now and then turns into a rain cloud for a while, darkening over a few seconds, with rain shafts below it.
- **Cloud pictures** are painted in the background a few milliseconds per frame and reused, lit by marching towards a Sun fixed at the upper left. *Milestone 1: clouds are coloured at draw time from the sky colour table, with the Sun in its real place.*
- **Sky:** a colour gradient by height from the concept art, fading into black space with stars and the Milky Way, which show through from about 58% of the way up. *Milestone 1: replaced by the scattering colour table.*
- **Not offline-safe yet:** clouds move frame by frame, and their weather timers use `Math.random()`, which breaks the rule that the world is deterministic. *Milestone 1: clouds and weather are worked out from the seed and universe time.*

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
