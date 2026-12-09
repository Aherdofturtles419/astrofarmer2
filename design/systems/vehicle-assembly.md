# Vehicle Assembly

> Designing rockets and building them, by hand and automated.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->
The player designs rockets from parts in the editor, in the VAB, and rolls them out to the pad. Designing is half the fun: a design that works is the player's own, and a design that fails shows them what to change.

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | design library | from `persistence` | data |
| Consumes | part definitions (data/parts.csv) | from `rocket-parts` | data |
| Consumes | game mode: free parts, editor anywhere | from `progression` | data |
| Consumes | enter the VAB | from `astronaut` | event |
| Consumes | editor input | from `ui-mobile` | data |
| Produces | launch: a new vessel on the pad; recover a vessel | to `orbits-and-flight` | event |
| Produces | design library to save | to `persistence` | data |
| Produces | astronaut put by the VAB when their vessel is recovered | to `astronaut` | event |
| Produces | launched with the astronaut aboard | to `astronaut` | event |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
- **The design library** (outside any save slot): each design's name, paint colours and its parts list in the format below.
- **In each save slot:** the parts of every vessel already built (saved by `orbits-and-flight` with the vessel), so changing or deleting a design never changes a vessel.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
Not allowed offline (frozen): building only happens while the player is in the editor. Automated building is a later milestone.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Where building happens (decided 2026-12-08)
- The astronaut **walks into the VAB** at the launch site to open the rocket editor.
- **Creative mode** also has an editor button usable from anywhere.

### Staging (decided 2026-12-09)
- The staging panel lists stages **bottom-up in firing order** (the next stage to fire at the bottom). Each shows its parts as icons, with its Δv, thrust-to-weight and burn time.
- **Automatic by default:** engines, decouplers and parachutes are put in a sensible order while building (lowest engine first, then its decoupler, and so on).
- **Changing it:** long-press a part icon and drag it to another stage or a new one; stages are reordered the same way.
- **Warnings** for likely mistakes, such as "Stage 2 has no engine" or a parachute opening with the first engine.

