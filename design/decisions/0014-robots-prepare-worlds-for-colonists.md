# 0014: The player is robots preparing worlds for colonists

**Date:** 2026-12-10
**Status:** accepted

## Context
The player character is an astronaut (`systems/astronaut.md`). While exploring a progression system, the developer wanted a story that explains why the player builds farms and factories on empty worlds, and liked robots in the astronaut's art style (concept sheet: `reference_material/robot_concepts/`, loosely inspired by the film WALL-E).

## Decision
The player controls **robots and rockets**, not people. Robots go ahead and prepare worlds; **colonists** arrive at a colony once it can support them. Colonists are numbers (a population per colony), not characters the player controls.

## Consequences
- The astronaut becomes a robot. `systems/astronaut.md` and its code (`src/sim/astronaut.ts`, `src/render/astronautDraw.ts`) keep their names until the switch is designed. Which robot design, whether there are several robot types, and whether "astronaut" is renamed are open questions.
- Pillar 4 ("Do it by hand first, then automate it") now starts from one robot the player controls by hand, then a robot workforce, then colonies of people.
- Colonists become what progression is built on ([0015](0015-progression-through-colonies.md), `systems/colonies.md`).
- Capsules and life support matter for carrying colonists, not for the player. Robot-only craft use probe cores.
- A crash no longer kills a person the player controls: a robot is lost and rebuilt. Losing colonists in a crash is still possible and needs a rule.

## Alternatives considered
- Keep the astronaut, with robots as machines they command: closer to milestone 1, but no reason in the story why the worlds are empty and waiting.
- The player as a director with no body: loses the small figure standing beside big rockets, which milestone 1 is built around.
