# Mobile UI

> Shared UI rules: screens, navigation, controls, safe areas.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-09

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
| **☰ Menu** | Save slots, Export / Import, settings, creative settings (infinite fuel and power, auto-delete debris). | Save slots |

Surface and Flight both show **Map**, **Vessels** and **☰ Menu** buttons. In creative mode a small **time bar** is always visible: Pause, warp ◀ ▶ with the current speed, and Skip.


## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
