# Colonies

> Places where colonists live: their population, needs and growth, and the tiers they unlock.

**Status:** draft  <!-- idea | draft | agreed | built -->
**Code:** <!-- where it lives in src/ once built -->
**Last reviewed:** 2026-12-10

## Purpose
<!-- What the player does and feels. Why this system exists in the game. -->
Robots go ahead and prepare a world; colonists come once it can support them ([0014](../decisions/0014-robots-prepare-worlds-for-colonists.md)). A colony is the visible proof of the player's progress: domes, farms and lights spreading along a planet's surface as its population grows. Each new kind of place the player settles (the Moon, another planet, another star, a black hole…) unlocks the next tier of parts and machines ([0015](../decisions/0015-progression-through-colonies.md)).

The feeling to aim for is Factorio's: the hard part is designing a colony that supplies itself. Once it does, it runs forever without attention, and the player moves on to the next, stranger place.

## Consumes / Produces
<!-- Everything that crosses into or out of this system. These lists feed ../systems-map.md. -->

| Direction | What | From / To | Kind (resource / data / event) |
|---|---|---|---|
| Consumes | saved colonies | from `persistence` | data |
| Consumes | universe time; catch-up (advance from, to) | from `time-and-simulation` | data |
| Consumes | the place kind of a body (planet, moon, black hole system, pulsar system…) | from `star-systems` | data |
| Consumes | colony buildings finished (habitats, farms, life support) | from `construction` | event |
| Consumes | supply rates from the colony's own machines (food, water, air, power) | from `production` | data |
| Consumes | supplies delivered (food, water, air, materials, colonists) | from `logistics` | resource |
| Produces | colonies to save | to `persistence` | data |
| Produces | scheduled events: a supply runs out, a colony fills up, a tier is reached | to `time-and-simulation` | event |
| Produces | tier reached | to `progression` | event |
| Produces | demand for supplies at each colony | to `logistics` | data |
| Produces | land used and waste made | to `ecosystem` | data |
| Produces | colony population, needs and stage, to show and draw | to `ui-mobile` | data |

## State
<!-- Exactly what gets saved. Anything that can be regenerated from a seed is NOT saved. -->
Per colony:
- `id`, `body`, and its position on the surface (angle).
- `population`: a number, not a list of people.
- `stocks`: how much of each supply is stored, and the storage size.
- `lastUpdate`: the universe time the numbers above were true at. Between events, everything follows from these by straight lines (see "Offline behavior").

Not saved: the drawing of the colony's growth buildings. They are placed from the colony's id and population, so the same colony always looks the same.

## Offline behavior
<!-- Pick one and explain: calculable for any moment (closed-form) / rates until the next event / scheduled events / feedback system (coarse model) / not allowed offline (frozen). -->
**Rates until the next event.** A colony is a feedback system (people need supplies, supplies allow people), so it is kept coarse on purpose: between two events, everything changes in straight lines.

- **Stocks** change at supply rate − demand rate. The moment a stock runs out, or fills its storage, is worked out exactly and scheduled as an event.
- **Population** moves toward the colony's capacity at a fixed number of colonists per hour (straight line, not exponential), so the moment it reaches capacity is also exact and scheduled.
- **Capacity** only changes at events: a building finished, a delivery, a stock running out or filling. So between events nothing needs stepping.
- **Deliveries** by rocket are events from logistics: they add to stocks at the moment they land.

So catch-up after a day away is a handful of events per colony, not a day's worth of steps, and thousands of colonies stay cheap (pillar 3).

**Nothing bad comes unannounced (pillar 6):** the time a stock runs out is known from the moment the rates change, so the game can warn hours ahead ("Moonbase: food lasts 14 h"), and the "while you were away" summary reports any shortage with its cause.

## Rules and numbers
<!-- The mechanics. Put tuning tables in ../data/ and link them here. -->
Tiers, places and needs are in [`../data/colony-tiers.csv`](../data/colony-tiers.csv). The numbers in it are not set yet.

### Life of a colony (proposal)
1. **Site.** Robots land and start building. No colonists yet.
2. **Ready.** Once it has housing and a supply of every need, colonists can arrive.
3. **Growing.** Population rises toward capacity.
4. **Stable.** At capacity, with every supply rate at least the demand. A stable colony never changes until the player changes it. It shows a STABLE mark. This is the Factorio guarantee: built right, it needs no maintenance.

### Capacity
Capacity is the smallest of:
- the housing built;
- for each need, what the supply rate can sustain (supply rate ÷ need per colonist).

A stock with supply coming in faster than it's used does not limit capacity. A stock being drawn down does not lower capacity until it is empty, so a buffer gives the player time to react.

### Needs
- **Every colony:** food, water, air, power, housing.
- **Harsher places add needs:** radiation shielding near a pulsar, heat shielding near a hot star, and so on (the `extra_needs` column). The place itself is the recipe, like a harder science pack.
- Food is where farming comes in: cheap on living worlds but it costs the ecosystem (pillar 5); on dead worlds it means greenhouses that cost power and machines.

### Shortages (proposal)
- When a stock runs out, the colony **stops growing** at once.
- Colonists only **leave slowly**, after the shortage lasts a while, and only down to what the supply supports. A colony is never wiped out by one bad night.
- **Unlocked tiers are never lost.** A shrinking colony loses output, not progress.

### Tiers
A tier is reached when a colony at a place of that tier is **stable at or above the tier's population**. The unlock is permanent and for the whole save (`progression.md`). Tier order follows 0015: the Moon, another planet, a farther planet, another star system, a black hole system, a pulsar system, then more exotic places.

### How it looks (proposal)
- The buildings robots build (habitats, farms, life support) are drawn where they were built.
- As population grows, the colony adds **growth buildings** by itself (small domes, towers, walkways, windows lit at night) spreading along the surface from its centre. Placed from the colony's id, so they are not saved.
- Stages by population, from a few lit domes to a city on the horizon, so progress shows even zoomed out.

## Mobile UI
<!-- How the player sees and controls this on a 360 px wide portrait phone screen, with thumbs. -->
Not designed yet. A sketch:
- On the map, each colony is an icon with its population and a STABLE mark or a warning.
- Tapping a colony opens a card: population ÷ capacity with a growth arrow, and one row per need showing supply against demand and "lasts 14 h" when it's being drawn down.

## Edge cases and failure modes
- A rocket crashes into a colony.
- A vessel carrying colonists crashes. Are they lost?
- Two colonies on the same body: separate, or one colony with two sites?
- Deliveries arrive in bursts, not as a steady rate. Does the "stable" test count an automated delivery route as a supply rate?
- A body with no solid surface (a gas giant): orbital colonies?

## Open questions
<!-- Also add blocking ones to ../open-questions.md. -->
- Where do colonists come from: Earth, an ark ship waiting in orbit, or grown at the colony? Do they have to be flown there by rocket?
- Do colonists *do* anything besides count toward tiers? For example, run advanced factories that robots can't.
- How big a population each tier needs (`data/colony-tiers.csv`).
- Is Earth a colony? In the WALL-E framing, Earth could be empty too.

## Out of scope
- Individual colonists with names, jobs or moods.
- Money (0015).
