# Time and Simulation

> The real-time clock, offline catch-up, and the event scheduler every other system runs on.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | the device clock, through now() | from `platform` | data |
| Consumes | saved clock and event queue | from `persistence` | data |
| Consumes | whether pause, warp and skip are allowed | from `progression` | data |
| Consumes | scheduled events: background flight results, battery full | from `orbits-and-flight` | event |
| Consumes | pause, warp, skip | from `ui-mobile` | event |
| Produces | clock and event queue to save | to `persistence` | data |
| Produces | universe time | to `star-systems` | data |
| Produces | universe time | to `climate-and-weather` | data |
| Produces | universe time; catch-up (advance from, to) | to `orbits-and-flight` | data |
| Produces | universe time and warp speed | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
- `universeTime`: universe time at the moment of saving (seconds since the save's epoch).
- `realTime`: the real clock at the same moment.
- `paused`: creative mode only; while true, universe time doesn't advance, even while the game is closed.

## Offline behavior
The game has a thin server ([0006](../decisions/0006-game-server.md), [0007](../decisions/0007-server-stores-saves-phone-simulates.md)): it stores saves, keeps the trusted clock and sends notifications. The phone computes the catch-up, and uploads its predicted timeline of upcoming events so the server can notify the player.
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

### The catch-up step
Decided 2026-12-08. Every system's offline behavior plugs into this.

- **The event queue:** a list of future moments sorted by universe time (in Python, a `heapq` of `(time, event)`). Systems schedule events in it: "vessel 7 lands at t = 5,230", and later "storage full", "burn due".
- **Catch-up from universe time A to B:** take events in time order up to B. Before each one, every system advances its steady change from the current time to the event's time; then the event is applied, which may schedule new events. Finally every system advances to B.
- **Each system provides two things:** `advance(from, to)` for steady change between events, and the events it schedules. In milestone 1 nothing needs `advance` (everything on rails is worked out from the time); the only events are the results of background flights.
- **One function, three uses:** opening the game (last save → now), creative-mode time skip (now → now + skip), and the predicted timeline for notifications (run ahead on a copy of the world, collect the events, keep nothing else). So a time skip tests exactly the code that runs when a player returns after a day away.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### The universe clock
- **Epoch:** every save starts at universe time 0, the moment the new game is created. At time 0 the home system is set up so the player starts at the launch site at a good moment (the exact start positions are part of the home system, `systems/star-systems.md`).
- **Universe time** is everything on rails: planet and Moon positions, the ground turning, parked orbits, landed vessels. They are all worked out from this one number.
- **Where "now" comes from:** in milestone 1, the phone's clock. Simulation code never reads the clock itself; it asks one `now()` function, so when the server's trusted clock arrives ([0007](../decisions/0007-server-stores-saves-phone-simulates.md)) only that function changes.
- **Universe time is real time plus an offset:** on load, `universeTime = saved universeTime + (now() − saved realTime)`. So the world keeps running while the game is closed, and catch-up covers exactly the time away.

### Time warp and time skip (creative mode only)
Normal play has no time warp ([0001](../decisions/0001-no-time-warp.md)). Creative mode adds three testing tools:
- **Time warp:** universe time runs faster than real time while the game is open.
- **Time skip:** universe time jumps ahead by a chosen amount. It runs the same catch-up as reopening the game after being away, so it also tests catch-up.

- **Pause:** universe time stops. It stays paused while the game is closed (the save remembers it), until the player unpauses. Nothing moves, so there is nothing to catch up.

All three just add to the offset between universe time and real time. After a warp or skip, the world carries on at normal speed from the new time, including while the game is closed; nothing is lost and nothing stops.

Warp is split in two, as in KSP. Levels and presets are in [`../data/time-warp.csv`](../data/time-warp.csv).
- **On-rails warp** (up to 1,000×): only while the active vessel is coasting on rails or landed. Everything is worked out straight from universe time, so speed costs nothing.
- **Physics warp** (up to 4×): while under power or in the air. Runs several fixed 1/120 s physics steps per real step, so it is kept low for the phone.
- **Time skip:** same rule as on-rails warp. Presets: +10 min, +1 h, +6 h, +1 day.

### Bodies on rails
The Sun is fixed. Planets and moons follow fixed **elliptical** (Kepler) orbits worked out from universe time, using the same maths as vessel orbits. The home system uses the real eccentricities (Earth 0.017, Moon 0.055), in [`../data/bodies.csv`](../data/bodies.csv). Generated systems later use the same format.

### Coordinates
Positions are always stored **relative to something nearby**, never as one galaxy-wide number. 64-bit floats (JavaScript's `number`, Python's `float`) have a fixed number of digits, so the further from 0, the coarser the smallest step: about 0.000001 mm at 5,000 km, 0.1 mm at a billion km, and 1.5 cm at 100 billion km, which would make landing legs jitter.

Four nested levels:

| Level | Centred on | Turns? | What lives here |
|---|---|---|---|
| **Galaxy** | the galaxy's centre | no | Stars, at fixed spots (they don't move in game time). Ships in interstellar space. |
| **Star system** | its star | no | Planets on elliptical rails. Ships between planets. Ends at the system edge. |
| **Body** | a planet or moon, out to its sphere of influence | no | Vessel orbits around it. |
| **Surface** | a planet or moon | yes, with the body | Landed vessels, buildings, the astronaut, as "angle around the body + height". |

