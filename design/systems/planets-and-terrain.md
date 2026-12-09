# Planets and Terrain

> Terrain, biomes, atmospheres and surface generation per body.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | body descriptions | from `star-systems` | data |
| Consumes | sky and sunlight colours | from `climate-and-weather` | data |
| Produces | ground height and slope, water, air density | to `orbits-and-flight` | data |
| Produces | ground height and slope, water | to `astronaut` | data |
| Produces | atmosphere settings | to `climate-and-weather` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### How a body is described (decided 2026-12-08)
Every body (hand-made, real or generated) uses one format, so code never cares where a body came from. In code it is one typed description per body; the design CSVs (`../data/bodies.csv`, `../data/terrain.csv`) stay the human-readable source of the numbers. A generator for other stars only has to produce the same type.

| Group | Fields |
|---|---|
| **Orbit** | parent, semi-major axis, eccentricity, orientation of the ellipse, position at time 0 |
| **Body** | radius, gravity (μ), spin period or tidally locked |
| **Atmosphere** | none, or height, thickness, and scattering settings for the colour table |
| **Surface** | terrain style (Earth-like, cratered, …) and its settings, crust colours, seed |
| **Life** | plants, water, weather: none or their settings (filled in later by the ecosystem) |

The ellipse's orientation and the position at time 0 are chosen for the home system when it is built, so a new game opens at sunrise at the launch site with the Moon up.

### The Moon's surface (decided 2026-12-08)
Mimic the real lunar landscape. Numbers and colours in [`../data/terrain.csv`](../data/terrain.csv).

- **Large flat areas:** the maria, dark grey lava plains with only small craters, about a third of the way round. These are where players land; there is **no marked landing site**.
- **Mountains:** light grey cratered highlands and mountain ranges. Real lunar ranges are far taller than this small Moon allows, so the biggest features are scaled down (starting at 600 m).
- **Craters of every scale,** from a few metres to about 2 km across: many small ones, few big ones, as on the real Moon. Small craters are bowls with a raised rim (depth about 1/5 of the width); big ones are shallower, with flat floors and central peaks. Fresh craters are slightly brighter.
- **Crust cross-section:** a few metres of fine grey dust (regolith), then broken rock, then bedrock fading to near-black, in the same banding style as Earth's crust.
- No air, plants, water or weather. The sky is black, with Earth and the Sun in it.
- The seed is fixed, so the Moon is the same in every save ([0011](../decisions/0011-real-neighbourhood-procedural-beyond.md)).

### What the prototype already does
Built in milestone 0 (the one-planet prototype). Tuning values are in `src/config.ts` under the names given. Where a milestone 1 decision changes it, that is noted.

Code: `src/world/planet.ts`, `vegetation.ts`, `src/render/ground.ts`. All of it is built from the seed (`WORLD_SEED`), following the concept art and `reference_material/render.py`.

- **Earth's terrain:** layered noise sampled around a circle so it wraps seamlessly: broad hills, smaller bumps, and a slow variation in roughness. A height table every ~0.25 m. The ground is flattened around the launch site. *Milestone 1: Earth grows from 2.2 km to 30 km radius, so these feature sizes need re-tuning.*
- **Lakes:** basins dug into valley floors away from the launch site, with a flat water surface.
- **Crust cross-section:** colour bands by depth below the local surface (bright grass, soil, darker rock, near-black deep down), with a ragged grass-to-soil edge, buried stones and a grain texture.
- **Plants:** conifers (more common on higher ground) and round trees, with a back row drawn darker and bluer; bushes and grass blades. A forest-density noise sets meadows and forests. No trees or grass on the launch site's roads and concrete.

### Built in milestone 1 so far
Step 1 of [the build order](../milestones/01-build-order.md), 2026-12-09.

- **The body format** is `BodyDef` in `src/world/body.ts` (the five groups above). The Sun, Earth and Moon are filled in from `../data/bodies.csv` as `SUN`, `EARTH` and `MOON` in `src/config.ts`. Where Earth and the Moon start on their orbits was chosen in step 4 (sunrise, Moon up). The surface group also has the body's overall colour, for drawing it as a disc.
- **The ground for the physics** (step 4) is the `Terrain` interface in `src/world/terrain.ts`: height, ground height and slope by arc position. Earth's is `Planet`; each body's air is `Air` (`src/world/air.ts`). Until step 6 the Moon is a smooth sphere (`SmoothSphere`), drawn as a plain grey disc.
- **Earth at 30 km:** the prototype's hills and lakes are kept as they were (they are sized for the view from the ground) and sit on a new layer of broad rolling land (placeholders in `../data/terrain.csv`), flat around the launch site. About 50 lakes. The height table (about 750,000 heights) builds in about 0.25 s in Node, so it is still built all at once at start.
- **Clouds:** one per ~690 m of surface (about 270), heights measured from the broad land below. Pictures are painted only for clouds within 8 km of the camera and forgotten past 12 km, to keep memory low.
- **Not yet:** the map draws Earth as a black disc with its blue rim (the crust's deep colours); the map is redone in step 5.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
