# Rocket Parts

> The parts catalog: what each part does and what it costs.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Produces | part definitions (data/parts.csv) | to `vehicle-assembly` | data |
| Produces | part numbers: mass, thrust, fuel, electricity, crash speed, drawing | to `orbits-and-flight` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### The starting parts (decided 2026-12-08)
28 parts, all in [`../data/parts.csv`](../data/parts.csv): crew capsule, probe core, short and long fuel tanks in each diameter, launch engines in each diameter, small and medium vacuum engines, stack decouplers in each diameter, a side decoupler, two adapters, nose cones in each diameter, fins, landing legs, parachute, reaction wheel, battery and solar panel.

- **Every number is a placeholder, tuned for fun not realism** (pillar 9), to be changed after play testing. For scale: a capsule on two long medium tanks with a medium launch engine has about 930 m/s of Δv and a thrust-to-weight ratio of about 1.4, enough for orbit (~600 m/s) but not the Moon without staging.
- Each part has size, mass empty and full, attach points, crash speed and a **cost** (empty for now; creative mode ignores it, survival will use it). The `stats` column holds part-specific values: thrust and exhaust speeds for engines, electricity for batteries, panels and wheels, tear speed for parachutes.
- Electricity is counted in **EC** (electric charge units).
- **Crew:** only the crew capsule holds the astronaut (one seat). A vessel without crew is flown through a probe core, which needs electricity. With neither, it is debris.

### How parts are drawn (decided 2026-12-08)
- **Drawn in code**, not as images: each part type has a drawing function that takes its diameter and length, so every size comes out right and all parts share one style.
- **The prototype's house style** (`src/render/rocketDraw.ts`, matching the concept art): white bodies with black roll-pattern bands, dark metal engine bells with flame and glow, a silver-grey capsule, dark fins.
- **Lit by the real Sun:** each part is shaded across its width from the Sun's direction and tinted by the atmosphere's sunlight colour (orange at sunset), as a cheap gradient recomputed as the Sun moves (`systems/star-systems.md`).
- Thin seams between parts, so a stack reads as separate parts but still as one rocket.
- **A paint colour per design:** the player picks the body colour (white by default) and an accent colour for bands, from a short list. Saved with the rocket design, and helps tell vessels apart on the map and in the vessel list.

### How parts attach (decided 2026-12-08)
[0013](../decisions/0013-parts-stack-and-side-attach.md): stack parts snap into a column through top and bottom attach points; side parts (fins, legs, solar panels, reaction wheels, parachutes, side boosters through a side decoupler) attach to the sides of stack parts. Mirror symmetry (left/right) is on by default. Stack parts come in three diameters to start with (small 1.5 m, medium 3 m, large 5 m; placeholders in [`../data/sizes.csv`](../data/sizes.csv)), with adapters between them.


## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
