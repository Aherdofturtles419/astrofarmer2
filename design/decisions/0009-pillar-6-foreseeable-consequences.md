# 0009: Pillar 6 becomes "Nothing bad happens that you couldn't have seen coming"

**Date:** 2026-12-08
**Status:** accepted

## Context
Pillar 6 in `00-vision.md` was "Being away is never a disaster": nothing permanent happens just because the player wasn't watching, and a ship waits safely rather than crashing. While deciding what happens to vessels that are flying when the player switches away or closes the game (milestone 1, section 2), this turned out to be too strong. It forces special cases (freezing a rocket mid-air) that break pillar 1 ("Real time, always"), and it would take the stakes out of the world.

## Decision
Bad things can happen while the player is away, but only things the player could have seen coming and acted on. A ship on a collision course is destroyed when it collides, whether or not the player is watching. The ecosystem can be damaged over time. What is ruled out is a disaster the player had no way to see or prevent.

## Consequences
- **Vessels are never frozen.** A flying vessel the player stops watching (switched away, left the physics bubble, game closed) carries on with its controls as they were, until it is on rails, landed or destroyed (`foundations/time-and-simulation.md`).
- **The game must show where things are heading:** predicted paths, impact markers, trends, and warnings with enough time to act. Notifications (sent by the server from the phone's predicted timeline, [0007](0007-server-stores-saves-phone-simulates.md)) become more important.
- **No server simulation is needed.** The world is deterministic and nothing the player didn't do happens while they are away, so the phone computes the same outcome on return as a server would have computed live. 0007 stands.
- Every system's "Offline behavior" section must say what warnings it gives before anything bad happens offline.

## Alternatives considered
- Keep "Being away is never a disaster": vessels would hold in place when unwatched, and the ecosystem could never be truly damaged offline. Safer, but breaks real time and removes consequences.
- Simulate everything with no warning rule: honest to real time, but players would come back to losses they had no way to foresee.