### Designs and the design library (decided 2026-12-09)
- Designs **save automatically** while editing.
- The **design library** (the editor's back button) shows each design's name, a small picture and its Δv, with New, Open, Rename, Copy and Delete.
- **Designs are shared across all save slots**: the library is stored outside any slot. Each slot stores the parts of every vessel already built, so deleting or changing a design never changes a vessel that exists.
- **Export / Import** a single design as a file.

### Rollout, the pad and recovering (decided 2026-12-08)
- In the editor, **Launch** rolls the design out to the pad as a new vessel, with the astronaut inside if it has a crew capsule.
- **Only one vessel can be on the pad.** If one is there, the player is asked to recover it or cancel.
- **Recover** removes a vessel from the game. In creative mode, any vessel anywhere can be recovered from the vessel list. (Later, in survival: only near the launch site, refunding part of the cost.)
- Recovering a vessel with the astronaut inside puts the astronaut next to the VAB.

### The design format (decided 2026-12-09, step 9)
`src/vessel/design.ts`. A design is a list of parts forming a tree, as the editor builds it: the first part is the root, and every other part names the part it attaches to (`parent`) and how (`below` or `above` it in the stack, or on its `left` or `right` side). Side parts also say how far along their parent they sit (`along`: 0 is level with the parent's bottom). A stack part on the side of a side decoupler is a booster, centred on the decoupler.

Each part also names its **stage** (`stage`): 0 is lit at rollout (the launch engines), and the stage button fires 1, then 2, and so on (step 10). Laying out a design gives every part its place in the vessel's frame: metres right of the main axis, and up from the lowest point.

Before the editor existed (step 15), the game launched built-in designs: `PROTOTYPE` (capsule, two long medium tanks, a medium launch engine and fins) and, from step 10, the two-stage `MOON_ROCKET`. RESET recovers the vessel being flown and rolls out a fresh one of the last design chosen, tanks full. ROLL OUT in the vessel list rolls out a design and leaves the vessel being flown where it is. Either way, a vessel standing on the pad is recovered first (`PAD_RANGE`), standing in for the "recover it or cancel" question until the editor exists. The launch tower is built to the height of the vessel rolled out last.

### What the prototype already does
Built in milestone 0 (the one-planet prototype). Tuning values are in `src/config.ts` under the names given. Where a milestone 1 decision changes it, that is noted.

- **The launch site** is drawn by hand, like the concept art, mostly ported from `reference_material/render.py` (`src/render/launchSite.ts`): the pad with its mount and slab, the VAB, roads and concrete, placed by arc position along the surface (`PAD_S`, `VAB_S`, `SITE_CENTER_S`, `SITE_HALF_WIDTH`). The terrain is flattened under it and trees are kept clear (`TREE_GAP`, `NO_GRASS`).
- One fixed rocket stands on the pad; there is no editor.

### Built in milestone 1
Step 15 (2026-12-09). The editor's rules are browser-free and tested in Node; the screens only draw them.

- **The editor model** (`src/vessel/editor.ts`, `DesignEditor`): parts with ids that stay the same while editing. Attach points from the `attach` column of `parts.csv` (new `attachTop`, `attachBottom`, `attachSide` and `category` on each part): a stack part's free top and bottom joints (a part hanging below another has its top taken, and so on), anywhere along a stack part's sides in 0.25 m steps, and a side decoupler's outer face (a booster). `snap` finds the closest place to where the dragged part's middle is, within 44 screen pixels, and lists every place that fits so the screen can light them up. A side part or booster is refused where its box would overlap any part but the one it attaches to. Undo and redo keep up to 100 snapshots.
- **Mirror symmetry** (on by default): a side part beside a part on the main axis gets a twin on the other side; a part added to a part that has a twin (an engine under a booster, a fin on a booster) gets one on the twin. Twins are saved in the design (`twin`), and move, swap size, stage and are removed together.
- **Moving and removing:** long-press picks a part up with everything hanging off it (and takes its twin's group away); dropping it on a place puts it there (mirrored again if symmetry is on), on the part tray removes it, anywhere else puts it back. The first part can't be picked up while others hang off it.
- **Rooted at the crew:** the design is saved with the topmost capsule or probe core as its first part (the joins on the way are turned round), because staging drops what hangs off a decoupler and the crew must stay on the vessel. So a rocket built from the engine up stages the same as one built from the capsule down (checked by a test). Only stack joins are turned round; a command part on a booster stays where it is.
- **Automatic staging** (`src/vessel/staging.ts`, `autoStage`): each part's place in the order is how many decouplers lie between it and the command part. The deepest engines light at launch, and so does any engine level with the lowest one (boosters with the core); each decoupler fires with the engines above it; parachutes open last, with the last decoupler when no engine lights then. Stages are numbered without gaps. It gives the built-in Moon rocket exactly its hand-made staging (a test). Changing the staging by hand turns the automatic order off for that design (saved as `manualStaging`) until AUTO ORDER; then new parts go into a new stage of their own.
- **Per stage** (`stageSummaries`, from `Assembly.stagePlan`): Δv (stage 0 at sea level, the rest in vacuum), thrust-to-weight on Earth's surface when it starts, and burn time at full throttle. **Readouts:** total Δv in vacuum and at launch, launch thrust-to-weight (red below 1) and mass.
- **Warnings** (`stagingWarnings`): no capsule or probe core; no engines; no engine at launch; a parachute opening as an engine lights; a decoupler dropping an engine before it fires; an engine with no tank in its fuel group; too heavy to lift off.
- **Paint** (`Paint` in `design.ts`): a body colour and an accent colour, from five and six choices. The accent paints the fins and the band on the lowest tank; the astronaut's stripe takes it in step 16. A vessel keeps its paint (and pieces that break off keep it too).
- **Launch** (`Game.launch`): rolls the design out as a new vessel and flies it; every other vessel stays where it is. If a vessel stands on the pad, the editor asks "… is standing on the pad. RECOVER IT / CANCEL" first. RESET still recovers the vessel being flown and rolls out a fresh one of the last design launched.
- **What is different from the plan above:** changing the staging is tap a part's chip, then tap the stage to move it to (or + NEW STAGE), and ▲ ▼ on each stage to reorder, instead of long-press and drag (simpler in a scrolling list with a thumb; to try on the S23). The parachute's `top` attach isn't offered yet (side only). The editor button is BUILD under VESSELS until the ☰ menu and screens of step 18 (creative: open anywhere); since step 16 the astronaut also opens it with ENTER VAB in front of the VAB, and LAUNCH puts an astronaut on foot on Earth aboard.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
### The rocket editor (decided 2026-12-08)
Top to bottom on the 360×780 portrait screen:
- **Top bar:** design name, mirror symmetry toggle, undo, redo, centre-of-mass/thrust overlay toggle, Launch.
- **Readouts:** total Δv (in vacuum, and at launch in air), thrust-to-weight at launch on Earth's surface, total mass.
- **Canvas:** the rocket; drag to pan, pinch to zoom.
- **Part tray:** category tabs (Control, Tanks, Engines, Structure, Side) and part cards that scroll sideways.
- **Staging panel:** pulls up from the bottom, with Δv and thrust-to-weight per stage.

Controls:
- **Add:** drag a part card onto the rocket. Valid attach points glow and the part snaps when close; side parts show their mirror twin while dragging.
- **Move:** long-press a part to pick it up together with everything attached below it, and drop it elsewhere.
- **Remove:** drag it back onto the part tray.
- **Tap** a part for an info card (mass, fuel, thrust, crash speed) with a size swap (for example short ↔ long tank).
- **Undo / redo**, since thumbs mis-drop.
- The **overlay** shows the centre of mass and each engine's thrust line, to warn about lopsided designs.


## Edge cases and failure modes
- **A part attached to one that comes later in the list** is refused when the design is laid out (the editor only ever adds parts to ones already placed).
- **Parts that overlap** (two side parts in the same spot): the editor refuses a side part or booster whose box overlaps another part (step 15). Stack parts can't overlap: each joint takes one part. Designs read from a file aren't checked for overlaps.
- **A design that can't be read** (an unknown part, a part attached to a later one) is refused on Import and skipped in the library.
- **An empty design** can be saved in the library but not launched.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- The launch pad and tower were drawn for the 105 m prototype; with real-sized parts most rockets are 15–40 m. The tower now fits the vessel, but the pad's mount and slab are still the old size. Shrink the pad, or keep it big (as KSP does)?

## Out of scope