Every object's position is "which parent, plus where in that parent's frame", for example:
- landed: `{star, body: "moon", frame: "surface", angle, height}`
- in orbit: `{star, body: "earth", frame: "orbit", orbit elements}`
- between stars: `{frame: "interstellar", position, velocity, atTime}`

**Patched conics across levels:** crossing a sphere of influence moves an object to the parent's (or child's) frame. Crossing a star's **system edge** moves it into **interstellar space**, where nothing pulls on it: a coasting ship moves in a straight line (position = start + velocity × time), which is exactly on rails. Crossing another star's edge moves it into that system.

**Offline:** every body in every system and every coasting ship is worked out from universe time, so systems nobody looks at cost nothing until someone looks.

**Drawing:** always relative to the camera. Subtract the camera's position at the right level first, so the canvas only ever sees small numbers. The map zooms through the levels (surface → body → system → galaxy) and draws children as dots once they get too small.

Distances between stars depend on how fast interstellar travel is, which is not designed yet ([open questions](../open-questions.md)).

### Vessel states
Every vessel is in exactly one state. The state says how it moves, including when nobody is watching.

| State | When | How it moves | Unwatched / game closed |
|---|---|---|---|
| **Landed** | Resting on the ground, or floating on water | Stuck to the surface as "angle + height", turning with the body | Exact: worked out from universe time |
| **On rails** | Above the air, engines off | Kepler orbit in its sphere of influence, or a straight line in interstellar space | Exact: worked out from universe time |
| **Flying** | Engines on, in the air, or touching the ground while moving | Step-by-step physics at 120 Hz | Only while inside the physics bubble (see below) |
| **Destroyed** | Crashed or deleted | Removed from the save | — |

**Physics bubble:** the active vessel, and every *flying* vessel within 2.5 km of it, gets step-by-step physics. So a dropped stage falling nearby is simulated. Numbers in [`../data/simulation.csv`](../data/simulation.csv). 
### Flying vessels nobody is watching
A flying vessel the player stops watching (it leaves the physics bubble, the player switches to another vessel, or the game closes) **carries on with its controls as they were**: same throttle, same SAS setting. Pillar 6 ([0009](../decisions/0009-pillar-6-foreseeable-consequences.md)): bad outcomes are allowed when the player could have seen them coming, and the predicted path and impact markers show where it is heading.

- The phone runs its remaining flight fast, step by step, right away, until it is **on rails, landed or destroyed**. That result, and the universe time it happens at, are saved as a scheduled event. A minute of falling is ~7,200 steps, a fraction of a second.
- If the game is closed before that finishes, the catch-up on next open does it. The inputs are known, so the result is the same.
- The same rule covers every vessel, crewed, probe or debris.
- The result is known as soon as the vessel leaves the player's view, so the predicted timeline sent to the server ([0007](../decisions/0007-server-stores-saves-phone-simulates.md)) can include it ("Your rocket will crash in 3 m").
- *Built (milestone 1 step 11):* electricity in a jump (warp, skip, time away): nothing is used, and solar panels charge at the average sunlight of evenly spread moments of the jump (`orbits-and-flight.md`, step 11). "Battery full" as a scheduled event comes with the event queue in step 14.
- *Built (milestone 1 step 10, `src/sim/fleet.ts`):* the background flight runs with the vessel's throttle and turn input as they were; its engines shut down after `background_flight_limit` (600 s) and it gives up after `background_flight_max` (7,200 s), whichever state it is in (both in `../data/simulation.csv`). Until universe time reaches the result, the vessel is *finishing its flight* (not drawn, can't be switched to). A vessel whose result is a crash is then removed. The scheduled event and the catch-up come in step 14. *Step 12:* parts that break off during it become vessels at the moment they broke, and finish their own flights the same way; everything is deterministic, so the catch-up gets the same pieces.

