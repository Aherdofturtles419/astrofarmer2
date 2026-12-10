# Vision

**Status:** idea
**Source material:** [handoff.md](../reference_material/handoff.md), [concept art](../reference_material/planet_concept.png)

## One sentence
A 2d KSP factory simulation and automation game. 

## Player fantasy
They get to colonize the entire galaxy. Their robots go first, preparing world after world (the Moon, other planets, other stars, a black hole) until colonists can live there, and the growing colonies are the proof of how far they've come ([0014](decisions/0014-robots-prepare-worlds-for-colonists.md), [0015](decisions/0015-progression-through-colonies.md)).

## Pillars

Every design decision is checked against these. They are all equally important. When two of them conflict, decide that case on its own and record it in `decisions/`.

### 1. Real time, always
It runs in real time without time warp, and it doesn't stop when you aren't playing.
*Settles questions like:* "Can I speed up this transfer?" No. Make the wait interesting instead: plan the next thing.

### 2. Every task can be automated
Gathering, building, flying, docking, cargo and refuelling can all be handed to machines and autopilot programs.
*Settles questions like:* "Is this a chore the player has to do forever?" It mustn't be. There has to be a way to automate it.

### 3. Huge off screen
It should run well while an insane amount of things are going on off your screen. Your empire can keep growing with no ceiling.
*Settles questions like:* "Can this system be simulated in full detail?" Only if it stays cheap at thousands of copies and over days of absence. Otherwise use a coarser model.

### 4. Do it by hand first, then automate it
Every automated machine replaces something the player once did themselves. Progression goes from one robot gathering by hand to an industry spread across the galaxy.
*Settles questions like:* "Should this be automatable from the start?" No. Automation is earned after doing the task by hand.

### 5. Industry has a price the living world pays
The ecosystem is a real trade-off to plan around, not a penalty meter. Dead worlds can be mined freely; living worlds have to be managed.
*Settles questions like:* "Is pollution just a number that goes down?" No. It changes the world in ways the player can see and has to respond to.

### 6. Nothing bad happens that you couldn't have seen coming
The world keeps going while you're away, so bad things can happen then: a ship on a collision course hits, a rocket left burning runs out of fuel and falls, the ecosystem wears down. But only as the result of something the player could see and act on before leaving. The game always shows where things are heading (predicted paths, trends, warnings with time to act), and being away never brings a disaster the player had no way to see or prevent. Replaces the earlier "Being away is never a disaster" ([0009](decisions/0009-pillar-6-foreseeable-consequences.md)).
*Settles questions like:* "Can the ecosystem collapse overnight?" Only if the decline was visible and warned about early enough to act on. "Does a rocket keep burning after I close the game?" Yes, as it was set; if its path ends in the ground, the map showed that.

### 7. Plan, then let it fly
Skill lies in designing rockets, routes, factories and autopilot programs, not in fast reflexes. Flying by hand is satisfying, but it is never required for long.
*Settles questions like:* "How hard should manual docking be?" Satisfying, but always replaceable by an autopilot program once unlocked.

### 8. Check-in sized on a phone
A 2-minute session is useful: open the game, read what happened, fix one thing, queue the next launch.
*Settles questions like:* "Where does this screen go?" Everything important is a few taps away, and the "while you were away" summary is the front door.

### 9. Looks real, tuned for fun
Orbits, launch windows and fuel budgets behave like real physics to the player's eye. Numbers can be bent for fun at the cost of realism.
*Settles questions like:* "Is this realistic?" matters less than "Does it look and feel right, and is it fun?"


## What the game is NOT
- **Not a galaxy where every world is worth visiting.** Many worlds are barren or not worth the trip. That makes the universe feel huge and makes scouting (probes, long-range sensors) part of the game. See `systems/galaxy-generation.md`.

## Core loops
### Moment to moment
### Session (one sitting)
### Long term (weeks and months)

## The player's story
### First 30 minutes
### First 10 hours
### Day 30

## Inspirations and how we differ
