# 0015: Progression comes from colonies in ever stranger places, paid in materials

**Date:** 2026-12-10
**Status:** accepted

## Context
Survival mode needs a progression system (`systems/progression.md`). Factorio's research works because it needs a steady flow of science packs, each tier with a harder recipe. The developer wants that pull, but with something tangible that builds up in the world instead of packs that vanish into a lab.

## Decision
1. **Tiers are unlocked by colonies.** Each tier needs a colony at a new, harder kind of place: the Moon, then another planet, a farther planet, another star system, a system around a black hole, around a pulsar, and other exotic places. Better rocket parts and machines unlock tier by tier.
2. **Colonies are numbers, and they are visible.** A colony is a population plus its buildings. It is drawn on the planet's surface and visibly grows as its population grows.
3. **A colony set up properly stays stable on its own,** as a Factorio factory never needs maintenance. Keeping it running is a design problem solved once, not a chore.
4. **Things cost materials, not money.** No currency.

## Consequences
- Progression and the rocket game are tied together: every tier needs a flight farther out than the last, so rockets, routes and logistics are the research.
- Colonies need a simulation that is stable and cheap off screen at any count (pillar 3) and can be caught up after days away (`systems/colonies.md`, "Offline behavior").
- The tier list depends on the galaxy offering those places: a reachable black hole system and pulsar system are needed (`systems/galaxy-generation.md`).
- With no money, trade between colonies is moving materials. `systems/economy.md` becomes about materials and flows, or is merged into logistics.
- How big a colony each tier needs, and what each colony consumes, are numbers still to set (`data/colony-tiers.csv`).

## Alternatives considered
- Science packs consumed by labs (Factorio): proven, but nothing stays in the world.
- Big one-off building projects (like a space elevator built in stages): tangible, but a one-off payment has no steady pull.
- Tiers bought with money from trade: adds a currency layer the developer doesn't want.
