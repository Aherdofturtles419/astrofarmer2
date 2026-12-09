# Rocket Parts

> The parts catalog: what each part does and what it costs.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built --> in progress: `src/vessel/` (milestone 1 steps 9–12)
**Last reviewed:** 2026-12-09

## Purpose
Parts are the building blocks of every vessel. The player picks them for what they do (hold fuel, push, steer, store power, land) and pays for them in mass, so every design is a trade-off: more fuel means more weight to lift. The catalog is small and readable on a phone; every number is visible on the part's info card.

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Produces | part definitions (data/parts.csv) | to `vehicle-assembly` | data |
| Produces | part numbers: mass, thrust, fuel, electricity, crash speed, drawing | to `orbits-and-flight` | data |

## State
Nothing of its own. The catalog is data (`../data/parts.csv`), the same in every save. What a vessel's parts are doing (fuel left in each tank, which engines are lit, which parts are broken) is vessel state, saved by `orbits-and-flight`.

## Offline behavior
Not applicable: the catalog doesn't change. Fuel burns only while a vessel is *flying*, which the background flight covers (`foundations/time-and-simulation.md`).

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

### Real-sized parts, and the prototype rocket (decided 2026-12-09)
Parts keep the real sizes in `parts.csv` (the developer chose this at the start of step 9). So the old 105 m, 17 m wide prototype rocket is gone: rebuilt from parts, the same design is a capsule on two long medium tanks with a medium launch engine and fins, 17.5 m tall and 3 m wide (the reference design above). The camera's ground view follows the vessel's size (11 × its height), so any vessel fills about the same share of the screen at launch; the launch tower and swing arms are drawn to fit the vessel on the pad.

### How the numbers work (decided 2026-12-09, step 9)
- **Units in the code** are SI: thrust in newtons and torque in newton-metres (the CSV gives kN and kN·m), masses in kg, lengths in m.
- **Fuel** = mass full − mass empty. There is one kind of fuel (no separate oxidiser).
- **Engines:** thrust is the same in air and in vacuum; what changes is the fuel it costs. Fuel used per second = thrust ÷ exhaust speed, and the exhaust speed slides from `ve_vacuum` to `ve_sea_level` as the air thickens (by relative air density, 0 in space, 1 at sea level). So a vacuum engine fired low down pushes as hard but drinks its fuel three times as fast.
- **Fuel groups:** parts joined without a decoupler between them form a fuel group. An engine burns fuel only from tanks in its own group, so each stage burns its own tanks. Within a group, every tank drains in proportion, so the centre of mass moves smoothly.
- **Side parts** have no diameter; how far they stick out sideways is `reach_m` in the `stats` column (added 2026-12-09).
- **Pointed tops:** a nose cone or capsule on top halves the frontal area the air pushes on (`DRAG_NOSE_FACTOR` in `src/config.ts`).

### Turning and electricity numbers (decided 2026-12-09, step 11)
- **Built-in reaction wheels use electricity too:** `wheel_ec_per_s` added for the capsule (0.5) and the probe core (0.1), the EC/s at full torque. Wheels use it in proportion to the torque they give.
- **Fins:** `fin_area_m2` (2 per fin). The torque they can give = ½ × air density × speed² × fin area × the fin's distance from the centre of mass along the vessel.
- **The probe core** stores 10 EC and uses 0.08 EC/s to stay in control (was 20 and 0.05), so a probe without a battery part runs flat during one night in low Earth orbit (about 170 s of shadow).
- **Engine alternators** make their `alternator_ec_per_s` at full thrust, in proportion to the thrust.
- **Solar panels** give `solar_ec_per_s` × the share of the Sun's disc that can be seen × the cosine of the angle between the panel's face and the Sun. A panel faces out from the side it is on, so with one on each side, one faces the Sun at a time. The Sun's distance doesn't count yet (only one star system, at Earth's distance).

### Breaking and parachute numbers (decided 2026-12-09, step 12)
- **Parachutes:** `chute_area_m2` (40 each) is the open canopy's drag area. Two bring a crew capsule down at about 7 m/s at sea level, half its crash speed. `tear_speed_ms` (250) is the airspeed above which one tears while it opens.
- **Crash speeds** are unchanged, but now each one is the speed at which that part alone breaks off; crumpling takes up that much of the blow (`orbits-and-flight.md`, step 12).

### Built in milestone 1 so far
Step 9 (2026-12-09):

- **The catalog:** `npm run parts` (`scripts/parts-table.mjs`) copies `parts.csv` into `src/vessel/partTable.ts`, so the game, the tests and a later server read the parts without reading files; a test fails if the two differ. `src/vessel/parts.ts` turns each row into a typed `PartDef`, with a `kind` (capsule, tank, engine, fins…) that decides how it behaves and is drawn.
- **Electricity** is stored per part, like fuel (`LivePart.charge`): every store fills and drains in proportion, and when a decoupler fires the stores go with their parts.
- **Drawing:** every part kind has a drawing in `src/render/rocketDraw.ts` (tanks with roll-pattern bands, engine bells, capsule with window, probe core, decouplers, adapters, nose cones, fins, legs, parachute canister, battery, solar panel, reaction wheel); side parts behind the stack, seams between stack parts, one flame per lit engine sized from its bell. Paint colours come with the editor (step 15).

## Mobile UI
The part info card and the part tray belong to the editor (`vehicle-assembly.md`, step 15). In flight, parts show only through the vessel's readouts (fuel, Δv).

## Edge cases and failure modes
- **A vessel with no engine** has no thrust and 0 Δv; the throttle does nothing.
- **A group of engines with no tanks** (an engine straight under a decoupler) never lights usefully: its Δv is 0. The editor's staging warnings (step 15) should flag it.
- **The CSV changes** but `npm run parts` isn't run: the parts test fails, so it can't go unnoticed.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- Are the placeholder sizes right on the phone? A 3 m rocket on the big pad (sized for the old 105 m rocket) looks small; the pad could shrink, or bigger part sizes could come later (`sizes.csv` already expects them).

## Out of scope
- Separate fuel and oxidiser, fuel transfer between tanks, cross-feed between stages (asparagus): not in milestone 1.
- Air drag that depends on which way the vessel faces: drag is nose-first area only, for now.
