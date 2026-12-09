# Platform

> Phone vs. desktop, and whether the game is client-only or has a server.

**Status:** idea  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-08

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Produces | the device clock, through now() | to `time-and-simulation` | data |
| Produces | device storage (IndexedDB) | to `persistence` | data |
| Produces | touch and keyboard input | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->

## Offline behavior
The game has a thin server ([0006](../decisions/0006-game-server.md), [0007](../decisions/0007-server-stores-saves-phone-simulates.md)): it stores saves, keeps the trusted clock and sends notifications. The phone computes the catch-up, and uploads its predicted timeline of upcoming events so the server can notify the player.
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
Milestone 1 has no server ([0010](../decisions/0010-no-server-in-milestone-1.md)): saves stay on the device and the clock is the device's own. The server from 0007 comes in a later milestone.

### Devices
- **Portrait phone only.** The Samsung Galaxy S23 (360×780 CSS pixels) is the target. No landscape mode.
- **Desktop is for development:** the same 360×780 portrait view, with keyboard controls kept for testing. No wider desktop layout.

### Performance budget
Numbers in [`../data/performance.csv`](../data/performance.csv): 60 fps on the S23, physics at a fixed 120 steps/s, a week of catch-up in at most 2 s (with a "catching up…" screen past 0.3 s), and canvas sharpness capped at 2×. Every later system must fit inside these.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->

## Edge cases and failure modes

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->

## Out of scope
