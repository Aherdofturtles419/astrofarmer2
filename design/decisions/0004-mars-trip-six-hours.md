# 0004: A Mars-equivalent trip takes about 6 real hours

**Date:** 2026-12-06
**Status:** accepted

## Context
There is no time warp, so the size of the solar system sets how long everything takes in real time. The handoff brief suggested about 6 hours to the Mars-equivalent; a later message mentioned hours to weeks. This record settles the anchor number.

## Decision
A Hohmann-style transfer from the home planet to its Mars-equivalent neighbour takes about 6 real hours. Every other scale number (orbit periods, planet sizes, travel times to farther planets and to other stars) is derived from this anchor in `foundations/scale-and-units.md`.

## Consequences
- The universe runs roughly 1,000× faster than reality, so planets must be small and dense (the handoff's estimate: low orbit about 15–20 minutes, home year about 8.5 hours, transfer windows about every 18 hours). These are starting estimates, to be checked in scale-and-units.
- Farther planets in the home system take longer (days), and other stars take weeks to months, so a session usually means checking on several trips already underway, not watching one.
- Launch windows to the neighbour come often enough to plan around in a day.

## Alternatives considered
- Hours to weeks for the neighbour planet: too slow for the early game, where the first interplanetary trip should fit inside one day.