### What the prototype already does
Built in milestone 0 (the one-planet prototype). Tuning values are in `src/config.ts` under the names given. Where a milestone 1 decision changes it, that is noted.

- **Fixed physics step:** the simulation runs 120 steps per second whatever the frame rate (`PHYSICS_DT`), integrating with semi-implicit Euler, which keeps orbits stable (`src/physics/rocket.ts`).
- **Switching onto rails:** when the rocket is above the atmosphere, not touching the ground and its engine is off, it switches from step-by-step physics to an exact Kepler orbit (universal-variable propagation in `src/physics/orbit.ts`), and back again when the engine fires or it drops into the air. This is the *on rails* state.
- **Not yet in the prototype:** a universe clock, catch-up, saving, the event queue, more than one body.

### Built in milestone 1 so far
Phase A of [the build order](../milestones/01-build-order.md) (steps 2 and 3), 2026-12-09.

- **The clock:** `src/sim/clock.ts` (`UniverseClock`, browser-free). A new game starts at universe time 0. While the game is open, universe time moves on with each frame by the frame's real time × the warp speed, so the offset from real time only changes through warp, skip and pause (`offsetFrom(now())` gives it, for saving in step 13). `now()` is the one function that reads the device clock.
- **Until catch-up exists (step 14):** time the game can't simulate (a hidden browser tab, a phone too slow for 64 physics steps in a frame) is given back to the clock, so the world runs a little behind rather than jumping. Step 14 replaces this with catch-up.
- **On-rails warp** jumps the vessel straight to the new time (`Rocket.jump`). If the path dips into the air, the jump stops just above the air, the warp drops to 1× and the physics takes over. Turning the engine on also drops rails warp to 1×.
- **Physics warp** runs 2–4 physics steps per real step; allowed anywhere, as in KSP.
- **Time skip** uses the same jump, with the same stop at the edge of the air ("stopped at the edge of the air"). In step 14 it becomes the full catch-up.
- **The time bar:** pause, warp « », the speed (amber for physics warp), SKIP with the presets, and the universe time ("T+ 1:02:03"). Keys: P pause, comma / full stop slower / faster, slash back to 1×.
- **The spinning ground:** see `systems/orbits-and-flight.md`, "Built in milestone 1 so far".

Phase B, step 4 (2026-12-09):

- **Bodies on rails:** `src/world/system.ts` (`StarSystem`, `Body`, browser-free). Each body's position relative to its parent comes straight from universe time (`Body.stateAt`, Kepler's equation in `ellipseState`, `src/physics/orbit.ts`), so any moment costs the same. Every orbit goes clockwise, the way Earth spins. The Sun is fixed. Where Earth and the Moon start is in `../data/bodies.csv` (new game at sunrise, Moon high in the west).
- **Spin:** `Body.turnAt(t)`, from universe time. A tidally locked body (the Moon) turns with its orbit's mean motion, phased so its near side faces its parent; on the elliptical orbit it rocks a few degrees either way (libration).
- **Coordinates:** built as nested *body* frames: every body has a frame centred on it and fixed against the stars, and the rocket's position is "which body + x, y in that body's frame" (`Rocket.body`). The star's frame is the star-system level; the surface frame (`arc.ts`) turns with each body. The galaxy level is not built yet (there is one star); it comes with other stars.
- **Drawing relative to the camera:** the camera works in the surface frame of the body the rocket is in. Other bodies are placed relative to it each frame (`Body.relativeTo`), and the camera's position is subtracted before the canvas sees any number.
- **Patched conics:** the rocket switches sphere of influence when it crosses one (`src/physics/soi.ts`), whether stepped, warped or skipped. Warp and skip follow the path from sphere to sphere (`nextSoiChange`), so a time skip through a Moon flyby lands exactly where stepping does (checked by a test). Leaving Earth's sphere puts the rocket on an orbit round the Sun.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes
- **A flying vessel that never ends** (with creative mode's infinite fuel, a rocket hovering at full throttle): after 10 minutes of background flight its engines shut down as if out of fuel, and it carries on from there (`background_flight_limit` in [`../data/simulation.csv`](../data/simulation.csv)).
- **The phone stops the game for the player** (a call, a dead battery, the OS closing the app): treated like any other close. Flying vessels carry on as set. Accepted as foreseeable under pillar 6, since the predicted path was on screen.
- **The phone's clock jumps backwards** (changed by hand, time zone bugs): universe time never runs backwards. The world holds still until real time catches up.
- **The phone's clock jumps forwards** (changed by hand): in milestone 1 this works like a time skip. The server's clock fixes this later.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
