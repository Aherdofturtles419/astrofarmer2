# AstroFarmer: one-planet prototype

A portrait 2D rocket game prototype: one round planet, a rocket you fly with real 2D gravity and orbital mechanics, and a world drawn to match `reference_material/planet_concept.png`. It's built with TypeScript, HTML Canvas 2D and Vite, with no game engine, as `reference_material/handoff.md` describes.

## Run it

```
npm install      # only needed once (already done in this folder)
npm run dev
```

`npm run dev` starts the dev server and opens the game in its own window, sized so the inside is exactly 360×780: a Samsung Galaxy S23 in portrait. When you save a file, the game reloads by itself.

The game's terminal accepts these keys: **p** reopens the phone window, **o** opens the game in your normal browser, **r** restarts the server and **q** quits (and closes the window).

**In VS Code:**

- **Ctrl+Shift+B** runs the `dev` task, the same as `npm run dev`.
- **F5** runs the game and attaches the debugger. Breakpoints in the `.ts` files then work, and `console.log` output shows in the Debug Console.
- Terminal › Run Task… also lists `test`, `check types` and `screenshots`.

If VS Code says `npm` is not recognized, close VS Code completely and open it again. Node.js 26 was installed with [fnm](https://github.com/Schniz/fnm) and added to your user PATH, and VS Code only reads PATH when it starts.

**On your phone:** run `npm run dev:lan`, then open the "Network" address it prints in Chrome on the S23. The phone has to be on the same Wi-Fi. Windows may ask whether Node.js can use the network; allow it on private networks. On the phone, the first touch switches the game to full screen.

## Controls

| Action | Keyboard | Touch / mouse |
|---|---|---|
| Throttle up / down (hold) | W / S, ↑ / ↓, Shift | Drag the bar on the right, or tap a spot on it |
| Full throttle / cut engine | Z / X | Drag the bar to the top / bottom |
| Rotate left / right (hold) | A / D, ← / → | The two round buttons, bottom left |
| Map view on / off | M | MAP button |
| Reset to the pad | R | RESET button |
| Zoom | + / −, mouse wheel | Pinch |

When you let go of a rotate key, the rocket stops turning and holds that direction. The round dial at the bottom shows the nose against the horizon: the upper half is sky, the lower half is ground. The ring marks the direction you are moving.

## Flying to orbit

What the top panel shows:

- **ALTITUDE** is measured from sea level to the rocket's middle, as in KSP, so it reads 48 m on the pad.
- **APOAPSIS** and **PERIAPSIS** are the highest and lowest points of the path you're on.
- The air ends at **380 m**. An orbit has to stay above that, or drag pulls it down.

The steps:

1. Press **Z** for full throttle. The rocket climbs straight up.
2. Once the altitude passes about 100 m, lean right with short taps of **D**. Aim for halfway to flat (45°) by 200 m and about 75° by 300 m.
3. When APOAPSIS reads about 550 m, press **X** to cut the engine.
4. Turn the nose flat along the horizon, pointing the way you're moving, and coast.
5. When VERTICAL has dropped to about +10 m/s, just before the top, press **Z** again. Burn until PERIAPSIS reads more than 400 m, then press **X**. The status shows **ORBIT**.

This recipe is checked by a test that flies it with key presses only (`src/physics/rocket.test.ts`). It ends in an orbit of about 580 × 420 m. It is forgiving:

- Leaning half or one and a half times as much as above still works.
- So does cutting the engine anywhere from 450 to 800 m.

Start the last burn on time. If you start it after the rocket has begun to fall, you have to burn much longer and can end up on an escape path. If APOAPSIS starts shooting up, stop. The status shows **ESCAPE** when the path leaves the planet for good.

**Landing:** come down slowly and upright. The rocket explodes if any of these happens:

- the fins touch down faster than 11 m/s;
- any other part hits faster than 3 m/s;
- it lies tipped over on the ground.

After a crash the game resets to the pad 3 seconds later. Fuel is unlimited.

## What's in the prototype

- **Planet:**
  - Radius 2,200 m and an atmosphere 380 m thick (the concept art's numbers), with surface gravity 7 m/s².
  - Seeded terrain that is the same every time and flat around the launch site.
  - Crust bands, grass with flowers, round trees, conifers (more of them on higher ground), bushes, and lakes with reeds.
- **Sky:** the atmosphere gradient from the brief, stars and a Milky Way band that fade in as the air thins. Clouds drift slowly, some one way and some the other. Now and then a cloud turns grey and rains for a while, then clears up again.
- **Launch site:** the pad with its red tower, swing arms that pull back at liftoff, floodlights and tanks, plus the VAB and the road between them.
- **Physics:**
  - Inverse-square gravity, thrust (twice the rocket's weight) and air drag, simulated in fixed steps of 1/120 s.
  - Above the air with the engine off, the rocket moves "on rails": its position comes straight from Kepler's equations, so orbits never drift.
  - The predicted path is drawn ahead of the rocket, with Ap/Pe markers and a red ✕ where it would hit the ground.
- **Camera:** it follows the rocket and zooms out as you climb. MAP view shows the whole planet and your orbit.

## Tests and checks

| Command | What it does |
|---|---|
| `npm test` | Unit tests: orbit math, rocket physics (lift-off, landing, crashing, reaching orbit), the predicted path, and terrain. |
| `npm run check` | TypeScript type check. |
| `npm run shots` | Opens the game in a hidden browser at S23 size (360×780 at 3× density) and saves screenshots of 8 situations to `screenshots/`. It also tests the keyboard and touch controls and reports any browser console errors. Needs Chrome or Edge. |
| `npm run build` | Builds the finished site into `dist/` (plain files that can be hosted anywhere). |

## Where things are

```
src/
  main.ts          start-up and the frame loop
  game.ts          the game itself: world, rocket, camera, events, HUD updates
  config.ts        tuning numbers: planet size, gravity, thrust, crash speeds, launch site layout
  physics/         rocket.ts (forces, ground contact, crashes, rails), orbit.ts (Kepler), trajectory.ts (predicted path)
  world/           planet.ts (terrain, lakes), vegetation.ts, clouds.ts (drift and rain timing), cloudImage.ts
  render/          renderer.ts (draw order), camera.ts, sky.ts, ground.ts, launchSite.ts, rocketDraw.ts,
                   weather.ts (clouds, rain), particles.ts (exhaust, explosion), overlay.ts (path, markers, dial)
  ui/              controls.ts, hud.ts, viewport.ts (window and phone sizing)
  math/            seeded random numbers, noise, small helpers
scripts/           dev.mjs (dev server + phone window), shots.mjs (screenshot check)
reference_material/  the project brief and concept art
design/            the game design plan: vision, foundations, one doc per system, decisions (start at design/README.md)
CLAUDE.md          working rules Claude Code reads at the start of every session
```

Coming from Python:

- `npm` is like `pip`. `package.json` is like `requirements.txt` plus a list of named commands (`npm run <name>`). `node_modules/` is like a virtual environment.
- `const x = 1` is a variable that is never reassigned; `let` is one that can be.
- Types go after a colon: `function clamp(v: number, lo: number, hi: number): number`. The type check (`npm run check`) catches mistakes before you run anything.
- `import { Rocket } from './rocket'` works like `from rocket import Rocket`.

## Not in this prototype yet

- **Left out by request:** the moon and heating from flying fast through the air.
- **In the concept art but not requested:** thunderstorms, lightning, and the darker ground under storms.
- **From the brief, still to do:**
  - Dragging to pan the camera. The camera always follows the rocket; MAP gives the overview.
  - A GitHub repository and the GitHub Actions deploy. This folder isn't a git repository yet.
- **Not tried on a real S23 yet.** The desktop window draws at 1 canvas pixel per screen pixel. The S23 has a 3× screen, and the game caps it at 2× to keep it fast. `npm run dev:lan` is the way to try it.
- **First load:** in a fresh browser profile the first load takes about 2 seconds. During that time the game draws a launch, an orbit, the map, a crash and rain once behind the loading screen, so they don't stutter the first time you see them.
