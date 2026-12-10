# Astronaut

> The player character: EVA, walking, manual gathering, inventory.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** milestone 1 part built: `src/sim/astronaut.ts` (movement), `src/render/astronautDraw.ts` (look), walking mode in `src/game.ts`. Manual gathering and inventory are later milestones.
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->
The astronaut is the player's own person in the world: someone small standing next to big rockets and buildings. They walk to the VAB to build, walk out to the pad and climb aboard, and after a Moon landing they get out and hop around in the low gravity. That last moment is milestone 1's goal. Later the astronaut gathers resources by hand and carries an inventory (not in milestone 1).

**Becoming a robot:** [0014](../decisions/0014-robots-prepare-worlds-for-colonists.md) replaces the astronaut with a robot the player controls. Milestone 1 keeps the astronaut; which robot, and whether this system is renamed, is open (concept sheet: `../../reference_material/robot_concepts/`).

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | saved astronaut | from `persistence` | data |
| Consumes | gravity; the Sun's direction | from `star-systems` | data |
| Consumes | ground height and slope, water | from `planets-and-terrain` | data |
| Consumes | sunlight colour for drawing the astronaut | from `climate-and-weather` | data |
| Consumes | astronaut put by the VAB when their vessel is recovered | from `vehicle-assembly` | event |
| Consumes | launched with the astronaut aboard | from `vehicle-assembly` | event |
| Consumes | vessel landed (can get out); vessel destroyed with the astronaut inside | from `orbits-and-flight` | event |
| Consumes | walking controls | from `ui-mobile` | data |
| Produces | enter the VAB | to `vehicle-assembly` | event |
| Produces | board a vessel; get out | to `orbits-and-flight` | event |
| Produces | astronaut to save (name, position) | to `persistence` | data |
| Produces | astronaut position; context buttons | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
Saved with the slot (save format 3, `SavedAstronaut` in `src/save/format.ts`):
- Name, and which astronaut of the save this is (`serial`: 1 for the first, 2 after the first dies...), which picks the next name.
- Where they are: the vessel they are inside (its place in the save's vessel list), or on foot: the body, arc position and height of the feet in that body's surface frame.
- Whether the player is walking them (on foot and controlled) or flying a vessel while they stand.
- The accent colour of the design they last flew (the stripe on their suit).

**Not saved:** speed and the walk cycle; an astronaut saved mid-jump comes back standing on the ground under where they were.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
**Calculable for any moment.** Inside a vessel, the astronaut goes wherever the vessel goes (the vessel's own offline behavior). On foot, they **stand still** where they were while the game is closed, as a landed vessel does: their position is an arc position and height in the body's surface frame, which turns with the body, so it is right at any universe time with no work. A jump in progress is finished at once (they stand on the ground below). The same holds for time skip and warp on rails, which need an astronaut on foot to be standing still. (Chosen as the handoff's simple answer, 2026-12-09; nothing on foot moves by itself in milestone 1.)

If the vessel they are in is destroyed while the game is closed, they die with it (see "Danger"), and a new astronaut is standing by the VAB on return.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Astronauts and spawning (decided 2026-12-09)
- The game will have **several astronauts, like KSP**, each a named person. The building to hire and manage them (an astronaut complex) is not in milestone 1.
- **In milestone 1, one astronaut exists at a time.** A new game starts with one astronaut next to the VAB at sunrise, with the Moon up and the pad in view.
- **Danger:** the astronaut dies if the vessel they are in is destroyed (a crash). There is no fall damage from walking or jumping.
- **When the astronaut dies,** a new astronaut (a new person, with a new name) appears next to the VAB on Earth.
- **Stranded astronauts** (for example on the Moon with a wrecked rocket) are not handled in milestone 1; rescue comes later.

### Look (decided 2026-12-09)
Drawn in code in the rocket's and launch site's style: a white suit, a dark reflective visor, a small backpack, and a stripe in the accent colour of the design they last flew. A simple walk cycle (swinging arms and legs), plus jump and fall poses. Lit by the Sun like the parts. When zoomed out, a marker shows where they are.

### Walking (decided 2026-12-09)
Numbers are placeholders in [`../data/astronaut.csv`](../data/astronaut.csv); height 1.8 m in [`../data/sizes.csv`](../data/sizes.csv).
- Walk and run on the round surface; "up" always points away from the body's centre.
- Jumps, and a steepest walkable slope (steeper ground and the astronaut slides back).
- **Buildings don't block the astronaut:** the astronaut is drawn on a layer in front of buildings and walks past them. Entering a building (such as the VAB) is a button shown while standing in front of it.
- **Deep water does block:** the astronaut stops at the shore. Swimming may come later.

### Getting in and out (decided 2026-12-09)
- **Only while the vessel is landed** on a body. No getting out in flight or in space.
- **Getting out:** the astronaut appears on the ground at the base of the vessel.
- **Getting in:** standing near the base of a landed crewed vessel shows a board button; the astronaut disappears into it. No ladders, tower arms or climbing animation in milestone 1.
- **EVA in space** (floating outside a vessel, jetpack) is not in milestone 1.

### Low gravity (decided 2026-12-09)
Movement comes from physics, not per-body rules, so it works on any body:
- Jumps use the same push everywhere, so a ~1 m hop on Earth is a ~6 m hop on the Moon and lasts about six times longer.
- Speeding up, braking and turning are limited by grip × local gravity, so low gravity feels floaty and slippery, and Apollo-style bunny hops come naturally.


### Built in milestone 1 (step 16, 2026-12-09)
- **Movement** (`src/sim/astronaut.ts`, browser-free, tested in Node): arc position, height and two speeds in the body's surface frame, stepped in slices of at most 1/60 s. On the ground, speed moves towards walk or run speed at most grip × gravity per second; a jump sets the upward speed to the jump push; in the air, gravity (μ/r²) pulls them down and there is no steering. Ground steeper than the steepest slope can't be walked up and they slide down it. Over a drop of more than 0.25 m in one slice they leave the ground and fall (no fall damage). Water deeper than 0.4 m stops them at the shore. Tests: walk and run speeds, a jump of about 1 m on Earth and over five times higher and longer on the Moon, slow speeding-up on the Moon, the shore, a steep crater wall.
- **What they stand on:** the natural ground. On the launch pad they walk up a short ramp onto the slab (3.2 m) but walk past the rocket's mount and the tower; buildings don't block them.
- **Numbers:** `ASTRONAUT` in `src/config.ts`, from [`../data/astronaut.csv`](../data/astronaut.csv) and `sizes.csv`, plus where a new astronaut appears (40 m from the VAB's middle towards the pad), how close is "in front of the VAB" (64 m: the building's width) and how close to a vessel boarding works (3 m beyond its widest foot).
- **Names:** a fixed list of ten (`ASTRONAUT_NAMES`), in order, numbered after the first time round. Not world content, so no seed.
- **Boarding and getting out** work as decided above. Getting out puts them 1.2 m beyond the vessel's widest foot on its left (towards the VAB on the pad), or its right if the left is deep water or too steep; if both are, GET OUT says so and nothing happens.
- **Launching from the editor** (entered through the VAB) puts an astronaut who is on foot on Earth aboard the new vessel, if it has a crew capsule. An astronaut on foot elsewhere, or inside another vessel, stays where they are.
- **Recovering:** RESET recovers the vessel being flown and rolls out a fresh one; an astronaut aboard the recovered vessel is aboard the fresh one (RESET is "recover and go again"). Recovering another vessel the astronaut is in (the vessel list) puts them by the VAB. While walking, RESET rolls out a fresh vessel but leaves the vessel they got out of where it is. The astronaut's own row's RECOVER brings them back to the VAB on foot (creative mode's rescue for a stranded astronaut).
- **Death:** when the vessel they are in crashes while being flown, the crash message says they were lost; at the reset a few seconds later a new astronaut stands by the VAB and the player walks them. When it is destroyed while nobody watches it (or during time away), the new astronaut stands by the VAB and the player keeps flying what they were flying.
- **Capsules still fly without crew** in milestone 1: a crew capsule is commandable with or without the astronaut aboard, as before step 16, so RESET, the debug helpers and every flight test still work. Requiring someone aboard waits for several astronauts (see open questions).

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
- **On foot** the flight controls (throttle, fuel panel, STAGE, SAS, CHUTES, rotate buttons, attitude dial) give way to walking ones: ◀ and ▶ at the bottom left (hold to walk; tap and hold again within 0.35 s to run), and a big JUMP button at the bottom right. The status line says ON FOOT (and the body, away from Earth); the top panel shows the feet's height, speed along the ground and up.
- **The context button**, a green button above ◀ ▶, shows only when there is something to do: ENTER VAB in front of the VAB (opens the rocket editor), BOARD <vessel> at the base of a landed crewed vessel. Inside a landed vessel it shows GET OUT, above the flight buttons on the left.
- **The camera** follows the astronaut, 32 m top to bottom (the astronaut about 45 px tall); pinch zooms in until they are about 100 px tall, or out. Zoomed out until they are under 12 px tall, a small white marker with a dot in their stripe colour shows where they are.
- **The vessel list** has a row for the astronaut while on foot (WALKING when the player walks them, else SWITCH), and the vessel they are in says "<name> aboard".
- **Keyboard:** A/D or ←/→ walk, hold Shift to run, J or Space jump, E the context button.

## Edge cases and failure modes
- **Getting out into a lake** (a splashdown): only onto dry ground beside the vessel; if both sides are water, they stay aboard (no swimming in milestone 1).
- **The vessel they were flying is left flying** when the player switches to the astronaut's row: it carries on with its controls as they were, as any vessel the player stops watching. If it crashes then, nobody is lost (nobody is aboard), and its wreck stays until the player flies something else.
- **Two astronauts never exist at once:** a new one appears only when the old one dies.
- **On foot on the Moon with no vessel there** (it was recovered or destroyed): stranded. Their row's RECOVER brings them home (creative); rescue is a later milestone.
- **Walking off the end of the world:** the surface is round, so walking on comes back round; nothing to handle.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- **Does a crew capsule need the astronaut aboard to be flown?** Not in milestone 1 (see "Built"). Once there are several astronauts and an astronaut complex, an empty capsule probably can't be flown (a probe core can). Not blocking.
- **A new game opens close on the astronaut by the VAB,** so the pad isn't in view as the doc above says ("with the pad in view"): showing both makes the astronaut a few pixels tall. To settle in step 18's camera polish (for example, start zoomed out and zoom in on the astronaut).

## Out of scope
- EVA in space, jetpacks, ladders and climbing (later milestones).
- Several astronauts, hiring, the astronaut complex, rescue missions (later).
- Manual gathering and the inventory (later milestones).
- Swimming, fall damage, getting tired.
