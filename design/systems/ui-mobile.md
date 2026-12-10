# Mobile UI

> Shared UI rules: screens, navigation, controls, safe areas.

**Status:** built  <!-- idea | draft | agreed | built -->
**Code:** `src/ui/` (controls, HUD, menu, vessel list, save-picker, editor and library), the camera in `src/game.ts` (`updateCamera`) and `src/render/camera.ts`, the map in `src/render/mapView.ts`. Milestone 1's screens; step 19 checks them on the S23.
**Last reviewed:** 2026-12-09

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | touch and keyboard input | from `platform` | data |
| Consumes | universe time and warp speed | from `time-and-simulation` | data |
| Consumes | bodies and their orbits for the map | from `star-systems` | data |
| Consumes | astronaut position; context buttons | from `astronaut` | data |
| Consumes | vessel readouts, predicted paths, ghosts, maneuver nodes | from `orbits-and-flight` | data |
| Consumes | game mode and creative settings, to show in the ☰ menu | from `progression` | data |
| Consumes | colony population, needs and stage, to show and draw | from `colonies` | data |
| Produces | flight controls: throttle, turn, stage, SAS, nodes; switch vessel | to `orbits-and-flight` | data |
| Produces | walking controls | to `astronaut` | data |
| Produces | editor input | to `vehicle-assembly` | data |
| Produces | pause, warp, skip | to `time-and-simulation` | event |
| Produces | switch save slot, export, import | to `persistence` | event |
| Produces | change mode, creative settings | to `progression` | event |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
- In the slot's game notes: the world view's zoom once the player has pinched it, or none while the camera zooms by itself (`../foundations/persistence.md`, format 5).
- On the device, outside every slot: "Show frame time" (`src/platform/deviceSettings.ts`, localStorage).
- Not saved: which screen or panel is open, the map's focus, pick, pan and zoom (the game reopens on the world view).

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
None: the UI only shows the world. After time away the camera snaps to where it should be (no smooth zoom from the old view) and a message says how long the player was away.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
### Screens and how to get between them (decided 2026-12-09)
| Screen | What it is | Leads to |
|---|---|---|
| **Save slots** | Shown when the game opens; it goes straight into the last slot played, with a way back to the list. | the slot's Surface or Flight |
| **Surface** | Walking as the astronaut. | **Enter VAB** (in front of it) → Editor; **Board** (at a landed vessel's base) → Flight |
| **Flight** | Flying a vessel. | **Get out** (when landed) → Surface |
| **Editor** | Building rockets (`vehicle-assembly.md`). | **Launch** → Flight; back → Design library or Surface |
| **Design library** | Saved designs. | Editor |
| **Map** | Toggle from Surface or Flight. Tap a vessel or the astronaut to focus on it, then **Switch to** it. | back to Surface or Flight |
| **Vessels** | Every vessel and the astronaut, with Switch to, Recover and Delete all debris. | Surface or Flight of the chosen one |

*Built (step 10, `src/ui/vesselList.ts`):* VESSELS under RESET (V on the keyboard) opens a panel listing every vessel: name, what it's doing (landed, coasting, flying, finishing its flight) and where (the body, or the distance from the vessel being flown), with SWITCH and RECOVER; then DELETE ALL DEBRIS. (Its ROLL OUT buttons went in step 15: new vessels come from the editor.) Since step 16 the astronaut on foot has a row of their own (WALKING while the player walks them, SWITCH otherwise; RECOVER brings them back to the VAB), and the vessel they are in says "<name> aboard".

*Built (step 16):* **Surface** is the game screen on foot: the flight controls give way to ◀ ▶ (hold to walk, tap and hold again to run) and JUMP, and a green context button shows ENTER VAB, BOARD <vessel> or (inside a landed vessel, on the Flight screen) GET OUT. Details in `astronaut.md`, "Mobile UI".

*Built (step 15, `src/ui/editorScreen.ts`, `src/ui/designLibrary.ts`):* **BUILD** under VESSELS (B on the keyboard) is creative mode's editor button usable from anywhere: it opens the design edited last, or the design library. The editor and the library cover the whole screen; the world runs on behind them. Details in `vehicle-assembly.md`, "Built in milestone 1".
| **☰ Menu** | Save slots, Export / Import, settings, creative settings (infinite fuel and power, auto-delete debris). | Save slots |

*Built (step 18, `src/ui/menu.ts`):* ☰ (Esc) opens the menu: **SAVE SLOTS · <slot name>** (opens the save-picker, whose ‹ MENU button comes back), **CREATIVE SETTINGS** with ON / OFF switches for infinite fuel and power and auto-delete debris (kept in the slot), **MODE** (CREATIVE; SURVIVAL greyed out until it exists, `progression.md`), **THIS DEVICE** with "Show frame time" (frames per second and the average and worst time per frame, at the bottom of the screen, for the S23 pass; kept on the device, not in the slot), and CLOSE. ☰ or Esc again closes it; from the save-picker they close the picker.

*Built (step 13, `src/ui/savePicker.ts`):* the ☰ button under VESSELS (Esc on the keyboard) opened the save-picker straight away (since step 18 it is ☰ › SAVE SLOTS): each slot with its name, universe time and when it was saved, and PLAY, RENAME, EXPORT, DELETE (tap twice); then NEW GAME, IMPORT and CLOSE. Details in `../foundations/persistence.md`, "Mobile UI". The game opens straight into the slot played last.

### Controls per screen (decided 2026-12-09)
**Surface (walking):** ◀ ▶ held to walk, double-tap and hold to run; a Jump button on the right; a context button above it (Enter VAB, Board).

**Flight:**
- Throttle bar on the right (from the prototype), with quick taps for 0 and max at its ends.
- Rotate ◀ ▶ at the bottom left (from the prototype).
- **STAGE:** hold for half a second to fire, so a thumb brush can't stage by accident (`stage_hold_time` in `../data/simulation.csv`). Shows the next stage's icon. *Built (step 10): a wide button above the rotate buttons that fills orange while held and says how many stages are left ("STAGE · 1 LEFT"); hidden when none are left or the vessel can't be flown. Step 18: instead of an icon (the editor's staging panel uses words, not icons), a small second line names what the next stage fires: "ENGINE · DECOUPLER", "PARACHUTE ×2".*
- **Parachutes:** *Built (step 12): CHUTES · 2 above SAS while there are packed parachutes; tap to open them all (C on the keyboard). Staging also opens a stage's own.*
- **SAS:** tap to cycle Off → Hold → Prograde → Retrograde → Node. *Built (step 11, without Node until step 17): above STAGE, blue while on, red "SAS · NO POWER" when out of power, hidden on debris; T on the keyboard. Step 17: NODE is in the cycle only while the vessel has a node.*
- **Readouts:** the prototype's (altitude, speed, vertical and horizontal speed, Ap, Pe), plus fuel and electricity in the current stage, Δv left, and battery and burn countdowns when relevant. *Built (step 11): POWER (share of the vessel's stores) with a bar and a "flat in …" countdown under ΔV in the fuel panel. Electricity is for the whole vessel, not per stage.*
- **Get out** appears when landed.

