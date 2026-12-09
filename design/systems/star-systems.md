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

### Built in milestone 1 so far
Step 4 of [the build order](../milestones/01-build-order.md), 2026-12-09.

- **On rails:** `src/world/system.ts` (`StarSystem`, `Body`): each body's place round its parent from universe time (Kepler's equation), its sphere of influence, its spin (Earth once an hour; the Moon tidally locked, with its near side facing Earth) and its air. `src/world/home.ts` builds the home system with Earth's terrain. Every orbit goes clockwise, the way Earth spins.
- **Start positions** (in `../data/bodies.csv`): a new game opens at sunrise at the launch site (the Sun 4.6° above the eastern horizon) with the Moon high in the western sky; it sets about 20 minutes later. Both start at their closest point (periapsis).
- **The Moon in Earth's sky** (and Earth in the Moon's): in 2D the Moon is far off screen whenever the camera is near the ground, so it is drawn on a sky backdrop, like the stars: in its real direction from the camera (straight up at the top of the screen, the horizons at the sides) and at its real apparent size scaled to the screen (`SKY_SCALE`), hidden once it sets. Seen from the Moon's near side, Earth hangs overhead. As the camera zooms out the backdrop fades and the bodies are drawn as discs at their real places (`src/render/bodies.ts`). Phases and lighting come in step 7; the Sun is a plain pale disc until then.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
