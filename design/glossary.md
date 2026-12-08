# Glossary

The exact meaning of each game term. Keep it alphabetical. When a doc uses one of these words, it means this.

| Term | Meaning | See |
|---|---|---|
| Active vessel | The vessel the player is flying or looking at right now. | `foundations/time-and-simulation.md` |
| Destroyed | Vessel state: crashed or deleted, and removed from the save. | `foundations/time-and-simulation.md` |
| Encounter | The point where a predicted path enters another body's sphere of influence. | `systems/orbits-and-flight.md` |
| Epoch | Universe time 0: the moment a save's new game was created. | `foundations/time-and-simulation.md` |
| Flying | Vessel state: engines on, in the air, or moving while touching the ground. Moved by step-by-step physics, only inside the physics bubble. | `foundations/time-and-simulation.md` |
| Ghost | A faint drawing of a body where it will be at a future moment on the predicted path (an encounter, or the closest pass to its orbital path). | `systems/orbits-and-flight.md` |
| Interstellar space | Outside every star's system edge. Nothing pulls on a ship there, so a coasting ship moves in a straight line. | `foundations/time-and-simulation.md` |
| Landed | Vessel state: resting on the ground or floating on water. Stored as angle + height on the surface, turning with the body. | `foundations/time-and-simulation.md` |
| On rails | Vessel state: above the air with engines off. Its position is worked out from universe time (a Kepler orbit, or a straight line between stars). | `foundations/time-and-simulation.md` |
| Patch | One piece of a predicted path inside a single sphere of influence. The map shows up to 3. | `systems/orbits-and-flight.md` |
| Pause | Creative mode only: universe time stops, including while the game is closed, until the player unpauses. | `foundations/time-and-simulation.md` |
| Physics bubble | The region within 2.5 km of the active vessel where flying vessels get step-by-step physics. | `foundations/time-and-simulation.md` |
| Sector | One square of the grid the galaxy is split into. Its stars are generated from the galaxy seed when first needed. | `systems/galaxy-generation.md` |
| System edge | The boundary of a star system: the star's sphere of influence. Crossing it leads to or from interstellar space. | `systems/galaxy-generation.md` |
| Time skip | Creative mode only: jump universe time ahead by a chosen amount, using the same catch-up as returning after time away. | [0001](decisions/0001-no-time-warp.md) |
| Time warp | Creative mode only: universe time runs faster than real time while the game is open. Not in normal play. | [0001](decisions/0001-no-time-warp.md) |
| Universe time | Seconds since the save's epoch. Everything on rails is worked out from it. Real time plus an offset that only creative-mode warp, skip and pause change. | `foundations/time-and-simulation.md` |
