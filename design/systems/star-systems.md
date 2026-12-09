# Star Systems

> Stars, planets and moons within one system, and their orbits.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | sizes, gravity, spin and orbits of the Sun, Earth and Moon (data/bodies.csv) | from `scale-and-units` | data |
| Consumes | real and generated star systems, in the body format | from `galaxy-generation` | data |
| Consumes | universe time | from `time-and-simulation` | data |
| Produces | body descriptions | to `planets-and-terrain` | data |
| Produces | body positions, gravity (μ), spheres of influence; sunlight and eclipses | to `orbits-and-flight` | data |
| Produces | the Sun's direction and eclipses | to `climate-and-weather` | data |
| Produces | gravity; the Sun's direction | to `astronaut` | data |
| Produces | bodies and their orbits for the map | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Sunlight (decided 2026-12-08)
- **The Sun is the only light.** Every planet and moon has a lit day side and a dark night side; the line between them moves as the body spins. Rockets, trees, buildings and the astronaut are shaded from the Sun's real direction (the prototype's fixed "upper left" goes).
- **Night:** a dim blue night light, brighter when the Moon is up, so night stays playable (pillar 9, "Looks real, tuned for fun"). Vessel lights may come later with parts.
- **The Sun's look:** a white-yellow disc (4.9° wide from Earth) with a soft glow. Seen through air it turns orange and red near the horizon, coloured by the atmosphere's colour table (see `climate-and-weather.md`). From space: a white disc with a glow.
- **Eclipses:** when a body covers part of the Sun's disc, sunlight dims by the fraction covered. A total eclipse brings darkness in the daytime.
- **The Moon in Earth's sky** is drawn where it really is in its orbit, lit by the same rules, so its phases come out by themselves and it is visible in daytime too.

### The home system (the Solar System)
Hand-made and the same in every save, terrain included ([0011](../decisions/0011-real-neighbourhood-procedural-beyond.md)). Milestone 1 has the Sun, Earth and the Moon (`../data/bodies.csv`). The other real planets and main moons come later, at the same scale; at the real distance ratios the trips take from about 2.5 h (Mercury) to about 11 days (Neptune). It uses the same data format as generated systems.

Developer's requirement (2026-12-08): on planets with an atmosphere, sunrise and sunset colours are shown accurately in the sky, the air and the clouds. The method is not decided yet (milestone 1, section 6).

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