**Map:** drag to pan, pinch to zoom; tap a body, vessel or the astronaut to focus on it; tap the predicted path to place a maneuver node and drag its two handles. Flight controls stay usable on the map.

*Built (step 18):* every other vessel (a diamond; small and grey for debris) and the astronaut on foot (a white ring with their stripe colour) show as icons on the map, wherever they are, except vessels still finishing their flight. Tapping one (within 22 px) picks it: its name shows above it, the map centres on its body, and a green **SWITCH TO <name>** button appears under the status; tapping it flies that vessel (or walks the astronaut), as the vessel list does. One finger dragged across the map pans it (the pan stays fixed against the stars, like the map); tapping a body, a vessel or the rocket, or leaving the map, clears the pan.

*Built (step 17):* tapping within 14 px of the path (more than 2 s ahead) places a node there and selects it. A selected node shows four handles 46 px out from it: prograde and retrograde (green, along the path on screen) and radial out and in (blue). Pulling a handle out from its spot changes the Δv at a rate that grows with how far it is pulled (`NODE_DV_RATE`: 4 m/s each second at 40 px, up to 9×), like KSP's, so both small corrections and big burns work with a thumb; letting go stops it. Dragging the node itself slides it along the path. Tapping elsewhere deselects. The **node panel** under the status ("NODE 1/2 Δv 137.7 m/s · burn 14 s", then "BURN IN 4 m 42 s" or an amber "BURN NOW") shows the first node, or the selected one, with a DELETE button (Delete or Backspace on the keyboard). Nodes and their handles are drawn in flight too, at their place on the path. The plan after a node is dashed.

