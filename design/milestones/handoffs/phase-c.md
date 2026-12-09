# Handoff: Phase C (light)

Written 2026-12-09 at the end of Phase B. Phase C is steps 7–8 of [the build order](../01-build-order.md).

## Read first
`CLAUDE.md`, `design/glossary.md`, `design/foundations/time-and-simulation.md`, then:
- `design/systems/star-systems.md`, "Sunlight (decided 2026-12-08)": what step 7 must do.
- `design/systems/climate-and-weather.md`, "Sky and sunset colours": what step 8 must do.
- `design/spikes/README.md`: step 8 starts with a spike.

## What Phase B left in place
- **Bodies on rails:** `src/world/system.ts`. `Body.stateAt(t)` gives position relative to the parent, and `relativeTo(other, t)` relative to any body. `turnAt(t)` is how far a body's surface has turned. Everything orbits and spins **clockwise**. The Sun is fixed at the origin; Earth turns once an hour; the Moon is tidally locked, with arc 0 facing Earth.
- **The Sun's direction** at any point is just `sun.relativeTo(body, t)`, turned into the surface frame with `toSurface(…, turn)` from `src/world/arc.ts`. Nothing computes it yet.
- **Other bodies on screen:** `src/render/bodies.ts`. `drawSky` draws them on a sky backdrop in their real direction; `drawDiscs` draws them as discs further out. Each body is a pre-painted sprite (`SPRITE = 160`) with no lighting. The Sun is a plain pale disc.
- **Fixed lighting still in the code:** clouds are pre-painted lit from the upper left (`src/world/cloudImage.ts`). Earth's ground, trees and the rocket have no light direction at all.
- **The sky:** `src/render/sky.ts` has a fixed colour gradient by height. Daylight hides the sky backdrop by `1 − 0.3·air` (`renderer.ts`).
- **The Moon's ground:** `src/render/moonGround.ts`, coloured by dust and depth only.

## Step 7 (sunlight): where to start
- Add a browser-free function in `src/world/` that answers two questions: where the Sun is from a point on a body at time t, and what fraction of its disc is covered (the eclipse). Test it in Node: a sunrise, the Moon's phases over a 2.3-hour orbit, and an eclipse.
- The Sun and the Moon look the same size from Earth (4.9°), so total eclipses can happen.
- Then draw the result:
  - day and night sides on the body discs and sky sprites (phases);
  - a night tint on the ground, in a dim blue, brighter when the Moon is up;
  - the rocket shaded from the Sun's real direction.

## Step 8 (sky colours and weather): where to start
- **Spike first:** can a precomputed scattering colour table run at 60 fps on the S23? If not, fall back to a hand-tuned ramp by Sun angle (see Risks in the build order).
- **Clouds:** `src/world/clouds.ts:104` still uses `Math.random()` for rain timing. Replace it with timing worked out from the seed and universe time, so that skipping an hour puts the clouds where they should be (offline behaviour is mandatory).
- `src/render/particles.ts` also uses `Math.random()`, for smoke and explosions. That's fine: they are effects, not world content.

## Loose ends from Phase B
- The map has no dragging to pan yet.
- The Moon's disc doesn't show its real maria.
- Fresh Moon craters are not brighter.
- When zoomed out over the Moon, the ground below the surface goes black quickly.
- Numbers in `design/data/terrain.csv` (Moon) and `map.csv` (`ghost_near_orbit`) are starting values for the developer to tune.

## Checks
Run `npm run check`, `npm test` and `PHONE_BROWSER=/opt/pw-browsers/chromium npm run shots`, then look at the screenshots.

For screenshots, the debug helpers on `window.__game.debug` set up a scene: `orbit()`, `moonTransfer()`, `landOnMoon()`, `map()`, `focus()`, `advance()`, `zoom()`. Add night, sunset and eclipse shots to `scripts/shots.mjs`.
