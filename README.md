# AstroFarmer: one-planet prototype

A portrait 2D rocket game prototype: one round planet, a rocket you fly with real 2D gravity and orbital mechanics, and a world drawn to match `reference_material/planet_concept.png`. It's built with TypeScript, HTML Canvas 2D and Vite, with no game engine, as `reference_material/handoff.md` describes.

Milestone 1 (creative mode) is being built on top of it, in the order in `design/milestones/01-build-order.md`. Done so far: Earth at its new size (30 km), the universe clock with pause, warp and skip, Earth spinning once an hour, the Sun and Moon on their orbits, with the rocket moving between spheres of influence, the map, the Moon's surface, sunlight (day and night, Moon phases and eclipses), sky colours and weather, a rocket built from parts that burns fuel, staging with many vessels at once, turning and electricity from parts (SAS, solar panels), parts breaking one at a time, landing legs, parachutes and landing in water, saving with the world carrying on while the game is closed, the rocket editor, the astronaut on foot, maneuver nodes, and the ☰ menu with creative settings, the map's vessel icons and the camera polish.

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

**Online:** every push to `main` builds the game and publishes it to GitHub Pages (`.github/workflows/pages.yml`), at https://aherdofturtles419.github.io/astrofarmer2/. Saves there are separate from the dev server's (the browser keeps them per address); use Export and Import to move one across.

## Controls