**Desktop keyboard** (for testing): the prototype's keys, plus Space to stage, T for SAS, M for the map, J to jump. *Built (steps 2–18): W / S, ↑ / ↓ or Shift throttle, Z full, X cut; A / D or ← / → turn (on foot: walk, Shift to run); Space stages at once (no hold; on foot it jumps), J jumps, E the context button; T SAS, C parachutes, Delete / Backspace deletes the node; M map, R reset, V the vessel list, [ and ] the previous and next vessel in the list, B the editor, Esc the ☰ menu; + / − or the mouse wheel zoom; P pause, comma / full stop warp, slash back to 1×. The README's controls table lists them all.*

### The camera (decided 2026-12-09)
Two views, switched with the Map button and joined by a short zoom animation. *Built (step 5): the camera's position, zoom and "up" blend from one view to the other over about half a second (the zoom on a logarithmic scale, so it feels even).*

**World view (Surface and Flight):** full detail.
- Pinch zoom from close up (the astronaut ~100 px tall) out to all of Earth on screen.
- Detail fades with zoom: grass and trees blend into the ground colour, then terrain becomes the planet's outline. This keeps drawing fast.
- "Up" points away from the nearest body's centre, so the ground stays at the bottom (as in the prototype).
- Follows the active vessel or the astronaut.
- Gentle auto-zoom in flight: eases out while climbing and speeding up, back in while landing. A pinch takes over until the player switches vessel.
- *Built (step 18):* the view shows the vessel's height above the ground (as since the prototype) plus `camera_speed_view` (2 s) of travel at its speed over the ground (`../data/camera.csv`). A pinch (or the wheel, + and −) stops the automatic zoom: from then on only the player's fingers change it, from close up out to the whole body on screen, until the player switches vessel, boards, gets out, walks the astronaut from the list or rolls out a new rocket. The pinched zoom is kept in the save. Opening and closing the map doesn't change it.
- *Built (step 18):* **a new game opens on a wide shot** of the VAB and the pad together, held for `camera_intro_hold` and eased in to the astronaut over `camera_intro_ease`; walking, pinching, the map or switching vessel ends it at once.

**Map:** a clean diagram, with bodies as discs, orbits and paths as lines, vessels and the astronaut as icons.
- Zooms from one vessel's orbit out to the whole Sun system (later, the galaxy).
- Fixed orientation (doesn't turn with Earth).
- Centred on the focused object (tap to change); its path stays in view.
- *Built (milestone 1 step 5, `src/render/mapView.ts`):* bodies as discs with names (a moon drawn on top of its planet leaves the name to the planet), orbital paths as faint lines, moons' spheres of influence as dashed circles, the predicted path's patches in their own colours with markers, and ghosts. Centred on the rocket's body with the whole path in view; tap a body to centre on it (the Sun shows the whole system), tap the rocket to go back. Pinch zooms from about 1/4 of the fitted view in, out to the whole system. Step 18 added dragging to pan, and icons for the other vessels and the astronaut (below).

Surface and Flight both show **Map**, **Vessels** and **☰ Menu** buttons. In creative mode a small **time bar** is always visible: Pause, warp ◀ ▶ with the current speed, and Skip. *Built (milestone 1 step 2): top left, under the flight numbers, with the universe time below it; SKIP opens a row of presets.*


## Edge cases and failure modes
- **Panels on top of each other:** the vessel list, the menu and the save-picker each close the others when they open; the editor and the design library cover everything and take the keyboard.
- **A picked vessel goes away** (recovered, destroyed, or now the one being flown): the pick and its SWITCH TO button go with it.
- **The node panel and SWITCH TO** both show under the status on the map; SWITCH TO sits below the panel so both can be read.

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- What else belongs under ☰ › THIS DEVICE (sound, vibration, left-handed controls) once those exist. Not blocking.
- Everything here is still to try with thumbs on the S23 (step 19): sizes of buttons, handles and icons, the auto-zoom's feel, tap-then-tap staging.

## Out of scope
