# Galaxy Generation

> Procedural layout of star systems from the galaxy seed.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->
Not every world is worth going to. Many are barren or poor, which makes the galaxy feel huge and makes finding the good ones gameplay: probes and long-range sensors (see open-questions.md).

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | galaxy seed | from `persistence` | data |
| Produces | real and generated star systems, in the body format | to `star-systems` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
Only the galaxy seed. Stars, their systems and their planets are rebuilt from it. What the player changes (vessels, buildings) is saved by the systems that own it, tagged with its star id and body.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
Calculable for any moment. Stars don't move; planets follow fixed rails worked out from universe time.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Three zones
[0011](../decisions/0011-real-neighbourhood-procedural-beyond.md): the **Solar System** is hand-made; the **real neighbourhood** (stars near the Sun) comes from real star catalogues, with real names and known exoplanets, and missing data filled in by fixed generation; **beyond** that, everything is generated from the save's galaxy seed as below. The first two zones are the same in every save. Real 3D positions are flattened onto the galaxy's plane.

### Layout and generating on demand
- The galaxy is a flat 2D disc of stars at fixed spots, in the galaxy frame (see coordinates in [`../foundations/time-and-simulation.md`](../foundations/time-and-simulation.md)).
- The disc is split into a grid of **sectors**. A sector's stars are generated from (galaxy seed, sector x, sector y) only when something needs them, so the galaxy can hold millions of stars at no cost until visited.
- Each star has an id. Its system (planets, moons, their orbits and terrain settings) is generated from (galaxy seed, star id) when needed, in the same data format as the hand-made home system's [`../data/bodies.csv`](../data/bodies.csv).
- Each star system has a **system edge**, the star's sphere of influence, set to some multiple of its outermost planet's orbit. Beyond it is interstellar space.
- Not yet: sector size, star density, how far apart stars are (depends on interstellar travel speed, an open question; the developer expects closer than first examples), and the shape of the disc.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- How fast is interstellar travel? It sets the distance between stars. See [`../open-questions.md`](../open-questions.md).
- How big is the real neighbourhood, and where does generation take over?
- Star systems with two or three stars (common nearby, such as Alpha Centauri).

## Out of scope
