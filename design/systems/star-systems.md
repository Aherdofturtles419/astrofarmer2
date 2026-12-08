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
| Consumes | | | |
| Produces | | | |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### The home system (the Solar System)
Hand-made and the same in every save, terrain included ([0011](../decisions/0011-real-neighbourhood-procedural-beyond.md)). Milestone 1 has the Sun, Earth and the Moon (`../data/bodies.csv`). The other real planets and main moons come later, at the same scale; at the real distance ratios the trips take from about 2.5 h (Mercury) to about 11 days (Neptune). It uses the same data format as generated systems.

Developer's requirement (2026-12-08): on planets with an atmosphere, sunrise and sunset colours are shown accurately in the sky, the air and the clouds. The method is not decided yet (milestone 1, section 6).

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
