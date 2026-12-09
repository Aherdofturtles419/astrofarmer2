# Vehicle Assembly

> Designing rockets and building them, by hand and automated.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | | | |
| Produces | | | |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
### Where building happens (decided 2026-12-08)
- The astronaut **walks into the VAB** at the launch site to open the rocket editor.
- **Creative mode** also has an editor button usable from anywhere.

### Rollout, the pad and recovering (decided 2026-12-08)
- In the editor, **Launch** rolls the design out to the pad as a new vessel, with the astronaut inside if it has a crew capsule.
- **Only one vessel can be on the pad.** If one is there, the player is asked to recover it or cancel.
- **Recover** removes a vessel from the game. In creative mode, any vessel anywhere can be recovered from the vessel list. (Later, in survival: only near the launch site, refunding part of the cost.)
- Recovering a vessel with the astronaut inside puts the astronaut next to the VAB.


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

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
