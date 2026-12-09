# Handoff: Phase D (vessels made of parts)

Written 2026-12-09 at the end of Phase C. Phase D is steps 9–12 of [the build order](../01-build-order.md).

## Read first
`CLAUDE.md`, `design/glossary.md`, `design/foundations/time-and-simulation.md`, then:
- `design/systems/rocket-parts.md` and `design/systems/vehicle-assembly.md` (both still `idea`: bring them to `draft` before coding step 9).
- `design/systems/orbits-and-flight.md`: flight, staging, the physics bubble.
- Decisions `0012-vessels-are-rigid.md` and `0013-parts-stack-and-side-attach.md`.
- `design/data/parts.csv`: the part list, masses, crash speeds and stats (`battery_ec`, `wheel_torque_knm`, …).

## What Phase C left in place
- **The Sun from any point:** `src/world/sunlight.ts` (browser-free). `new SkyProbe(system, body, t)` places every body once; `probe.sun(x, y)` gives the Sun's direction, its height above the horizon (`elevation`), and `visible` (0–1, after the horizon and any eclipse). `sunlightAt(system, body, x, y, t)` is the one-call version. **Solar panels in step 11 should use this**: power = panel output × `visible` × the cosine between the panel and `dirX, dirY`. For a vessel in space, pass its position relative to the body it orbits.
- **Light colours:** `src/world/light.ts` (`lightAt`, `surfaceLight`) and the air's colour table `src/world/scattering.ts`. The world is drawn on a layer multiplied by the light (`src/render/light.ts`, `WorldLight`).
- **The rocket's look:** `src/render/rocketDraw.ts` draws the one fixed prototype rocket, shaded from the Sun's side via `light.rocket(view)` (`RocketLight`). Step 9 replaces it with parts drawn one by one; each part can use the same `shader(light)` and `surfaceLight(light, facing)`, with facing worked out from the part's side relative to `RocketLight.side`.
- **Clouds and rain** come from universe time (`src/world/clouds.ts`); nothing about weather needs saving.
- **The sky** is looked up from the table each frame (`src/render/skyView.ts`).

## Step 9 (parts and fuel): where to start
- The prototype rocket is `src/physics/rocket.ts` (`Rocket`): mass, centre of mass and inertia are constants in `src/config.ts` (`THRUST_TO_WEIGHT`, `ROCKET_COM`, `ROCKET_INERTIA`). Replace those with values summed from the parts, changing as fuel drains. Keep `Rocket`'s outside (`step`, `jump`, `placeOnPad`, `standAt`, events) so the game, camera and tests keep working; the tests in `src/physics/rocket.test.ts` fly the current rocket and must still pass (or be updated with the new numbers on purpose).
- Read parts from `design/data/parts.csv` into a typed table in `src/` (the CSV is the source; a small build step or a hand-copied `.ts` table are both fine, but say which in the doc).
- Infinite fuel and power is a switch (`design/data/simulation.csv` or `config.ts`), off by default.

## Steps 10–12: notes
- **Step 10 (staging, many vessels):** the game has exactly one `Rocket` in `game.ts`; the camera, HUD, map and debug helpers all assume it. Make a vessel list first, with the current rocket as the only entry, then add decouplers.
- **Step 11 (electricity):** eclipses happen at **every** new Moon somewhere on Earth, and every full Moon the Moon is in Earth's shadow (the game is flat; see `star-systems.md`, edge cases). Solar panels will notice; this is accepted. Charging while away needs a closed form (sunlight per orbit), see `time-and-simulation.md`.
- **Step 12 (breaking):** the explosion effects in `src/render/particles.ts` use `Math.random()`: fine, they are effects. Broken-off parts that become vessels are world content and must not.

## Loose ends from Phases B and C
- The map has no dragging to pan yet.
- The Moon's disc doesn't show its real maria; fresh Moon craters are not brighter; zoomed out over the Moon the ground below the surface goes black quickly.
- The launch site's buildings are only tinted by the light, not shaded by side. Cloud pictures are painted once with the Sun at one side and mirrored when it is on the other.
- **Speed:** the light layer and sky add full-screen image copies each frame. In the headless browser here (no GPU) a frame takes about 37 ms; on a phone these copies are GPU work and should be cheap. Not yet checked on the S23 (step 19; spike `design/spikes/sky-colour-table.md`).
- Starting values for the developer to tune: `design/data/terrain.csv` (Moon), `map.csv` (`ghost_near_orbit`), `light.csv`, `atmospheres.csv`.

## Checks
Run `npm run check`, `npm test` and `PHONE_BROWSER=/opt/pw-browsers/chromium npm run shots`, then look at the screenshots.

For screenshots, the debug helpers on `window.__game.debug` set up a scene: `at(t)` (set universe time: sunrise 5, sunset 1930, night 2980, eclipse 82610), `orbit()`, `moonTransfer()`, `landOnMoon()`, `crash()`, `map()`, `focus()`, `advance()`, `zoom()`, `rainAll()`. Add shots for a staged rocket, a dropped stage and a probe on the night side.
