# 0001: No time warp

**Date:** 2026-12-08
**Status:** accepted  <!-- proposed | accepted | replaced by NNNN -->

## Context
Pillar 1 ("Real time, always") says the game runs in real time and keeps running while closed. In KSP, time warp is how long trips become playable; here the scale is chosen instead so trips take real hours (a 6-hour Mars trip, [0004](0004-mars-trip-six-hours.md)). While building milestone 1 (creative mode), the developer also needs to test things that take hours, such as a Moon orbit or a whole year.

## Decision
Normal play has no time warp: universe time moves at exactly the speed of real time, whether the game is open or closed. **Creative mode is the exception:** it has a time warp (speed up while watching) and a time skip (jump ahead) for testing and sandbox play. Survival and any later modes do not.

## Consequences
- Every system must be designed for real-time waits; the scale numbers, autopilot and notifications exist because of this.
- Universe time is kept as an offset from real time, so a creative-mode warp or skip just adds to the offset and never stops the world running while the game is closed (`foundations/time-and-simulation.md`).
- A time skip runs exactly the same catch-up as reopening the game after being away, so it doubles as a test of the offline catch-up.
- The mode is stored in the save, so the code can check whether warp and skip are allowed.

## Alternatives considered
- Time warp in every mode, as in KSP: breaks pillar 1, since nothing would ever need to wait.
- No warp even in creative mode: makes testing hours-long trips and offline behavior painfully slow.
