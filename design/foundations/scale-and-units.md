# Scale and Units

> Planet sizes, orbit periods, travel times, and the time-scale factor.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-07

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
Anchor: a Mars-equivalent transfer takes about 6 real hours ([0004](../decisions/0004-mars-trip-six-hours.md)). Derive everything else from that.

### Earth (home planet)
Numbers: [`../data/bodies.csv`](../data/bodies.csv), row `earth`.

The size is set by how the climb to orbit feels: **launch to low orbit should take about one minute.**

- Ascent time is roughly √(radius ÷ gravity) for a rocket with thrust-to-weight around 2, since after gravity and drag losses it gains about 1 g of useful speed. For 60 s, radius ÷ gravity ≈ 3,600.
- With the prototype's gravity of 7 m/s², that gives a 30 km radius. Orbital speed at the surface is √(g·R) ≈ 458 m/s.
- One low orbit takes about 6–7 times as long as the climb: about 8 minutes just above the atmosphere.
- The atmosphere is about 10% of the radius (similar in proportion to KSP's Kerbin), so about half the climb is in air and drag and fins matter.
- Δv to orbit is about 600 m/s. This is an estimate, to be checked in the simulation once the new size is in the code.
- The circumference is about 190 km, so walking around the planet isn't a realistic goal.

Earlier values: the prototype used 2.2 km, 7 m/s² and 380 m (a ~12 s climb and a 2.5 min orbit). The handoff estimated 15–20 minute orbits, which would mean a ~150–200 km planet and a ~2.5 minute climb. 0004 doesn't depend on either one.

Making rockets punchier (higher thrust-to-weight) shortens the climb without changing the planet; that is tuned in rocket parts, not here.
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
