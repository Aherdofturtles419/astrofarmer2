# Orbits and Flight

> Rocket physics, orbits on rails, patched conics, spheres of influence.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | saved vessels | from `persistence` | data |
| Consumes | universe time; catch-up (advance from, to) | from `time-and-simulation` | data |
| Consumes | body positions, gravity (μ), spheres of influence; sunlight and eclipses | from `star-systems` | data |
| Consumes | ground height and slope, water, air density | from `planets-and-terrain` | data |
| Consumes | sunlight colour for drawing vessels | from `climate-and-weather` | data |
| Consumes | part numbers: mass, thrust, fuel, electricity, crash speed, drawing | from `rocket-parts` | data |
| Consumes | creative settings: infinite fuel and power, auto-delete debris | from `progression` | data |
| Consumes | launch: a new vessel on the pad; recover a vessel | from `vehicle-assembly` | event |
| Consumes | board a vessel; get out | from `astronaut` | event |
| Consumes | flight controls: throttle, turn, stage, SAS, nodes; switch vessel | from `ui-mobile` | data |
| Produces | vessel landed (can get out); vessel destroyed with the astronaut inside | to `astronaut` | event |
| Produces | scheduled events: background flight results, battery full | to `time-and-simulation` | event |
| Produces | vessels to save (parts, state, controls, nodes) | to `persistence` | data |
| Produces | vessel readouts, predicted paths, ghosts, maneuver nodes | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Fuel and engines (decided 2026-12-08)
- **Rockets use fuel, in creative mode too.** Creative mode has an **infinite fuel and power** switch for testing (stored in the save's creative settings).
- An engine's thrust burns fuel at a rate set by its **exhaust speed**: fuel used per second = thrust ÷ exhaust speed. The rocket equation follows: Δv = exhaust speed × ln(full mass ÷ empty mass).
- **Tuned for fun, not realism** (pillar 9). Real engine efficiency would make every trip need almost no fuel at this small scale (Moon and back is only ~1,100 m/s of Δv), so engines are made much less efficient: roughly KSP's feel, where staging matters and a Moon trip needs a 2–3 stage rocket.
- The current numbers, on the engine parts in [`../data/parts.csv`](../data/parts.csv), are **placeholders**, expected to change after play testing. Engines are less efficient in air than in vacuum.

### Staging and dropped stages (decided 2026-12-08)
- KSP style: each vessel has an ordered **stage list**. One **Stage** button fires the next stage, which lights its engines, fires its decouplers and opens its parachutes.
- A **decoupler** is a part. Firing it splits the vessel in two at that point; the part below becomes a separate vessel.
- **Dropped stages are vessels** and follow the usual rules: physics inside the physics bubble, then they finish their flight in the background (`foundations/time-and-simulation.md`). A crashed stage is destroyed. One that lands or stays in orbit **remains** as a vessel.
- **Debris** is a vessel with no crew and no probe core. Creative mode has a **"delete all debris"** button in the vessel list, and an **auto-delete debris** setting (☰ menu; built in step 18): debris outside the physics bubble is deleted, so a dropped stage falls away out of sight and is gone (`progression.md`).
- Later (survival): landed or orbiting debris can be recovered for parts or salvage.

### Rigid vessels and turning (decided 2026-12-08)
- **Each vessel is one rigid body** ([0012](../decisions/0012-vessels-are-rigid.md)). Parts set its mass, centre of mass and rotational inertia, which change as fuel drains and stages drop.
- **Turning force comes only from parts:**
  - **Reaction wheels** use electricity. They work everywhere.
  - **Fins** only work in air, and work better at speed.
  - **Gimbaled engines** swivel a few degrees to steer while firing.
- **SAS** (hold direction) uses whatever turning force the vessel has, so with reaction wheels it also uses electricity.
- **Off-centre designs:** thrust that doesn't pass through the centre of mass spins the vessel, as in reality. Gimbals and reaction wheels fight back if they are strong enough; otherwise it tumbles. The editor shows the centre of mass and the thrust line before launch.

### Electricity (decided 2026-12-08)
- **Made by:** a small built-in battery in every capsule and probe core (storage); battery parts (storage); fixed solar panels (only in sunlight: nothing on the night side, in a body's shadow or during an eclipse); and engine alternators (launch engines make a little while firing).
- **Used by:** reaction wheels (while turning, or while SAS holds direction) and probe cores (to control the vessel). Lights and science come later.
- **When it runs out:** reaction wheels and SAS stop. A probe with no power can't be controlled (no throttle, no staging) until its panels charge it. A crewed capsule can still throttle and stage by hand, but has no SAS. The vessel's readout shows a countdown ("Battery empty in 4 m"), so running out is never a surprise (pillar 6).
- **Offline:** landed and on-rails vessels don't steer, so they use nothing. Solar panels charge them at the average sunlight of their orbit (the shadowed fraction comes from geometry) until full; "battery full" is a scheduled event. Flying vessels: the background flight simulates power step by step.
- **Creative:** the infinite-fuel switch becomes **infinite fuel and power**.

### Breaking (decided 2026-12-08)
- **Parts break one at a time**, KSP style. Each part has its own crash speed (in `../data/parts.csv`): landing legs take a lot, engine bells very little.
- On impact, only the parts hit faster than their crash speed are destroyed. If that cuts the vessel in two, each piece becomes its own vessel, as when a decoupler fires.
- A vessel with no parts left is destroyed.
- **No re-entry heating in milestone 1:** air only slows vessels down (drag). Heat shields and burning up come in a later milestone.

### Landing and air (decided 2026-12-08)
- **Parachutes:** a parachute part opens when its stage fires, or with its own button. It **tears** if opened faster than its tear speed (placeholder on the parachute part in `../data/parts.csv`), so the player lets drag slow the vessel first. Landing in water under a parachute is safe (floating counts as landed). Powered landings work everywhere, and are the only way on bodies with no air, like the Moon.
- **The air turns with the ground** (as in reality): drag is measured against air moving with the body's spin. A vessel standing on the ground feels no wind; launching eastward still gains the ground's speed. Weather winds on top of this belong to `climate-and-weather.md`.

### The predicted path across spheres of influence
KSP style, decided 2026-12-08. Numbers in [`../data/map.csv`](../data/map.csv).

- The predicted path shows up to **3 patches** ahead (for example Earth orbit → Moon flyby → back to Earth). Each patch is drawn in its own colour.
- **Encounter markers** where the path switches sphere of influence, with a countdown: "Moon encounter in 2 h 10 m", "Leave Moon SOI".
- Each patch shows its own **Ap and Pe**, with height. If the path hits a surface, an impact marker with a countdown ("Impact in 31 m").
- **Ghosts:** when a patch passes close to a body's orbital path (within 2× that body's sphere of influence), a ghost of the body is drawn where it will be at the moment the vessel is closest to that orbital path. With a real encounter, the ghost shows where the body will be on arrival. Without one, it shows by how much the vessel will miss, and whether it is early or late.
- All of this is worked out from orbit elements and universe time, so it costs nothing to keep correct while the game is closed.

### Maneuver nodes (decided 2026-12-08)
- In milestone 1, so trips to the Moon can be planned (pillar 7, "Plan, then let it fly"). Later, the autopilot carries them out.
- In 2D a node has only **two handles:** prograde / retrograde (speed up or slow down along the path) and radial in / out (toward or away from the body).
- **Tap the predicted path** to place a node; drag its handles with a thumb. The path after the node (with encounters, ghosts and Pe) updates live.
- Each node shows the Δv needed, the burn time and a countdown ("Burn in 4 m 12 s"). In flight, a marker shows which way to point, and SAS has a **point at node** mode.
- Several nodes in a row are allowed. Nodes are saved with the vessel.
- With no autopilot yet, the player does the burn. A missed node stays a plan; nothing happens on its own.

**Docking** is not in milestone 1.

### What the prototype already does
Built in milestone 0 (the one-planet prototype). Tuning values are in `src/config.ts` under the names given. Where a milestone 1 decision changes it, that is noted.

Code: `src/physics/rocket.ts`, `orbit.ts`, `trajectory.ts`, `src/render/overlay.ts`, `particles.ts`, `src/ui/hud.ts`.

- **Gravity:** inverse-square from one planet's centre (`MU`).
- **Thrust:** a fixed thrust-to-weight ratio of 2 (`THRUST_TO_WEIGHT`), no fuel. *Milestone 1: thrust and fuel come from parts.*
- **Air drag:** air density falls off exponentially with height (`AIR_SCALE_HEIGHT`) and reaches exactly zero at the top of the atmosphere (`ATMOSPHERE_HEIGHT`). Drag grows with density × speed², tuned so a falling rocket tops out near 70 m/s (`SEA_LEVEL_DRAG`). *Milestone 1: drag is measured against air turning with the ground.*
- **Turning:** rotate controls spin the rocket at a set acceleration up to a top turn rate (`TURN_ACCEL`, `MAX_TURN_RATE`); when released, a free SAS damps the spin (`SAS_DAMPING`). The rocket can't turn while standing on the ground. *Milestone 1: turning force comes from parts, and reaction wheels use electricity.*
- **Ground contact:** points around the rocket's outline are tested against the terrain; contact pushes back with a small bounce and friction (`GROUND_BOUNCE`, `GROUND_FRICTION`).
- **Landed:** both fin tips down, nearly still, and thrust below weight.
- **Crashing:** fins and engine bell survive up to `CRASH_SPEED_LEGS`; any other point up to `CRASH_SPEED_BODY`; lying on its side for 0.6 s also counts. A crash destroys the whole rocket, with an explosion, and it is back on the pad after `RESET_DELAY`. *Milestone 1: parts break one at a time; no automatic reset.*
- **Predicted path:** the coasting path is worked out from the current orbit and drawn with Ap and Pe markers and an impact cross; escape paths are cut off at 5 planet radii. *Milestone 1: patches across spheres of influence, ghosts, maneuver nodes.*
- **On screen:** readouts (altitude, speed, vertical and horizontal speed, Ap, Pe), an attitude dial (sky/ground, nose direction, direction of travel), an arrow marking the rocket when it is too small to see, engine smoke in the lower air, and an explosion with flying pieces and camera shake.

### Built in milestone 1 so far
Phase A of [the build order](../milestones/01-build-order.md), 2026-12-09.

- **Earth at 30 km** (step 1): the prototype rocket keeps a thrust-to-weight of 2; the air (3 km, scale height 550 m, sea-level terminal speed 160 m/s, `EARTH` in `src/config.ts`) is tuned so a gravity turn reaches orbit in about 61 s. Δv to a 3.1 km orbit: about 630 m/s launching east, 727 m/s west (checked by a test).
- **Two frames** (step 3, `src/world/arc.ts`): physics and orbits live in the *space frame*, fixed against the stars; the ground, the air and everything drawn live in the *surface frame*, which turns clockwise with Earth once an hour (`Planet.turnAt(t)`, worked out from universe time). Clockwise is "east": the way rockets lean after launch.
- **Landed** rockets turn with the ground exactly (`Rocket.ride`), whether stepped, warped or skipped. Ground contact, friction and the landed check all measure speeds against the moving ground; drag is measured against the air, which turns with the ground.
- **The predicted path** checks for impact against the ground where it will be when the rocket gets there. In flight it is drawn over the ground the rocket will pass over, so the ✕ is the real landing spot; on the map it is drawn as the orbit is in space, and the map turns with the stars, so the orbit stays still and Earth turns under it.
- **Readouts:** like KSP's navball, speeds and the direction-of-travel ring are relative to the ground in the air and relative to the stars above it (the label reads SURFACE SPEED or ORBIT SPEED).

Phase B, step 4 (2026-12-09):

- **Any body:** the rocket's gravity, ground, air and spin come from the body whose sphere of influence it is in (`Rocket.body`, a `Body` from `src/world/system.ts`), not from Earth-only constants. The prototype rocket's thrust is fixed, so on the Moon it is about 12× its weight.
- **Spheres of influence** (`src/physics/soi.ts`): radius = orbit distance × (μ ÷ parent's μ)^0.4 (Earth ~339 km, Moon ~38 km). A coasting path leaves a sphere when it crosses its edge (worked out exactly from the orbit) and enters a moon's when it comes within the moon's sphere (found by stepping through time, each step as long as the gap could possibly close, then halving). The rocket's position and velocity are then re-expressed relative to the new body; the nose direction stays as it is.
- **On rails on an airless body:** above the tallest ground plus a clearance (`airless_rails_clearance` in `../data/simulation.csv`); warp and skip stop there ("near the ground").
- **Readouts on an airless body:** speeds against the ground below 15% of the body's radius (about 1.2 km on the Moon), against the stars above (`AIRLESS_SURFACE_SPEEDS`). The status names the body when it isn't Earth ("ORBIT · MOON"), and a message marks each sphere-of-influence change.
- **The predicted path** follows the patches (`predictPath`, up to 3), each drawn round its own body, placed where that body will be when the ship enters the patch; patches have their own colours. Markers, ghosts and the map come in step 5.

Phase B, step 5 (2026-12-09):

- **Path markers:** each patch shows its Ap and Pe; where it ends, a ring with "Moon encounter · 25 min" or "Leave Moon SOI · 44 min"; an impact cross with "Impact in …". Later patches that are small on screen keep their markers but drop the words, so they don't pile up (zoom in or tap the body to read them).
- **Ghosts** (`src/physics/ghosts.ts`): where a moon will be when the path gets near it. With an encounter, a faint copy of the moon and its sphere at the moment of entry. Without one, when a patch passes within `ghost_near_orbit` × the moon's sphere radius of the moon's orbital path (`../data/map.csv`), the copy shows where the moon will be as the ship crosses, with "Moon: miss 30 km, 4 min early". Early means burn later (or slower); late means burn sooner.
- **The first Moon trip** is checked by a test: from a 3.6 km orbit, burn prograde a little before the Hohmann departure point until the map shows an encounter (about 10 s at full thrust), coast about half an hour into the Moon's sphere, burn retrograde at the Moon periapsis until captured, and still be in orbit a day later.

Phase D, step 9 (2026-12-09):

- **A vessel's numbers come from its parts** (`src/vessel/assembly.ts`, `Assembly`; decision 0012): mass, centre of mass, inertia, height and width, drag area, thrust and the points that can touch the ground are summed from the parts and recomputed as fuel burns. The physics (`Rocket` in `src/physics/rocket.ts`) keeps its outside (`step`, `jump`, `standAt`, events) and reads these instead of fixed constants. When fuel drains, the parts stay where they are and the centre of mass, which the physics follows, moves among them.
- **Fuel and engines** work as in `rocket-parts.md` ("How the numbers work"). Engines in stage 0 are lit at rollout, so full throttle on the pad lifts off. When the lit engines' fuel groups run dry, the thrust stops, a **flameout** event shows "OUT OF FUEL", and a coasting vessel goes on rails even with the throttle up.
- **Infinite fuel and power:** `INFINITE_FUEL_AND_POWER` in `src/config.ts` (off), per vessel (`Rocket.infiniteFuel`), and `debug.infiniteFuel()`. The creative settings menu comes in step 18.
- **Air drag** grows with the vessel's drag area per kilogram: a = drag strength × air density × speed² × (area ÷ mass) ÷ the prototype's (area ÷ mass), so the body's terminal speed in `../data/atmospheres.csv` is the full prototype's, and an empty stage falls faster. Drag ignores which way the vessel faces, for now.
- **Crash speeds per part:** a vessel is destroyed when any point touching the ground hits faster than its own part's crash speed (engine bells 4 m/s, tanks 8 m/s, legs 12 m/s), or when it lies on its side. *Replaced in step 12: parts break off one at a time instead, and lying on its side is allowed.* Standing still needs points down on both sides of the centre of mass. A wreck lies where it fell and turns with the ground.
- **The prototype rebuilt from parts:** about 91 t, thrust-to-weight 1.41, Δv 845 m/s at sea level and 1,014 m/s in vacuum. Flown well it reaches orbit in about a minute with about 15% of its fuel (320 m/s) left: enough to reach the Moon's sphere of influence, not enough to land there and come back. Δv to orbit: about 660 m/s east, 760 m/s west (checked by tests).
- **Readouts:** a fuel panel above the throttle shows the fuel the lit engines can reach (share of the vessel's full load) and the Δv it gives at the current air density (∞ with infinite fuel).

Phase D, step 10 (2026-12-09):

- **Staging** (`Rocket.fireStage` in `src/physics/rocket.ts`): firing stage n lights its engines and fires its decouplers. Each decoupler takes everything hanging below it (or beside it, for a side decoupler) away as a new vessel. Both pieces keep the velocity of their own point of the turning vessel, and are pushed apart along the line between their centres of mass at `DECOUPLE_SPEED` (1.5 m/s) in all, the lighter piece faster. The piece that can be flown keeps the name; the other is named "… debris". Deterministic: the same staging always gives the same pieces.
- **Many vessels** (`Fleet` in `src/sim/fleet.ts`, browser-free): the active vessel and every vessel within the physics bubble of it (same body, 2.5 km) get step-by-step physics, landed ones included (cheap: they ride with the ground). Others are brought to universe time each frame when they're landed or on rails (exact), or finish their flight in the background (`foundations/time-and-simulation.md`). A destroyed vessel other than the active one is removed, with an explosion if it is in view.
- **Debris has no SAS:** nothing aboard steers it or stops it turning, so it tumbles with the spin it had.
- **The Moon rocket** (`MOON_ROCKET` in `src/vessel/design.ts`): a second built-in design with two stages. About 93 t, thrust-to-weight 1.39, Δv about 550 + 1,020 m/s in vacuum. A test flies it to orbit (the first stage drops at about 3.5 km, falls and is destroyed out of sight) with about 870 m/s left.
- **Δv readout:** the sum over every stage left: the current stage at the air density where the vessel is, later stages in vacuum.

Phase D, step 11 (2026-12-09):

- **Turning from parts** (`Rocket.updateSpin`): the spin rate changes by torque ÷ moment of inertia. Torque comes from thrust that misses the centre of mass (always), and from the controls when someone flies the vessel: fins (in air, stronger with speed), the firing engines' swivelling bells (thrust × sin(gimbal) × distance from the centre of mass) and reaction wheels (with power). The controls ask for a spin rate and get as much torque towards it as those give (`CONTROL_TAU`); the wheels make up only what the fins and bells can't, and use electricity for it. Part numbers in `rocket-parts.md`.
- **What that feels like:** the prototype on the pad's launch engine turns at about 0.3 rad/s² while firing, much more at speed in the air, and only about 0.04 rad/s² coasting in space on its capsule's wheel: big rockets turn slowly in space unless they carry a reaction wheel part. The top turn rate the controls ask for is still `MAX_TURN_RATE`.
- **SAS** (`Rocket.sas`): off, hold, prograde, retrograde (node added in step 17). It asks for a spin rate that brakes in time to stop on target with 60% of the turning force (`sasRate`, `SAS_BRAKE`; v² = 2·a·d). Hold keeps the direction the nose will settle at once the current spin is braked; prograde and retrograde follow the motion as the readouts measure it (through the air low down, round the orbit higher up). Turning by hand overrides SAS; letting go hands back to it. SAS needs a part with it (capsule, probe core) and power. Debris has none.
- **Electricity** (`Rocket.updatePower`): stores in capsules (50 EC), probe cores (10 EC) and batteries (200 EC). Engine alternators and solar panels charge them; reaction wheels and probe cores (while flying, not landed) use them. The Sun is looked up every `SUN_CHECK_INTERVAL` with `SkyProbe` (`src/world/sunlight.ts`), so night, shadows and eclipses all count. A **powerOut** event shows "OUT OF POWER".
- **No power:** a probe can't be flown at all: no throttle (the engines stop), no turning, no staging, until its panels charge it. A crewed capsule can still throttle, stage and turn by hand with fins and engine bells, but has no SAS and no reaction wheels.
- **During warp, skip and time away** (a jump), nothing is used (landed and coasting vessels don't steer), and solar panels charge the batteries at the average of the sunlight at evenly spread moments of the jump (up to 48), worked out from where the vessel was on its path. Exact for landed vessels; for a jump across spheres of influence the end of the jump stands in for the rest.
- **The probe** (`PROBE` in `src/vessel/design.ts`): a third built-in design, a small probe core with two solar panels and no battery part. On the night side of a low Earth orbit it runs flat; tumbling on into daylight, its panels wake it up (checked by a test).

Phase D, step 12 (2026-12-09):

- **Breaking, one part at a time** (`Rocket.collide` and `breakParts` in `src/physics/rocket.ts`): when a point touching the ground hits faster than its own part's crash speed, that part breaks off, the hardest-hit first. Crumpling takes up the part's crash speed's worth of the blow: the whole vessel's approach slows by that much, through its centre of mass (so a snapping leg doesn't flip the lander by itself). Then the next part is checked, up to 32 in one step. So a hard landing strips a vessel from the bottom up, and the parts that touch first (legs, then engine bells) protect the rest. A **broke** event names the parts ("LANDING LEGS BROKE, hit at 15 m/s") with a small burst of fire and bits where each was.
- **When the whole vessel is destroyed:** when the last part would break, or the last capsule or probe core of a vessel that had one. Then it crashes as before (explosion, CRASHED). Debris without a command part goes on breaking until nothing is left.
- **Pieces become vessels:** when a broken part held others (parts hang off their parents, so losing a tank in the middle leaves what hung below it on its own), each piece no longer joined to the part that flies the vessel drifts off as a new vessel, with no push (`Assembly.pieces`, `Rocket.spawned`, taken by the `Fleet` with a "separated" event). The vessel keeps the piece with the crew, else a probe core, else the heaviest. Deterministic: no randomness, the same fall always breaks the same parts (checked by a test).
- **Lying on its side is allowed:** the "tipped over for 0.6 s = crash" rule is gone. Standing still with points down on both sides of the centre of mass, measured along the surface, counts as landed, upright or not.
- **Landing legs** are just parts whose feet reach lowest and whose crash speed is high (12 m/s): the Lander (below) survives 11 m/s on the Moon untouched; at 14–20 m/s one leg snaps, the lander rocks onto its engine bell and slowly topples onto its side, in one piece; much faster, the parts break one by one and then the capsule.
- **Water** (`Terrain.waterLevel`, Earth's lakes): a lake's surface holds a vessel up like ground, level and facing straight up, with less friction (`WATER_FRICTION`). Parts survive hitting it at `WATER_CRASH_FACTOR` (2) × their crash speed. Floating counts as landed. No sinking, waves or drifting yet.
- **Parachutes** (`Rocket.openChutes`, `updateChutes`): a stage opens its parachutes when it fires, and the CHUTES button opens any packed ones. Each opens over `CHUTE_OPEN_TIME` (2 s); while opening, an airspeed over its `tear_speed_ms` (250 m/s) tears it (a **chuteTorn** event; it is gone). Opening waits for air. An open canopy adds its `chute_area_m2` (40 m² each, times how far open) to the vessel's drag area, and pulls back against the air at the point it's tied to, so the vessel swings to hang below it (at most `CHUTE_MAX_SPIN_ACCEL`). A capsule under two comes down at about 7 m/s at sea level.
- **Designs:** the Moon rocket gains a stage 2: a decoupler under the capsule and two parachutes, so the capsule comes home alone under canopies. Δv about 1,430 m/s (the extra parts weigh). A fourth built-in design, the **Lander** (`LANDER`): a capsule on a medium tank and vacuum engine, standing on two legs whose feet reach 0.25 m below the bell.
- **Background flight:** parts can break while a vessel finishes its flight unseen; the pieces join the fleet at the moment they broke off and finish their own flights.

Phase F, step 17 (2026-12-09):

- **A node** (`ManeuverNode` in `src/physics/nodes.ts`, browser-free): a universe time, a prograde and a radial Δv (m/s), and the body and state it was planned around. Prograde is along the velocity at the node, radial out is away from the body, at right angles to it. When a node is placed or edited, the state just after the burn (its **target**) is worked out once and kept; it is not recomputed as the ship flies, so the plan stays put while the player burns towards it.
- **The plan** (`planPath`): the predicted path is cut at the first node still ahead; each node's target is propagated on to give the next **leg** of patches (drawn dashed, in their own colours, with their own Ap, Pe, encounter and ghost markers). Several nodes in a row chain: a later node is placed on the leg before it. The path predictor and the propagator are the ones from step 4, so an encounter planned this way is the one the ship will fly into.
- **What is left to burn** (`burnLeft`): the target velocity minus the ship's velocity at the node moment, as prograde and radial parts and a direction to point. Before the node the ship's coasting path is followed forward to the node; once it is passed, the ship's orbit is traced back to the node moment, so a burn started early or finished late still counts towards the same plan. The node is **done** when less than `NODE_DONE` (0.5 m/s) is left, or when what is left starts to point backwards while the engines are firing (an overshoot); a "BURN COMPLETE" message shows and the node is removed. A node that is passed with nothing burnt stays a plan until deleted.
- **Burn time** comes from the vessel's current thrust and mass (Δv × mass ÷ thrust, ignoring the fuel burnt on the way). The countdown counts to half the burn time before the node, so the burn is centred on it.
- **SAS NODE** (`Rocket.nodeAngle`): points at what is left of the first node's burn, updated every frame; with no node it holds. The attitude dial shows the node direction as a blue ring with a cross.
- **Checked by tests** (`src/physics/nodes.test.ts`): a prograde node raises Ap on the plan; the whole node is left before it and about nothing after an ideal burn; the plan stays put during an early burn; a two-node Hohmann transfer circularises; a passed node stays a plan; a node slid round a low orbit with the Hohmann Δv finds a Moon encounter (the step's try-it). The shots fly a 40 m/s node with SAS NODE and full throttle: the orbit flown matches the plan's Ap within 1%.
- **Offline:** nodes are plans against universe time and never fire on their own, so time away changes nothing about them. A vessel that coasts past its node while the game is closed has a passed node waiting, as it would at 1×.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
- *Built (step 9):* the fuel panel (FUEL %, bar, ΔV) sits above the throttle bar on the right, out of the thumbs' way. It turns amber below 15% and red when empty.
- *Built (step 10):* STAGE above the rotate buttons; VESSELS under RESET opens the vessel list (see `ui-mobile.md`). Other vessels in the same sphere are drawn in the world view, not yet on the map.
- *Built (step 11):* the SAS button above STAGE (tap to cycle; red "NO POWER" when it can't work; hidden on debris), and a POWER row with a bar under ΔV in the fuel panel, with a "flat in 2 min" countdown while draining.
- *Built (step 12):* a CHUTES button above SAS while there are packed parachutes (C on the keyboard); open canopies drawn trailing behind the vessel; messages for parts breaking and parachutes opening or tearing.
- *Built (step 17):* maneuver nodes on the map and in flight; see `ui-mobile.md` (Map) for the handles and the node panel.

## Edge cases and failure modes
- **Throttle up with no fuel:** no thrust; the vessel counts as coasting, so warp and skip work.
- **Fuel running out mid-step:** the last step gives only the share of thrust the remaining fuel pays for, so the fuel used is exact.
- **Staging on the pad:** allowed. The pieces separate where they stand; vessels don't collide with each other, so the top half falls through the bottom half to the ground.
- **Switching to debris:** allowed, to watch it. It can't be throttled, turned or staged.
- **A decoupler at the very top** (nothing above it): it falls away with everything, so nothing splits.
- **Warp with a vessel flying in the bubble:** on-rails warp only checks the active vessel; a flying vessel nearby then finishes its flight in the background.
- **Lopsided designs:** if thrust off the centre of mass is stronger than the vessel's bells and wheels, it tumbles even with SAS on (checked by a test). The editor's centre-of-mass and thrust overlay (step 15) is how the player sees this coming.
- **A probe flat with its engines on:** the throttle drops to 0 and stays there; the player sets it again once power is back.
- **Breaking on landing, then tipping:** a lander that loses a leg on one side may topple. It stays landed on its side; there is no way to stand it back up yet.
- **Crumpling is generous:** every part that breaks slows the vessel by its whole crash speed, however light the part, so a capsule can survive a fall that strips everything else off (a 60 m fall onto its side leaves the prototype's capsule; 600 m doesn't). Tune with the parts' crash speeds if it feels too kind.
- **Parachutes on a heavy vessel** barely slow it: two canopies hold a capsule, not a capsule with its tank and engine. That's why the Moon rocket drops them first.
- **A node behind the ship** (placed, then the ship coasts past it): it stays, with "BURN NOW · late …", and SAS NODE still points at what is left. Burning late reaches a different orbit from the plan; the player deletes it or burns anyway.
- **Switching vessel** keeps every vessel's nodes; the node panel and selection belong to the vessel being flown.
- **Standing on the ground:** no turning (the ground holds it), and SAS forgets its hold direction, so it holds whatever direction it lifts off in.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- **Power during warp (not blocking):** a coasting probe uses nothing during on-rails warp or skip, but at 1× its probe core drains. So warping through the night saves a probe that would run flat at 1×. Fine for creative mode; survival may want the probe core's drain counted in jumps too (net of the average sunlight).

## Out of scope
