# 0008: Earth spins once an hour

**Date:** 2026-12-08
**Status:** accepted

## Context
Milestone 1 has to settle whether the home planet spins. Spin gives day and night, makes the launch site turn under the sky, gives rockets free sideways speed at launch, and means landed vessels move with the ground. Earth's year is 8.5 hours and its radius 30 km (`foundations/scale-and-units.md`). The options weighed were no spin, a fast spin (1 h), a medium spin (2 h, about Earth's real ratio of ground speed to orbital speed), and a 6.3 h spin that gives a 24-hour day in step with the player's real day.

## Decision
Earth spins once every hour. Because it also goes round the Sun, the visible day (sunrise to sunrise) is about 68 minutes.

## Consequences
- Several day/night cycles per play session, so sunsets and night launches are common sights.
- The ground moves at about 52 m/s, about 12% of low orbital speed. In 2D every point on the surface is on the "equator", so every launch gets this speed. Launching with the spin needs about 105 m/s less Δv than launching against it.
- Landed vessels, the launch site and the astronaut move with the ground, so "landed" means a fixed spot on the turning surface, computable for any time from the clock.
- A stationary orbit (staying over one spot on the ground) sits about 127 km from Earth's centre, well inside the Moon's distance.
- Still to settle: whether the air turns with the ground (drag measured against moving air), and how lighting and the night side are drawn.

## Alternatives considered
- No spin: simplest, but no day and night, and the Sun never moves in the sky.
- 2-hour spin: closest to real Earth's ratios, but fewer cycles per session, and a stationary orbit (202 km) right next to the Moon.
- 6.3-hour spin for a 24-hour day in step with real life: distinctive, but the free launch speed is tiny (8 m/s), and day and night barely change during a session.
