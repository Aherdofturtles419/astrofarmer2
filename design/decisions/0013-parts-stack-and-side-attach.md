# 0013: Parts attach in stacks and on the sides, with mirror symmetry

**Date:** 2026-12-08
**Status:** accepted

## Context
How parts join decides the whole rocket editor (milestone 1, section 9). The editor has to work with thumbs on a 360 px wide portrait screen, and designs should look like rockets. In 2D, the only symmetry is left/right.

## Decision
Parts join in two ways:
- **Stack:** stack parts have a top and a bottom attach point and snap into a column (capsule → tank → engine).
- **Side:** some parts attach to the side of a stack part (fins, landing legs, solar panels, reaction wheels, parachutes, and side boosters through a side decoupler). A side part can carry its own small stack, so side boosters are proper small rockets.

**Mirror symmetry** is on by default: a side part placed on the left gets a matching one on the right. It can be switched off to build something lopsided on purpose.

Stack parts come in **a few diameters** to start with, with adapter parts between sizes.

## Consequences
- The editor needs only two kinds of snapping (stack and side), which suits thumbs.
- Side boosters and asparagus-style staging are possible.
- Lopsided designs are allowed; the editor's centre-of-mass and thrust-line display warns about them (`systems/orbits-and-flight.md`).
- Every part needs attach points (top, bottom, sides) and, for stack parts, a diameter, in `data/parts.csv`.

## Alternatives considered
- Stack only: the simplest editor, but no side boosters, and fins, legs and panels would have to be built into stack parts.
- Free placement on a grid: most flexible, but fiddly on a phone and designs look less like rockets.