| Action | Keyboard | Touch / mouse |
|---|---|---|
| Walk left / right (on foot, hold) | A / D, ← / → | ◀ ▶ buttons, bottom left |
| Run (on foot) | hold Shift while walking | tap ◀ or ▶, then press and hold it again |
| Jump (on foot) | J or Space | JUMP button, bottom right |
| Enter the VAB, board a landed vessel, get out | E | The green button that shows when you can |
| Throttle up / down (hold) | W / S, ↑ / ↓, Shift | Drag the bar on the right, or tap a spot on it |
| Full throttle / cut engine | Z / X | Drag the bar to the top / bottom |
| Rotate left / right (hold) | A / D, ← / → | The two round buttons, bottom left |
| Map view on / off | M | MAP button |
| Reset to the pad (recovers the rocket you're flying; on foot, rolls out a fresh one and leaves the rest) | R | RESET button |
| SAS mode: off, hold, prograde, retrograde, node (while there is a node) | T | SAS button (above STAGE) |
| Place a maneuver node | | Tap the predicted path (map or flight view) |
| Change a node's Δv / move it | | Pull one of its four handles out and hold; drag the node along the path |
| Delete the shown node | Delete / Backspace | DELETE on the node panel |
| Open the parachutes | C | CHUTES button (above SAS, while there are packed ones) |
| Fire the next stage | Space | Hold STAGE (above the rotate buttons) for half a second |
| Vessel list: switch, recover, delete all debris (the astronaut on foot has a row too) | V | VESSELS button |
| Rocket editor and design library | B | BUILD button (under VESSELS) |
| Previous / next vessel in the vessel list | [ / ] | |
| Menu: save slots, creative settings, mode, frame time | Esc | ☰ button (under BUILD) |
| Save slots: play, rename, export, delete, new game, import | Esc, then SAVE SLOTS | ☰ › SAVE SLOTS |
| Zoom (stops the automatic zoom until you switch vessel) | + / −, mouse wheel | Pinch |
| Centre the map on a body (on the map) | click it | Tap it (tap the rocket to go back) |
| Pick another vessel or the astronaut on the map, and switch to it | click its icon, then SWITCH TO | Tap its icon, then SWITCH TO |
| Move the map | drag | Drag with one finger |
| Pause / unpause | P | II button (top left) |
| Warp faster / slower | . / , (full stop / comma) | » / « buttons |
| Back to normal speed | / | « until 1× |
| Skip ahead | | SKIP, then +10 min, +1 h, +6 h or +1 d |

**Time tools (creative mode):** warp up to 1,000× works while coasting above the air with the engine off, or while landed; it drops back to 1× if you throttle up or the path dips into the air. In the air or under power the warp goes up to 4× instead (shown in amber). Skip has the same rule as the fast warp, and runs the same catch-up as coming back to the game (below): a path that dips into the air carries on into it. The clock under the buttons shows universe time since the game started.

**Turning** comes from the parts: the fins (in the air, stronger the faster you go), the engine bell swivelling while it fires, and the reaction wheel in the capsule, which uses electricity. So the rocket turns briskly on the way up and slowly while coasting in space. With **SAS** on HOLD (the default), letting go of a rotate key brakes the turn and holds the direction; PROGRADE and RETROGRADE point along or against your motion (handy for burns). Thrust that doesn't pass through the centre of mass turns the vessel too.

**Electricity:** the POWER row under ΔV. The capsule stores a little; the launch engine tops it up while firing; solar panels charge it in sunlight only (not at night, behind a body or in an eclipse). A countdown shows when it is draining. Out of power, a crewed capsule has no SAS or reaction wheel; a probe can't be flown at all until its panels charge it. Try VESSELS → ROLL OUT PROBE, fly it to orbit and watch it on the night side. The round dial at the bottom shows the nose against the horizon: the upper half is sky, the lower half is ground. The ring marks the direction you are moving.

## Saving and time away

The world keeps running while the game is closed. There is nothing to press: the game saves every 30 seconds, when it goes to the background or the page closes, and at key moments (liftoff, staging, touchdown, a crash). When you come back, it works out everything that happened while you were away in one go (*catch-up*) and says how long you were gone: orbits carried on, landed vessels turned with the ground, falling stages hit the ground. A rocket left burning carries on with its throttle where you left it (its engines stop after 10 minutes) until it is in orbit, landed or wrecked. The same happens if the tab is hidden or the computer sleeps for more than 2 seconds. Pausing (II) stops the world, also while closed.

**The ☰ menu** (Esc): SAVE SLOTS; the creative settings, **infinite fuel and power** and **auto-delete debris** (dropped stages vanish once they are 2.5 km away), kept with the slot; the mode (creative; survival comes later); and, for this device only, **show frame time** (frames per second and milliseconds per frame at the bottom of the screen, for checking speed on the phone).

**Save slots:** ☰ › SAVE SLOTS opens the save-picker (‹ MENU goes back). Each slot is a universe of its own that keeps running while you play another; PLAY catches it up. NEW GAME starts a fresh one at T+ 0. EXPORT downloads a slot as a `.json` file and IMPORT adds one back as a new slot, for backups and for moving a game between the computer and the phone. Saves stay in the browser on this device (clearing the site's data deletes them, so export anything you want to keep).

## The astronaut

A new game starts **on foot**, with your astronaut standing in front of the VAB at sunrise. Walk with ◀ ▶ (tap and hold again to run) and JUMP. In front of the VAB, **ENTER VAB** opens the rocket editor; LAUNCH from there puts the astronaut aboard the new rocket on the pad. Or walk to the pad (about 250 m to the right) and **BOARD** the rocket standing there. After landing anywhere, **GET OUT** puts the astronaut on the ground beside the vessel: on the Moon the same jump goes about six times higher and lasts six times longer, and speeding up and stopping are slow and slippery. Deep water stops the astronaut at the shore. Buildings don't block them: they walk in front.

If the vessel the astronaut is in crashes, they die, and a new astronaut (a new name) appears in front of the VAB. On foot while the game is closed, the astronaut stands still where they were. In the vessel list, the astronaut's row switches back to walking them; its RECOVER brings them home to the VAB (creative mode's rescue for one stranded on the Moon). A crew capsule can still be flown without the astronaut aboard, so RESET and the vessel list work as before.

## Building rockets

**BUILD** (B) opens the rocket editor from anywhere (creative mode; on foot, ENTER VAB does the same) on the design you edited last; its ◀ button opens the **design library**: every design with a picture and its Δv, and NEW DESIGN, OPEN, RENAME, COPY, EXPORT, DELETE (tap twice) and IMPORT. Designs save as you build and are shared by every save slot (the prototype, Moon rocket, probe and lander are there to start with).

In the editor:

- **Add a part:** pick a tab in the tray at the bottom (Control, Tanks, Engines, Structure, Side) and drag a card up onto the rocket. The places it can go light up, and it snaps when close. Start an empty design with a crew capsule.
- **Mirror** (⇋, on by default) puts side parts in pairs, and an engine under one booster under both.
- **Move:** long-press a part and drag it (everything below it comes too). **Remove:** drop it on the tray. **Undo / redo:** ↶ ↷.
- **Tap a part** for its numbers and to swap its size (short ↔ long tank, launch ↔ vacuum engine).
- **⊕** shows the centre of mass and the launch engines' thrust lines; the paint button picks body and accent colours.
- **Staging** (the bar above the tray): stages in firing order, launch at the bottom, each with its Δv, thrust-to-weight and burn time, plus warnings for likely mistakes. The order is automatic; tap a part's chip and then a stage to move it, or ▲ ▼ to reorder stages (AUTO ORDER goes back).
- **LAUNCH** rolls the design out to the pad and you fly it. If something stands on the pad, it asks to recover it first.

## Flying to orbit

What the top panel shows:

- **ALTITUDE** is measured from sea level to the rocket's middle, as in KSP, so it reads 48 m on the pad.
- **APOAPSIS** and **PERIAPSIS** are the highest and lowest points of the path you're on.
- **SURFACE SPEED** while in the air is your speed over the ground, which turns; above the air it changes to **ORBIT SPEED**, your speed against the stars. The ring on the round dial follows the same rule.
- The air ends at **3,000 m**. An orbit has to stay above that, or drag pulls it down.

The steps:

1. Press **Z** for full throttle. The rocket climbs straight up.
2. Once the altitude passes about 300 m, lean right (east, the way Earth spins) with short taps of **D**. Aim for halfway to flat (45°) by 1,500 m and about 75° by 2,500 m.
3. When APOAPSIS reads about 4,500 m, press **X** to cut the engine.
4. Turn the nose flat along the horizon, pointing the way you're moving, and coast.
5. When VERTICAL has dropped to about +25 m/s, a little before the top, press **Z** again. Burn until PERIAPSIS reads more than 3,200 m, then press **X**. The status shows **ORBIT**, about 65 seconds after liftoff, with about 15% of the fuel left.

This recipe is checked by a test that flies it with key presses only (`src/physics/rocket.test.ts`). It is forgiving:

- Leaning half or one and a quarter times as much as above still works (leaning much more runs out of fuel).
- So does cutting the engine anywhere from 4,000 to 6,000 m.

Start the last burn on time: it takes a while, and if you start it after the rocket has begun to fall you have to burn much longer and can end up on an escape path. If APOAPSIS starts shooting up, stop. The status shows **ESCAPE** when the path leaves the planet for good.

Leaning left (west, against Earth's spin) works too, but costs about 100 m/s more.

**Fuel:** the rocket carries about 74 t of fuel, enough for about 41 seconds at full throttle. The panel above the throttle shows how much is left and the **ΔV** (speed change) it can still give. When it runs out the engine stops ("OUT OF FUEL"); RESET rolls out a fresh rocket. Reaching orbit leaves about 15% (some 320 m/s): enough to reach the Moon, not enough to land there.

**Staging:** VESSELS → ROLL OUT MOON ROCKET puts a two-stage rocket on the pad (RESET then keeps rolling out that one). Launch it as above; when the first stage runs dry ("OUT OF FUEL"), hold **STAGE**: the empty stage drops away and the upper stage's vacuum engine lights. The ΔV readout adds up every stage left. The dropped stage is a vessel of its own (named "… debris"): it falls and is drawn while it's near you (within 2.5 km), and once it's further away its fall is worked out at once and it disappears when the clock reaches the moment it hits the ground. Open VESSELS to SWITCH to it and watch it fall (debris can't be steered), RECOVER any vessel, or DELETE ALL DEBRIS.

**Landing:** come down slowly. A part that hits the ground faster than its own crash speed (`design/data/parts.csv`) breaks off: the engine bell, which the rocket stands on, only takes 4 m/s; tanks and fins 8 m/s; landing legs 12 m/s; the capsule 14 m/s. Each part that breaks softens the blow for the rest, and parts left hanging off nothing drift away as debris. The rocket explodes when its capsule (or probe core) breaks. Lakes are softer: parts survive twice their crash speed there, and floating counts as landed.

**Parachutes:** the Moon rocket's last stage drops the capsule's tank and engine and opens two parachutes (or tap CHUTES). Open them below about 250 m/s or they tear. In the browser console, `__game.debug.drop('Lander', 'moon', 2, 15)` drops the Lander onto the Moon at 15 m/s to snap a leg, or `__game.debug.drop('Moon rocket', 'earth', 1500, 100)` then STAGE twice to come down into a lake.

After a crash the game resets to the pad 3 seconds later.

## Maneuver nodes

A node is a burn planned ahead on the predicted path. Tap the path (easiest on the map) to place one. Its four handles change it: the green ones along the path add speed (prograde) or take it away (retrograde); the blue ones push the path away from or toward the body (radial out and in). Pull a handle out and hold it: the further you pull, the faster the Δv changes, so a small pull is for fine tuning. Drag the node itself to slide it along the path. The path after it is drawn dashed, with its own Ap, Pe, encounters and ghosts; a node placed on that dashed path chains a second burn.

The panel under the status shows the node's Δv, how long the burn takes at full throttle, and a countdown to when to start (half the burn before the node). To fly it: set SAS to NODE (it points at the burn, also shown as a blue ring on the dial), wait for BURN NOW and go to full throttle. The Δv left counts down; at "BURN COMPLETE" the node is removed. Nodes never fire on their own; a missed one stays until you delete it.

**To the Moon with a node:** from a low orbit, open the map, tap your orbit and pull the prograde handle until the dashed path reaches out to the Moon's orbit (about 138 m/s from 3.6 km), then slide the node round until it shows "Moon encounter". In the browser console, `__game.debug.node(60, 40)` places a node 60 s ahead with 40 m/s prograde and `__game.debug.nodes()` lists them.

## What's in the prototype

- **Planet:**
  - Earth: radius 30 km and an atmosphere 3 km thick, with surface gravity 7 m/s² (`design/data/bodies.csv`). It spins clockwise once an hour, so the launch site, a landed rocket and the air all move at about 52 m/s.
  - Seeded terrain that is the same every time: the prototype's hills and lakes on broad rolling land, flat around the launch site.
  - Crust bands, grass with flowers, round trees, conifers (more of them on higher ground), bushes, and lakes with reeds.
- **The Moon and the Sun:** Earth goes round the Sun (an 8.5-hour year) and the Moon round Earth (every 2.3 hours) on fixed elliptical orbits worked out from universe time. A new game opens at sunrise with the Moon high in the western sky. The Moon (8.2 km, gravity 1.16 m/s², no air) has dark flat maria (about a third of the way round, one big one on the side facing Earth), light grey cratered highlands and mountains up to 600 m, and craters from 5 m to 2 km, the same in every game; altitudes there read from the maria. It keeps the same face towards Earth, so from its near side Earth hangs overhead. Fly far enough and the rocket enters the Moon's sphere of influence, where only the Moon's gravity counts (patched conics); leave Earth's for good and it orbits the Sun.
- **Light:** the Sun is the only light. Days last 68 minutes (Earth turns once an hour while going round the Sun); the ground, trees, clouds and rocket are lit from the Sun's real side, orange near sunset and dim blue at night, brighter when the Moon is up. The Moon shows its phases, and since everything orbits in one plane, every new Moon is a solar eclipse somewhere on Earth (total near the Moon's closest point, with the corona showing) and every full Moon turns the Moon red in Earth's shadow.
- **Sky:** coloured by real light scattering (worked out once when the game loads): blue by day, orange and red at sunrise and sunset, deep blue at dusk, with stars and a Milky Way band that fade in as the air thins or night falls. Clouds drift slowly, some one way and some the other, and now and then one turns grey and rains for a while. Clouds and rain are worked out from universe time, so skipping ahead puts them where they would have been.
- **Launch site:** the pad with its red tower, swing arms that pull back at liftoff, floodlights and tanks, plus the VAB and the road between them.
- **Physics:**
  - The rocket is built from parts (`design/data/parts.csv`): a capsule on two fuel tanks with a launch engine and fins, 17.5 m tall and 91 t. Its mass, centre of mass and thrust come from the parts, and it gets lighter as the fuel burns. Three more built-in designs: the Moon rocket (two stages, then a capsule that comes home under parachutes), a small solar-powered probe, and a Moon lander on legs.
  - Many vessels at once: staging splits a vessel at its decouplers. Vessels near the one you fly get full physics; far ones are worked out from the clock (landed or in orbit) or have their flight finished at once.
  - Inverse-square gravity, thrust (about 1.4 times the rocket's weight at launch) and air drag (stronger for light vessels with a lot of area), simulated in fixed steps of 1/120 s.
  - Above the air with the engine off, the rocket moves "on rails": its position comes straight from Kepler's equations, so orbits never drift and time warp costs nothing.
  - The predicted path is drawn ahead of the rocket, with Ap/Pe markers and a red ✕ where it would hit the ground (allowing for the ground turning while you fly).
- **Camera:** it follows the rocket and zooms out as you climb and speed up, and back in as you come down to land. Once you pinch (or use the wheel or + / −), the zoom is yours until you switch vessel. A new game opens on a wide shot of the VAB and the pad, then moves in to the astronaut. MAP view shows your body and your whole predicted path, north up against the stars: the orbit stays still and Earth turns under it. Tap the Moon or the Sun to centre on it, the rocket to come back; pinch out to the whole system. Other vessels show as diamonds (grey for debris) and the astronaut on foot as a ring: tap one to see its name and a SWITCH TO button. Drag with one finger to move the map.
- **The map** shows the predicted path in up to 3 patches (Earth, then the Moon, then Earth again), with Ap/Pe, "Moon encounter · 25 min", "Leave Moon SOI" and impact markers. A *ghost* shows where the Moon will be when your path gets there, and on a near miss how far off and how early or late you are.

## Tests and checks

| Command | What it does |
|---|---|
| `npm test` | Unit tests: the astronaut (walk and run speeds, a jump about six times higher and longer on the Moon than on Earth, slow speeding-up in low gravity, stopping at a lake's shore, sliding back from ground too steep), the rocket editor (a three-stage Moon rocket built from scratch, staged automatically; built bottom up and still keeping the crew when staging; undo and redo; moving and removing with mirror twins; side boosters; staging warnings; size swaps), saving (a vessel in every state: landed, flying, on rails, finishing its flight, broken, with parachutes and a half-drained battery, goes into a save and back and then flies on exactly as the original; save version upgrades; the astronaut aboard or on foot; maneuver nodes), maneuver nodes (a prograde node raising Ap, what is left to burn before and after, the plan holding still during an early burn, a two-node Hohmann transfer, a passed node, a node slid round until it meets the Moon), catch-up (a rocket left burning, a day skipped, the same result in one go or in pieces, solar charging while away, a week away with 9 vessels timed) and the event queue, sunlight (sunrise, day length, Moon phases, solar and lunar eclipses) and the light it gives, the sky colour table (noon blue, red sunsets), clouds and rain (the same whether played or skipped), the parts (the table matches the CSV, the prototype's mass, thrust and Δv, fuel draining and fuel groups), staging (a two-stage flight to orbit while the dropped stage falls and is destroyed out of sight; pieces split where they were) and the physics bubble, turning from parts (wheels, fins, gimbals, off-centre thrust, SAS hold, prograde and retrograde) and electricity (solar panels by day only, a probe running flat at night and waking up, alternators, charging during a skip), breaking (a gentle Moon landing breaks nothing, a hard one snaps one leg, parts break one by one, pieces become vessels, the same fall always breaks the same parts), parachutes and water (a splashdown that floats, water forgiving harder hits than ground, chutes tearing when opened too fast, opening with their stage), orbit math, rocket physics (lift-off, landing, crashing, reaching orbit with fuel to spare, east vs west), warp and skip, the clock, the predicted path and its ghosts, terrain (Earth and the Moon: maria, craters, no cliffs), the bodies on their rails (periods, start positions, the Moon's locked face) and spheres of influence (falling into the Moon's, a flyby by warp vs. by stepping, escaping to the Sun), and the first Moon trip (burn until the encounter shows, coast, capture into Moon orbit). |
| `npm run check` | TypeScript type check. |
| `npm run shots` | Opens the game in a hidden browser at S23 size (360×780 at 3× density) and saves screenshots of about 30 situations (including a staged Moon rocket, its dropped stage, the vessel list, a probe on the night side and by day, a lander snapping a leg on the Moon, parachutes opening and a splashdown in a lake, sunrise, sunset, dusk, night, a moonlit night, a night launch and eclipses, a day away, the ☰ menu, the save-picker, a vessel picked on the map, a new game's opening shot, the rocket editor and design library, and the astronaut by the VAB, at the pad, out of the lander on the Moon mid-jump, as a marker far out, and a new astronaut after a crash) to `screenshots/`. It also tests the keyboard and touch controls (including the time bar, the STAGE hold, SAS and the vessel list), saving (save, reload the page, find the same vessels; a new game in a second slot and back), the editor (drag cards to build, mirror, long-press to remove, undo, launch with the pad taken), walking (the ◀ ▶ and JUMP buttons, ENTER VAB, BOARD, GET OUT, a new astronaut after a crash), maneuver nodes (tap the path to place one, pull a handle, DELETE; a Moon transfer planned with a node; a burn flown with SAS NODE, checked against the plan), the screens (the ☰ menu's switches, auto-delete debris removing a dropped stage, picking the astronaut on the map and SWITCH TO, dragging the map, a pinch taking the zoom over until the next vessel) and reports any browser console errors. Needs Chrome or Edge (or set `PHONE_BROWSER` to a Chrome binary). |
| `npm run parts` | Copies `design/data/parts.csv` into `src/vessel/partTable.ts`. Run it after changing the CSV (a test fails until you do). |
| `npm run build` | Builds the finished site into `dist/` (plain files that can be hosted anywhere). |

## Where things are

```
src/
  main.ts          start-up and the frame loop
  game.ts          the game itself: world, rocket, camera, events, HUD updates, catch-up after time away
  slots.ts         save slots: autosave, switching slots, new game, export / import
  designs.ts       the design library and the rocket editor: open, save, rename, copy, delete, export / import, launch
  config.ts        tuning numbers: the Sun, Earth and Moon, thrust, crash speeds, warp speeds, launch site layout
  sim/             clock.ts (universe time, pause, warp, skip), fleet.ts (every vessel: the physics bubble, background flights, staging, catch-up),
                   events.ts (the event queue), astronaut.ts (walking, running, jumping on any body; names)
  save/            format.ts (the save file: the world to plain JSON and back, save version upgrades)
  platform/        saveStore.ts (save slots in the browser's IndexedDB, export and import files), deviceSettings.ts (this device's settings: show frame time)
  physics/         rocket.ts (forces, ground contact, crashes, rails), orbit.ts (Kepler), trajectory.ts (predicted path),
                   soi.ts (sphere-of-influence crossings), transfer.ts (a ready-made Moon transfer, for tests), ghosts.ts (where moons will be when the path gets near),
                   nodes.ts (maneuver nodes: the plan after each node, what is left to burn)
  world/           body.ts (the body format), system.ts (bodies on rails, spin, spheres of influence), home.ts (the Sun,
                   Earth and Moon), terrain.ts and air.ts (ground and air per body), planet.ts (Earth's terrain and lakes),
                   arc.ts (surface and space frames), sunlight.ts (the Sun, phases, eclipses), light.ts (light colours),
                   scattering.ts (the sky colour table), vegetation.ts, clouds.ts (drift and rain from time), cloudImage.ts
  render/          renderer.ts (draw order), camera.ts, bodies.ts (other bodies: in the sky, and as discs, with phases), light.ts (the world layer and its lighting), rocketView.ts (the rocket on the turning ground), sky.ts, skyView.ts (the sky from the colour table),
                   ground.ts, launchSite.ts, rocketDraw.ts, astronautDraw.ts (the astronaut and their marker),
                   weather.ts (clouds, rain), particles.ts (exhaust, explosion), overlay.ts (path, markers, nodes and handles, dial), mapView.ts (the map: orbits, spheres, ghosts, names)
  vessel/          parts.ts (the parts catalog, from partTable.ts, which `npm run parts` copies out of design/data/parts.csv), design.ts (rocket designs, their layout and paint; the built-in designs), editor.ts (the rocket editor's rules: attach points, snapping, mirror, move, undo),
                   staging.ts (automatic staging, per-stage Δv, warnings), designFile.ts (the design library's format), assembly.ts (a vessel's parts: mass, centre of mass, fuel, thrust)
  ui/              controls.ts, hud.ts, vesselList.ts (the VESSELS panel), menu.ts (the ☰ menu), savePicker.ts (the save slots panel), editorScreen.ts (the rocket editor), designLibrary.ts, viewport.ts (window and phone sizing)
  math/            seeded random numbers, noise, small helpers
scripts/           dev.mjs (dev server + phone window), shots.mjs (screenshot check), parts-table.mjs (`npm run parts`)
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

- **Left out by request:** heating from flying fast through the air.
- **In the concept art but not requested:** thunderstorms, lightning, and the darker ground under storms.
- **From the brief, still to do:**
  - Dragging to pan the world view. The camera always follows the rocket or the astronaut; MAP gives the overview, and can be dragged.
  - A GitHub repository and the GitHub Actions deploy. This folder isn't a git repository yet.
- **Not tried on a real S23 yet.** The desktop window draws at 1 canvas pixel per screen pixel. The S23 has a 3× screen, and the game caps it at 2× to keep it fast. `npm run dev:lan` is the way to try it.
- **First load:** in a fresh browser profile the first load takes about 2 seconds. During that time the game draws a launch, an orbit, the map, a crash and rain once behind the loading screen, so they don't stutter the first time you see them.
