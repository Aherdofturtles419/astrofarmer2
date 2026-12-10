# Glossary

The exact meaning of each game term. Keep it alphabetical. When a doc uses one of these words, it means this.

| Term | Meaning | See |
|---|---|---|
| Active vessel | The vessel the player is flying or looking at right now. | `foundations/time-and-simulation.md` |
| Astronaut | A named crew member the player controls: walks on surfaces, gets into and out of vessels. There will be several, like KSP; in milestone 1 only one exists at a time, and a new one appears at the VAB when one dies. | `systems/astronaut.md` |
| Attach point | A place on a part where another part can join it in the editor: the top or bottom of a stack part (a joint), anywhere along its sides, or the outer face of a side decoupler (a booster). Which ones a part has is the `attach` column of `data/parts.csv`. | `systems/vehicle-assembly.md` |
| Auto-zoom | The world view's camera zooming by itself: out as the vessel climbs and speeds up, in as it lands. A pinch stops it until the player switches vessel. | `systems/ui-mobile.md` |
| Background flight | How a flying vessel nobody is watching moves: worked out at once, step by step, with its controls as they were, until it is on rails, landed or destroyed. Until universe time reaches that moment the vessel is *finishing its flight*: not drawn, and it can't be switched to. | `foundations/time-and-simulation.md` |
| Body | Any natural object with gravity that things can orbit or land on: a star, planet or moon. Has a sphere of influence. | `systems/star-systems.md` |
| Catch-up | Running the world from one universe time to a later one in one go: everything on rails is worked out from the time, flights are finished step by step, and the event queue is applied in time order. Runs when a save slot is opened (last save → now), after time away while open, and for time skip. | `foundations/time-and-simulation.md` |
| Colonist | A person living in a colony. Counted, never controlled: a colony's colonists are one number, its population. | `systems/colonies.md` |
| Colony | A place on a body where colonists live: a population, its stocks of supplies and its buildings, drawn on the surface. Robots build it; colonists arrive once it can support them. | `systems/colonies.md` |
| Context button | The one button that offers what the astronaut can do where they are: ENTER VAB, BOARD a vessel, GET OUT. Hidden when there is nothing. | `systems/astronaut.md` |
| Crash speed | How fast a part can hit the ground and survive (`crash_speed_ms` in `data/parts.csv`). Hit faster, it breaks off; water gives, so parts survive hitting it at twice this. | `systems/orbits-and-flight.md` |
| Creative mode | The game mode of milestone 1: every part unlocked and free, plus time warp, time skip and pause for testing. Stored in the save. | `systems/progression.md` |
| Creative settings | Creative mode's switches, kept in the save slot and set in the ☰ menu: infinite fuel and power, and auto-delete debris (debris is deleted once outside the physics bubble). | `systems/progression.md` |
| Design library | The player's saved rocket designs, kept outside the save slots so every slot sees the same ones. Has its own format version. | `foundations/persistence.md` |
| Debris | A vessel with no crew and no probe core, such as a dropped stage. Creative mode can delete it. | `systems/orbits-and-flight.md` |
| Decoupler | A part that, when its stage fires, splits the vessel in two at that point. | `systems/orbits-and-flight.md` |
| Destroyed | Vessel state: crashed or deleted, and removed from the save. A vessel crashes when the last of its parts breaks, or the last capsule or probe core of one that had one; until then only the parts hit too hard break off. | `foundations/time-and-simulation.md` |
| Device settings | Settings that belong to the phone rather than to a save slot (☰ › THIS DEVICE), such as showing the frame time. Shared by every slot on the device; not exported with a save. | `systems/ui-mobile.md` |
| EC | Electric charge: the unit electricity is counted in. | `systems/rocket-parts.md` |
| Electricity | A vessel resource made by batteries, solar panels and engine alternators, and used by reaction wheels and probe cores. | `systems/orbits-and-flight.md` |
| Eclipse | A body passing in front of the Sun, dimming the light by the fraction of the Sun's disc it covers. Solar: the Moon hides the Sun from part of Earth. Lunar: the Moon passes through Earth's shadow and turns dull red. | `systems/star-systems.md` |
| Encounter | The point where a predicted path enters another body's sphere of influence. | `systems/orbits-and-flight.md` |
| Epoch | Universe time 0: the moment a save's new game was created. | `foundations/time-and-simulation.md` |
| EVA | Extra-vehicular activity: the astronaut outside a vessel. In milestone 1 only on a surface, after leaving a landed vessel; EVA in space comes later. | `systems/astronaut.md` |
| Flying | Vessel state: engines on, in the air, or moving while touching the ground. Moved by step-by-step physics, only inside the physics bubble. | `foundations/time-and-simulation.md` |
| Event queue | The list of future moments sorted by universe time that systems schedule things in. In milestone 1: when each vessel finishing its flight gets there. Saved with the game. | `foundations/time-and-simulation.md` |
| Fuel group | Parts of a vessel joined without a decoupler between them. An engine burns fuel only from tanks in its own fuel group, so each stage burns its own tanks. | `systems/rocket-parts.md` |
| Ghost | A faint drawing of a body where it will be at a future moment on the predicted path (an encounter, or the closest pass to its orbital path). | `systems/orbits-and-flight.md` |
| Highlands | The light grey, heavily cratered, hilly and mountainous ground of a moon, between its maria. | `systems/planets-and-terrain.md` |
| Interstellar space | Outside every star's system edge. Nothing pulls on a ship there, so a coasting ship moves in a straight line. | `foundations/time-and-simulation.md` |
| Landed | Vessel state: resting on the ground or floating on water. Stored as angle + height on the surface, turning with the body. | `foundations/time-and-simulation.md` |
| Launch site | The fixed, hand-made area on Earth with the launch pad and the VAB, where rockets are rolled out and launched. | `systems/vehicle-assembly.md` |
| Leg | One stretch of a planned path: the predicted path up to the first maneuver node, then the path after each node, up to the next. Legs after a node are drawn dashed. | `systems/orbits-and-flight.md` |
| Maneuver node | A planned burn placed on the predicted path, with prograde and radial handles, showing the Δv, burn time and countdown. | `systems/orbits-and-flight.md` |
| Mirror symmetry | The editor's setting that places side parts (and what hangs off them) in pairs, one on each side; the two are each other's *mirror twin* and move, change and stage together. | `systems/vehicle-assembly.md` |
| Mare (plural maria) | A large flat dark plain on a moon: old lava that flooded a basin, with only small craters on it. The natural place to land. On the Moon, altitudes are measured from the maria. | `systems/planets-and-terrain.md` |
| Moon | Any body that orbits a planet. "The Moon" (capitalised) is Earth's moon. | `systems/star-systems.md` |
| Night light | The dim blue light everywhere at night, so night stays playable, brightened by moonlight (or by Earth, seen from the Moon). Never darker than this. | `systems/star-systems.md` |
| On foot | The astronaut outside any vessel, standing or moving on a body's surface (EVA). *Walking* is on foot with the player controlling them; otherwise they stand still. | `systems/astronaut.md` |
| On rails | Vessel state: above the air with engines off. Its position is worked out from universe time (a Kepler orbit, or a straight line between stars). | `foundations/time-and-simulation.md` |
| Phase | How much of a moon's (or planet's) disc looks lit from where you are, from the angle between the Sun and you as seen from it: new, crescent, half, gibbous, full. | `systems/star-systems.md` |
| Part | One building block of a vessel (capsule, fuel tank, engine, decoupler…), with its own numbers in `data/parts.csv`. | `systems/rocket-parts.md` |
| Patch | One piece of a predicted path inside a single sphere of influence. The map shows up to 3. | `systems/orbits-and-flight.md` |
| Pause | Creative mode only: universe time stops, including while the game is closed, until the player unpauses. | `foundations/time-and-simulation.md` |
| Physics bubble | The region within 2.5 km of the active vessel where flying vessels get step-by-step physics. | `foundations/time-and-simulation.md` |
| Planet | A body that orbits a star. Earth is the home planet. | `systems/star-systems.md` |
| Probe core | A part that lets a vessel be controlled without crew. Needs electricity. | `systems/rocket-parts.md` |
| Reaction wheel | Turns a vessel using electricity, in air or in space. Built into capsules and probe cores, and a separate, stronger part. | `systems/orbits-and-flight.md` |
| Recover | Remove a vessel from the game on purpose. In creative mode, any vessel anywhere. | `systems/vehicle-assembly.md` |
| Regolith | The layer of fine grey dust on top of an airless body's ground (5 m on the Moon). | `systems/planets-and-terrain.md` |
| Robot | A machine the player controls or sets to work. The player character is a robot ([0014](decisions/0014-robots-prepare-worlds-for-colonists.md)); the astronaut is replaced by one later. | `systems/astronaut.md` |
| Rocket design | A saved plan of parts and stages, built in the editor. Launching it makes a new vessel. | `systems/vehicle-assembly.md` |
| SAS | Holds the vessel pointing in one direction (hold, prograde or retrograde), using whatever turning force it has. Built into capsules and probe cores; needs electricity. | `systems/orbits-and-flight.md` |
| Save slot | One saved universe, with its own name, seed and epoch. Several can exist; one is played at a time, and the others keep running in real time (catch-up runs when one is opened). Picked in the save-picker (☰). | `foundations/persistence.md` |
| Sector | One square of the grid the galaxy is split into. Its stars are generated from the galaxy seed when first needed. | `systems/galaxy-generation.md` |
| Sphere of influence (SOI) | The region around a body where only its gravity is used (patched conics). Radius = orbit distance × (body's μ ÷ parent's μ)^0.4. | `foundations/scale-and-units.md` |
| Stable | A colony at its capacity with every supply coming in at least as fast as it is used. It stays as it is until the player changes it. | `systems/colonies.md` |
| Stage list | A vessel's ordered list of stages. The Stage button fires the next one. | `systems/orbits-and-flight.md` |
| Stage | A group of parts that fire or separate together, in the order the player sets. | `systems/orbits-and-flight.md` |
| Star | A body at the centre of a star system. The Sun is the home star. Its sphere of influence ends at the system edge. | `systems/star-systems.md` |
| System edge | The boundary of a star system: the star's sphere of influence. Crossing it leads to or from interstellar space. | `systems/galaxy-generation.md` |
| Tier | A step of survival-mode progression, unlocked by a stable colony of enough colonists at a new kind of place (the Moon, another planet, another star…). Unlocks parts and machines for the whole save, permanently. | `systems/progression.md` |
| Time skip | Creative mode only: jump universe time ahead by a chosen amount, using the same catch-up as returning after time away. | [0001](decisions/0001-no-time-warp.md) |
| Time warp | Creative mode only: universe time runs faster than real time while the game is open. Not in normal play. | [0001](decisions/0001-no-time-warp.md) |
| Universe time | Seconds since the save's epoch. Everything on rails is worked out from it. Real time plus an offset that only creative-mode warp, skip and pause change. | `foundations/time-and-simulation.md` |
| VAB | Vehicle Assembly Building, at the launch site. The astronaut walks in to open the rocket editor. | `systems/vehicle-assembly.md` |
| Vessel | Anything built from parts that exists in the world: a rocket in flight, a landed lander, or a dropped stage. Always in one vessel state (landed, on rails, flying or destroyed). | `foundations/time-and-simulation.md` |
