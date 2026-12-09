# Milestone 1: Foundation (creative mode)

**Status:** specified. Build order: [01-build-order.md](01-build-order.md).

## What the player can do

The player spawns as an astronaut on Earth, next to the launch site. Earth orbits the Sun and the Moon orbits Earth, all in real time. In **creative mode** every part is unlocked and free: the player designs a rocket, launches it, flies to orbit or the Moon, lands, gets out and walks around. Vessels left behind stay where they are (or keep orbiting) while the player does something else, or while the game is closed.

This is the base every later system builds on. It has no resources, costs, machines, ecosystem or autopilot.

## How to use this list

Each item is a question that must be answered before this milestone can be built. Each one names the doc the answer goes in. Tick it when the answer is written there; a choice that is hard to undo also gets a decision record. Work through the sections roughly in order: later ones depend on earlier ones.

**Already answered by the prototype** (written into the docs on 2026-12-09, in each doc's "What the prototype already does" section): fixed 120 Hz physics step, inverse-square gravity, orbits on rails above the air, the predicted path with Ap/Pe markers, simple air drag, crash speeds, Earth's terrain, plants and weather, the hand-drawn launch site.

---

## 1. Scale and units → `foundations/scale-and-units.md`

- [x] **Earth:** radius, surface gravity, atmosphere height. The prototype uses 2,200 m, 7 m/s² and 380 m, which gives a 2.5-minute low orbit; the handoff estimated 15–20 minutes. Which is right?
  → **Answered 2026-12-07:** about a 1-minute climb to orbit: radius 30 km, gravity 7 m/s², atmosphere 3 km (~8 min low orbit). In `data/bodies.csv`.
- [x] **Moon:** radius, surface gravity, distance from Earth, orbital period. How long a trip to the Moon takes.
  → **Answered 2026-12-07:** real size and gravity ratios (8.2 km, 1.16 m/s²), a 30-minute trip from low orbit, so 222 km from Earth with a ~2.3 h orbit. In `data/bodies.csv`.
- [x] **Sun:** its gravity (μ), Earth's distance from it, Earth's year. Must fit the 6-hour Mars trip ([0004](../decisions/0004-mars-trip-six-hours.md)) even though Mars isn't in this milestone.
  → **Answered 2026-12-08:** an 8.5 h year at 5,000 km, so the Sun's μ is about 5.27e12 and Mars windows come every ~18 h. In `data/bodies.csv`.
- [x] **Spheres of influence:** how far Earth's and the Moon's gravity "win". Usually computed from the masses and distances.
  → **Answered 2026-12-08:** standard formula, so Earth's is ~340 km and the Moon's ~38 km.
- [x] **Does Earth spin?** If yes: day length, day and night, and the launch site moving under the sky. Spinning also gives rockets free sideways speed at launch and makes "landed" vessels move with the ground. If no: no day/night, simpler. (Decision record.)
  → **Answered 2026-12-08:** yes, once an hour (visible day ~68 min, ground ~52 m/s). Decision [0008](../decisions/0008-earth-spins-once-an-hour.md).
- [x] **Does the Moon spin?** Tidally locked (same face toward Earth), or not.
  → **Answered 2026-12-08:** tidally locked (one spin per ~2.3 h orbit, visible day ~3.15 h).
- [x] **The cheated scale:** how big the astronaut, rocket parts, buildings and trees are against the planet. The astronaut is new: how tall compared to the 105 m prototype rocket?
  → **Answered 2026-12-08:** real sizes everywhere (astronaut 1.8 m); only planets, distances and times are shrunk. To be tuned once seen. In `data/sizes.csv`.

## 2. Time and simulation → `foundations/time-and-simulation.md`

- [x] **The universe clock:** what time 0 is (the epoch), and where "now" comes from in this milestone: the phone's clock, or the server's ([0007](../decisions/0007-server-stores-saves-phone-simulates.md)).
  → **Answered 2026-12-08:** each save starts at universe time 0; the phone's clock through one `now()` function for now. Creative mode gets time warp and time skip for testing ([0001](../decisions/0001-no-time-warp.md)).
- [x] **Coordinates:** the nesting (system → body → local), what each level's position is measured from, and drawing relative to the camera so numbers stay precise far from the Sun.
  → **Answered 2026-12-08:** four nested levels (galaxy → star system → body → surface), positions always relative to a parent, interstellar space beyond each system edge, drawing relative to the camera. Built to scale to a whole galaxy.
- [x] **Bodies on rails:** the Sun is fixed, Earth and Moon follow fixed orbits computed from the clock. Circular or elliptical?
  → **Answered 2026-12-08:** elliptical, at real eccentricities (Earth 0.017, Moon 0.055).
- [x] **Patched conics:** how a vessel switches between the Sun's, Earth's and Moon's spheres of influence, and how the predicted path is drawn across a switch (for example, "Moon encounter in 2 h 10 m").
  → **Answered 2026-12-08:** KSP style, up to 3 patches, encounter and impact markers, and a ghost of any body whose orbital path the vessel passes near, shown where it will be at the closest pass. In `systems/orbits-and-flight.md`.
- [x] **Vessel states:** list every state a vessel can be in (on the ground, flying under power, coasting on rails, in the air, destroyed) and how each one moves when the player isn't watching it.
  → **Answered 2026-12-08:** landed (floating on water counts), on rails, flying, destroyed; a 2.5 km physics bubble around the active vessel.
- [x] **Many vessels at once:** only the vessel being flown is simulated step by step; the rest are on rails or landed. What happens when the player switches away from a vessel that is in the air or under power?
  → **Answered 2026-12-08:** flying vessels the player stops watching carry on with their controls as they were, computed at once until on rails, landed or destroyed.
- [x] **Closing the game mid-flight:** what happens to a vessel that is under power or in the air when the game closes. Pillar 6 says it must not just crash. Freeze it? Treat it as landed or on rails? Refuse to close?
  → **Answered 2026-12-08:** same rule: the vessel carries on. Pillar 6 was redefined ([0009](../decisions/0009-pillar-6-foreseeable-consequences.md)): bad outcomes are fine when the player could have seen them coming.
- [x] **Catch-up:** in this milestone everything is on rails or landed, so catch-up is exact. Define the catch-up step anyway, as the hook later systems plug into.
  → **Answered 2026-12-08:** an event queue sorted by universe time; each system gives `advance(from, to)` and the events it schedules. One function serves opening the game, time skip and the notification timeline.

## 3. Saving → `foundations/persistence.md`

- [x] **What is saved:** the universe seed and epoch, the astronaut (where they are, and whether they are inside a vessel), every vessel (its parts, and its orbit or landed position), saved rocket designs, and the game mode.
  → **Answered 2026-12-08:** as listed, plus the clock (universe time, real time, paused), the event queue, vessel controls and creative settings. In `foundations/persistence.md`.
- [x] **What is not saved:** anything rebuilt from the seed (terrain, plants, clouds).
  → **Answered 2026-12-08:** terrain, plants, clouds and weather, stars and planets, predicted paths. Weather must be worked out from the seed and universe time.
- [x] **Where saves live in this milestone:** on the phone only for now, or on the server from the start? (Asks: is the server part of milestone 1?)
  → **Answered 2026-12-08:** on the device (IndexedDB) with Export / Import; no server ([0010](../decisions/0010-no-server-in-milestone-1.md)).
- [x] **When it saves:** on a timer, on leaving the game, on key events.
  → **Answered 2026-12-08:** every 30 s, on leaving, and on key moments. Several named save slots, each its own universe that keeps running while not loaded.
- [x] **Save versions:** each save carries a format version so older saves can be upgraded later.
  → **Answered 2026-12-08:** a version number plus an upgrade function per format change, run in order on load.

## 4. Platform → `foundations/platform.md`

- [x] **Is the server in milestone 1,** or does it come later, with saves on the phone for now?
  → **Answered 2026-12-08:** no ([0010](../decisions/0010-no-server-in-milestone-1.md)).
- [x] **Devices:** phone portrait only, with desktop for development? Keyboard controls are kept for testing.
  → **Answered 2026-12-08:** portrait phone only; desktop for development with the same view and keyboard controls.
- [x] **Performance budget:** the target frame rate on the S23, and the time a catch-up may take.
  → **Answered 2026-12-08:** 60 fps on the S23, physics 120 steps/s, a week of catch-up in ≤ 2 s. In `data/performance.csv`.

## 5. Glossary → `glossary.md`

- [x] Define at least: body, star, planet, moon, vessel, part, rocket design, astronaut, EVA, stage, sphere of influence, on rails, active vessel, launch site, landed, creative mode, epoch.
  → **Answered 2026-12-08:** all defined in `glossary.md` (30 terms), including that a dropped stage is a vessel.

## 6. The home star system → `systems/star-systems.md`

- [x] **Hand-made or generated?** The home system (Sun, Earth, Moon) fixed by hand like the launch site, or generated from the seed? (Decision record.) Later systems are generated either way; decide how the home system's data fits that format.
  → **Answered 2026-12-08:** the Solar System is hand-made and the same every time; nearby stars are real (real names, known exoplanets); beyond that, generated. Same data format for all ([0011](../decisions/0011-real-neighbourhood-procedural-beyond.md)).
- [x] **What the Sun looks like** in the sky, and whether it lights planets from one side (day and night sides).
  → **Answered 2026-12-08:** 213 km radius (4.9° in the sky, same as the Moon, so eclipses happen). The only light: day and night sides, a dim blue night light, a white-yellow disc with a glow, and dimming during eclipses. In `systems/star-systems.md`.
- [x] **The Moon in Earth's sky,** drawn where it really is in its orbit, as in the concept art.
  → **Answered 2026-12-08:** drawn where it really is, lit by the Sun, so phases and daytime moons come out by themselves.
- [x] **Sunrise and sunset colours** (developer's requirement, 2026-12-08): on planets with an atmosphere, sunrise and sunset colours must be shown accurately in the sky, the air and the clouds. Decide how: real light scattering (blue sky and red sunsets come out of the physics, and other planets' air gives its own colours), or a hand-tuned colour ramp by Sun angle. Also how it stays fast enough on the phone, since the prototype's clouds are pre-painted with the Sun fixed at the upper left.
  → **Answered 2026-12-08:** real scattering, precomputed into a colour table per atmosphere when a save loads; clouds coloured at draw time. In `systems/climate-and-weather.md`.

## 7. The Moon's surface → `systems/planets-and-terrain.md`

- [x] **Moon terrain:** crater style, colours, the crust cross-section, and its seed. No air, plants or weather.
  → **Answered 2026-12-08:** mimic the real Moon: large flat maria, mountains, craters of every scale, real-ish grey layers, fixed seed. In `systems/planets-and-terrain.md` and `data/terrain.csv`.
- [x] **How bodies are described in data,** so Earth and the Moon are two entries of one format (radius, gravity, atmosphere or none, colours, terrain settings).
  → **Answered 2026-12-08:** one format in five groups (orbit, body, atmosphere, surface, life), the same for hand-made, real and generated bodies. In `systems/planets-and-terrain.md`.
- [x] **Is there a landing site on the Moon,** or any flat place to land?
  → **Answered 2026-12-08:** no marked site; the flat maria are the natural landing areas.

## 8. Flight → `systems/orbits-and-flight.md`

- [x] **Fuel:** do rockets use fuel in creative mode? (Recommended: yes, so fuel and Δv matter, with an optional "infinite fuel" setting.) Thrust and fuel use per engine (the rocket equation).
  → **Answered 2026-12-08:** yes, with an infinite-fuel switch in creative. Engines are tuned for fun (roughly KSP feel), with placeholder numbers on the engine parts in `data/parts.csv`, to tune after play testing.
- [x] **Staging:** firing stages in order, decouplers, and what happens to dropped stages (they become separate vessels, or debris that is deleted).
  → **Answered 2026-12-08:** KSP-style stage list and decoupler parts; dropped stages stay as vessels, with "delete all debris" and auto-delete in creative.
- [x] **Rigid vessels:** each vessel is one rigid body, no wobbly joints. (Decision record.) Centre of mass and turning from the parts.
  → **Answered 2026-12-08:** yes, one rigid body per vessel ([0012](../decisions/0012-vessels-are-rigid.md)).
- [x] **Steering:** where turning force comes from (reaction wheels, fins in the air, engines that swivel), and whether the SAS "hold this direction" from the prototype stays free.
  → **Answered 2026-12-08:** turning from parts only: reaction wheels (use electricity), fins in air, gimbaled engines. SAS uses that turning force.
- [x] **Off-centre designs:** what happens when engines are not balanced around the centre of mass.
  → **Answered 2026-12-08:** off-centre thrust spins the vessel; gimbals and wheels fight back; the editor shows the centre of mass and thrust line.
- [x] **Electricity** (added 2026-12-08: reaction wheels use it): what produces it (batteries, solar panels, engines), what uses it, what happens when it runs out, and how it is computed while away.
  → **Answered 2026-12-08:** batteries, fixed solar panels and engine alternators; used by reaction wheels and probe cores; probes lose control when empty; charged at the orbit's average sunlight while away; creative switch is "infinite fuel and power".
- [x] **Breaking:** does the whole vessel explode on a hard hit (prototype), or do single parts break off?
  → **Answered 2026-12-08:** single parts break off at their own crash speed; pieces become separate vessels. Re-entry heating is left for a later milestone.
- [x] **Landing on Earth:** parachutes, or powered landing only?
  → **Answered 2026-12-08:** parachutes (which tear if opened too fast) and powered landings. The air turns with the ground (settles the question left in 0008).
- [x] **Planning burns:** are maneuver nodes (planned burns shown on the map) in this milestone, or only the live predicted path? Getting to the Moon without them is hard.
  → **Answered 2026-12-08:** maneuver nodes are in: two handles (prograde, radial), tap to place, point-at-node SAS; the player does the burn.
- [x] **Docking:** in or out of this milestone. (Recommended: out.)
  → **Answered 2026-12-08:** out of milestone 1.

## 9. Rocket parts → `systems/rocket-parts.md`, numbers in `data/parts.csv`

- [x] **How parts attach in 2D:** stacked top to bottom only, or also on the sides (radial)? Mirror symmetry for side parts? (Decision record; it shapes the whole editor.)
  → **Answered 2026-12-08:** stack plus side parts, mirror symmetry on by default, three stack diameters to start ([0013](../decisions/0013-parts-stack-and-side-attach.md)).
- [x] **The minimum part list.** A suggested start: capsule, 2–3 fuel tank sizes, a launch engine, a vacuum engine, decoupler, nose cone, fins, landing legs, parachute, reaction wheel.
  → **Answered 2026-12-08:** 28 parts: crew capsule, probe core, short and long tanks in three diameters, five engines, decouplers, adapters, nose cones, fins, legs, parachute, reaction wheel, battery, solar panel.
- [x] **Each part's numbers:** size, mass empty and full, attach points, thrust, fuel use, crash speed. These go in `data/parts.csv`.
  → **Answered 2026-12-08:** placeholders in `data/parts.csv`, tuned for fun, to change after play testing. Cost field present but ignored in creative.
- [x] **How parts are drawn:** in code, in the prototype rocket's style, so any stack looks like it belongs.
  → **Answered 2026-12-08:** drawn in code in the prototype's style, shaded from the Sun's direction and tinted at sunset; a body and accent paint colour per design.
- [x] **Crew:** which parts can hold the astronaut, and whether a vessel without one can be flown.
  → **Answered 2026-12-08:** only the crew capsule (1 seat) holds the astronaut; a vessel without crew is flown through a probe core.

## 10. Building rockets → `systems/vehicle-assembly.md`

- [x] **Where building happens:** the astronaut walks into the VAB, or an editor screen opens from anywhere?
  → **Answered 2026-12-08:** walk into the VAB; creative also has an editor button anywhere.
- [x] **The editor on a phone:** how parts are picked, placed, moved and removed with thumbs, on a 360 px wide screen.
  → **Answered 2026-12-09:** top bar, readouts, canvas, part tray with category tabs, pull-up staging panel; drag to add, long-press to move (with what's below), drag to tray to remove, tap for info, undo/redo. In `systems/vehicle-assembly.md`.
- [x] **Readouts:** Δv per stage, thrust-to-weight ratio, total mass.
  → **Answered 2026-12-09:** total Δv (vacuum and at launch), thrust-to-weight at launch, total mass; per stage in the staging panel; centre-of-mass/thrust overlay.
- [x] **Staging editor:** how the player orders stages.
  → **Answered 2026-12-09:** bottom-up stage list with per-stage Δv, TWR and burn time; automatic order by default, drag to change; warnings.
- [x] **Designs:** save, name, load and copy rocket designs.
  → **Answered 2026-12-09:** autosaved; a design library with New, Open, Rename, Copy, Delete, shared by all save slots; Export / Import per design.
- [x] **Rollout:** how a design gets to the pad, whether only one vessel can sit on the pad, and how vessels are removed (recover or delete).
  → **Answered 2026-12-08:** Launch rolls the design to the pad; one vessel on the pad (recover it or cancel); recover any vessel from the vessel list in creative.

## 11. The astronaut → `systems/astronaut.md`

- [x] **Spawn:** where on Earth they appear (next to the VAB?), and where they respawn.
  → **Answered 2026-12-09:** next to the VAB at sunrise; respawn at the same spot.
- [x] **Walking on a round planet:** speed, jumping, slopes, what they can't walk through (buildings, water).
  → **Answered 2026-12-09:** placeholder walk 3 m/s, run 6 m/s, ~1 m jump, 40° slopes. The astronaut walks in front of buildings (a layer above them) and enters by button; deep water blocks.
- [x] **Low gravity:** walking and jumping on the Moon.
  → **Answered 2026-12-09:** from physics: the same jump push everywhere (~6 m hops on the Moon) and grip proportional to gravity.
- [x] **Getting in and out of vessels:** walk up to the capsule, enter, exit. Climbing a ladder or using the tower's swing arm, or simply teleporting in?
  → **Answered 2026-12-09:** only while landed; the astronaut appears at, and disappears into, the base of the vessel.
- [x] **EVA in space:** can they leave a vessel in orbit? If yes, a jetpack and its limits.
  → **Answered 2026-12-09:** out of milestone 1.
- [x] **Danger:** can the astronaut die (falling, explosions, drifting away)? In creative mode, do they just respawn?
  → **Answered 2026-12-09:** dies only if their vessel crashes; then a new astronaut appears at the VAB. One astronaut at a time; several (like KSP) and the astronaut complex come later. Stranding is dealt with later.
- [x] **Look:** how the astronaut is drawn, in the art style of the rocket and launch site.
  → **Answered 2026-12-09:** code-drawn white suit, dark visor, backpack, accent-colour stripe; simple walk cycle; lit by the Sun.

## 12. Screens and controls → `systems/ui-mobile.md`

- [x] **The screens:** walking on the surface, flying, the map (now covering the Sun, Earth and Moon), the rocket editor, a vessel list for switching between vessels, and a save-picker for the named save slots.
  → **Answered 2026-12-09:** save slots, surface, flight, editor, design library, map, vessels, menu, and the creative time bar. In `systems/ui-mobile.md`.
- [x] **Getting between them:** which buttons lead where.
  → **Answered 2026-12-09:** Enter VAB / Board / Get out / Launch as context buttons; Map, Vessels and Menu from surface and flight.
- [x] **Controls per screen:** walking controls (move, jump, enter), flight controls (prototype's, plus staging), map controls (zoom from the surface to the whole system).
  → **Answered 2026-12-09:** walking ◀ ▶ / run / jump / context button; flight: prototype throttle and rotate, hold-to-stage, SAS modes, more readouts; map: pan, pinch, tap to focus or place nodes. Keyboard keys for desktop.
- [x] **The camera:** zooming from a 2 m astronaut to the whole Earth–Moon system, and following the right thing.
  → **Answered 2026-12-09:** a detailed world view (local up, follows the active thing, gentle auto-zoom, detail fading with zoom) and a diagram map (fixed orientation, out to the whole system), joined by a zoom animation.

## 13. Creative mode → `systems/progression.md`

- [x] **What creative mode means exactly:** every part unlocked, no costs, fuel as settled in section 8, the astronaut can't die or respawns at once.
  → **Answered 2026-12-09:** as gathered in `systems/progression.md`. A save slot can change mode, for development (likely revisited later).
- [x] **Is the mode stored in the save,** so later modes (survival) can share the same code?
  → **Answered 2026-12-08:** yes (`foundations/persistence.md`).
- [x] Note in the doc: creative mode deliberately skips pillar 4 ("Do it by hand first"); that pillar applies to the later survival mode.
  → **Done 2026-12-09** in `systems/progression.md`.

---

## Out of this milestone

Re-entry heating and heat shields, EVA in space (the astronaut leaves vessels only when landed), several astronauts and the astronaut complex, rescuing stranded astronauts, resources and deposits, production, logistics, construction (beyond the fixed launch site), the economy, the ecosystem, the autopilot, notifications, other planets and stars, galaxy generation, research and unlocks, docking (unless section 8 adds it), and multiplayer.

Their docs stay at **idea**. Each answer above should still leave room for them, for example by giving parts a cost field that creative mode ignores.

## Decision records this milestone produced

- [0001](../decisions/0001-no-time-warp.md): no time warp, except creative-mode testing tools.
- [0008](../decisions/0008-earth-spins-once-an-hour.md): Earth spins once an hour.
- [0009](../decisions/0009-pillar-6-foreseeable-consequences.md): pillar 6 becomes "Nothing bad happens that you couldn't have seen coming".
- [0010](../decisions/0010-no-server-in-milestone-1.md): no server in milestone 1.
- [0011](../decisions/0011-real-neighbourhood-procedural-beyond.md): the Solar System is hand-made, nearby stars are real, the rest is generated.
- [0012](../decisions/0012-vessels-are-rigid.md): vessels are single rigid bodies.
- [0013](../decisions/0013-parts-stack-and-side-attach.md): parts attach in stacks and on the sides, with mirror symmetry.

## Before building

- [x] Write the behaviour already answered by the prototype into the docs (done 2026-12-09).
- [x] Fill in the Consumes / Produces tables of the systems this milestone touches, and update `../systems-map.md` to match (done 2026-12-09).
