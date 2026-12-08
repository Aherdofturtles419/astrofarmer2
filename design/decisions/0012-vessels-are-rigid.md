# 0012: Vessels are single rigid bodies

**Date:** 2026-12-08
**Status:** accepted

## Context
Milestone 1 (section 8) has to settle how a vessel made of many parts moves. KSP joins parts with flexible joints, so tall rockets wobble and can break apart. On a 2D phone game this costs CPU and battery, makes physics less stable, and adds little fun.

## Decision
Each vessel is one rigid body. Its parts only set its total mass, centre of mass and rotational inertia, which change as fuel drains and when stages drop.

## Consequences
- Physics stays simple, stable and cheap on the phone, and easy to run in Node for tests and background flights.
- Turning force comes from parts: reaction wheels (which use electricity), fins in the air, and engines that swivel. Thrust that doesn't pass through the centre of mass spins the vessel.
- No wobble or bending failures. Whether single parts can break off on impact is a separate question (section 8, "Breaking").
- Decouplers split a vessel into two rigid bodies.

## Alternatives considered
- Flexible joints, as in KSP: more realistic and dramatic, but costly, less stable, and not much fun in 2D.
