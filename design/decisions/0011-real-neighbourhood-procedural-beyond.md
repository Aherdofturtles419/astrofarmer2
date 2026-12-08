# 0011: The Solar System is hand-made, nearby stars are real, the rest is generated

**Date:** 2026-12-08
**Status:** accepted

## Context
Milestone 1 (section 6) asks whether the home system is hand-made or generated from the seed. The home system's numbers are already tuned by hand (`data/bodies.csv`: the 1-minute climb, the 30-minute Moon trip, the 6-hour Mars trip), and the launch site is hand-drawn. Beyond the home system, the developer wants the stars near the Sun to be the real ones, with their real names and known exoplanets.

## Decision
The galaxy has three zones:
1. **The Solar System** is hand-made: the Sun, the real planets and their main moons, at the game's scale. It is the same in every save, terrain included.
2. **The real neighbourhood:** stars near the Sun are placed from real star catalogues, with real names and their known exoplanets. It is the same in every save. Where real data is missing (a planet's radius, terrain, atmosphere, moons), it is filled in by fixed generation, also the same in every save.
3. **Beyond:** the rest of the galaxy is generated from each save's galaxy seed, in sectors (`systems/galaxy-generation.md`).

All three zones use the same data format, so the game's code treats a hand-made, real or generated system the same way.

## Consequences
- Milestone 1 only needs the Sun, Earth and the Moon from zone 1, but their numbers must leave room for the other planets at the same scale. At the real distance ratios, the trip to Mercury takes about 2.5 h, Venus 3.4 h, Mars 6 h, Jupiter about 1 day, Saturn about 2 days, Uranus about 6 days and Neptune about 11 days.
- Planet sizes, masses and the Sun's size cannot all keep real ratios at this scale (for example, the Sun at Earth's size ratio would almost reach Earth's orbit). The rules for the other planets are an open question.
- Real star positions are 3D; the game's galaxy is a flat disc. They are flattened onto the galaxy's plane, which changes some distances. Real stars' relative positions are kept; the overall distance between stars is still open (interstellar travel speed).
- Many nearby stars are binary or triple (Alpha Centauri is triple). Star systems with more than one star need their own design.
- The size of the real neighbourhood is open.
- The galaxy seed only changes zone 3, so two saves share the same Solar System and neighbourhood.

## Alternatives considered
- The whole galaxy generated, including the home system: more variety, but a generator would have to reproduce the tuned home system anyway, and the start could not be designed.
- A hand-made home system with only generated stars around it: simpler data, but loses the appeal of flying to real, named stars and exoplanets.
