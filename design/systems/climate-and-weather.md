# Climate and Weather

> Clouds, rain, storms, and long-term climate as it ties to the ecosystem.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** `src/world/clouds.ts`, `src/world/scattering.ts`, `src/render/skyView.ts`, `src/render/weather.ts` (step 8 of milestone 1; long-term climate not built)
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
Nothing. Clouds, rain and the sky colour tables all come from the seed, the settings and universe time.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
Calculable for any moment (built in step 8): clouds and weather are not saved; they are worked out from the seed **and universe time**. A cloud's place is its place at time 0 plus its drift speed × the time; whether it rains is decided per weather slot by hashing (cloud, slot number). So playing an hour, warping or skipping an hour give the same sky (tested in `src/world/clouds.test.ts`), and returning after days costs nothing.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Sky and sunset colours (decided 2026-12-08)
- **Real light scattering, precomputed.** When a save loads, each atmosphere gets a small colour table: the colour of the sky and of sunlight for every Sun angle and height. It is computed from the physics (Rayleigh scattering, and Mie scattering for haze and the glow around the Sun). Each frame only looks colours up, which keeps it fast on the phone.
- **Clouds** are no longer pre-painted with fixed light. Each cloud stores its shape and thickness, and is coloured when drawn with the table's sunlight colour (golden at sunset, grey-blue at night).
- Other planets' air gets its own colours from the same code (for example, blue sunsets on Mars). Each atmosphere's scattering settings are in [`../data/atmospheres.csv`](../data/atmospheres.csv) (Earth only so far).

Developer's requirement (2026-12-08): on planets with an atmosphere, sunrise and sunset colours are shown accurately in the sky, the air and the clouds. Decided by the spike [`../spikes/sky-colour-table.md`](../spikes/sky-colour-table.md): the precomputed table, about 0.6 ms a frame.

### Built in step 8 (2026-12-09)
- **The colour table** (`src/world/scattering.ts`): 48 heights × 128 Sun angles, worked out once when the game loads (about 50 ms). Gives the sky colour, the sunlight colour (white at noon, orange then red near the horizon) and the skylight. Built for a real-size Earth, with the game's 3 km of air mapped onto 66 km of real air, because 3 km of air cannot redden a sunset.
- **The sky** (`src/render/skyView.ts`) is looked up per 6 × 6-pixel cell each frame, with a glow round the Sun, and fades to stars as the air thins. The Sun's disc takes the sunlight colour, so it is orange and glows at sunset. Seen from orbit the air is a thin blue rim on the day side.
- **Clouds, ground, trees and the rocket** are lit by the table's sunlight and skylight through the light layer from step 7, so sunrise clouds are golden and night clouds grey-blue. The cloud pictures are still painted once with the Sun at one side, and mirrored when the Sun is on the other.
- **Deterministic clouds and rain** (`src/world/clouds.ts`): drift from the seed and universe time; each cloud's time is cut into weather slots of 28–48 s, and a slot is wet with chance 0.25; the cloud darkens and clears over 6 s. The first few hand-placed clouds stay dry for the opening minutes, so a new game matches the concept art.
- Atmospheres without scattering settings use a hand ramp (`SIMPLE_AIR` in `src/world/light.ts`).

### What the prototype already does
Built in milestone 0 (the one-planet prototype). Tuning values are in `src/config.ts` under the names given. Where a milestone 1 decision changes it, that is noted.

Code: `src/world/clouds.ts`, `cloudImage.ts`, `src/render/weather.ts`, `sky.ts`.

- **Clouds:** about 20 cumulus clouds made of round puffs, a few hand-placed so the first view matches the concept art. Low clouds drift one way and high ones the other, so they never cross.
- **Rain:** each cloud now and then turns into a rain cloud for a while, darkening over a few seconds, with rain shafts below it.
- **Cloud pictures** are painted in the background a few milliseconds per frame and reused, lit by marching towards a Sun at the upper left. *Step 8: lit at draw time from the table, mirrored to the Sun's real side.*
- **Sky:** a colour gradient by height from the concept art, fading into black space with stars and the Milky Way, which show through from about 58% of the way up. *Step 8: replaced by the scattering colour table.*
- ~~Not offline-safe:~~ *Step 8: clouds and weather are worked out from the seed and universe time; no more `Math.random()`.*

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes
- **Going back in time** (the debug clock, or a rewind later): clouds are worked out from the time, so they jump straight to the right place; a cloud that would be mid-fade starts its fade fresh.
- **Very low Sun:** the table runs to 26° below the horizon; below that the sky is night and only the night light is left.
- **Slow phones:** if the sky is too slow on the S23 (step 19), use bigger cells, then the hand ramp.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
