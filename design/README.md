# Design

This folder is the plan for the game. The code's how-to lives in the root `README.md`; this folder says what the game *is* and *why*.

## How the folder works

| Path | What goes there |
|---|---|
| `00-vision.md` | Pillars, the player fantasy, what the game is not, the core loops. |
| `glossary.md` | The exact meaning of every game term. Every doc uses these words this way. |
| `systems-map.md` | One diagram of how the systems connect, built from each doc's Consumes / Produces table. |
| `roadmap.md` | Milestones as playable slices. |
| `milestones/` | One file per milestone: what the player can do, and the checklist of questions to answer before building it. |
| `open-questions.md` | One list of unresolved questions, each linked to the doc it blocks. |
| `foundations/` | Time, scale, saving, platform. Decide these first; every system depends on them. |
| `systems/` | One file per game system, all using the template below. |
| `decisions/` | Numbered decision records. Never edit an accepted one; write a new one that replaces it. Copy `0000-template.md`. |
| `data/` | Tuning tables (resources, recipes, parts). Numbers live here, not in prose. |
| `spikes/` | Notes from small throwaway prototypes that answer risky questions. One file per spike: question, what was built, result, the decision it led to. |

## Status meanings

- **idea**: a heading and a few notes. Nothing is settled.
- **draft**: written out, still changing.
- **agreed**: settled enough to build. Changes need a decision record.
- **built**: in the game. The doc's **Code** line points to where.

## The system template

Every file in `foundations/` and `systems/` has these sections:

1. **Purpose**: what the player does and feels.
2. **Consumes / Produces**: everything crossing into or out of the system.
3. **State**: exactly what is saved.
4. **Offline behavior**: what happens while the game is closed. One of: calculable for any moment, rates until the next event, scheduled events, a coarse feedback model, or not allowed offline. A system that can't answer this can't ship.
5. **Rules and numbers**, linking to `data/`.
6. **Mobile UI**: on a 360 px portrait screen, with thumbs.
7. **Edge cases and failure modes**.
8. **Open questions** and **Out of scope**.

## Order of work

1. `00-vision.md` and the four `foundations/` docs.
2. The core loop as a story in `00-vision.md`: the first 30 minutes, the first 10 hours, day 30.
3. System docs in dependency order. Early-game systems in full; late-game ones can stay at **idea**.
4. Prototype the riskiest unknowns as you go (`spikes/`) instead of finishing every doc first.
