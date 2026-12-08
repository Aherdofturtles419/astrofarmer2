# 0010: No server in milestone 1

**Date:** 2026-12-08
**Status:** accepted

## Context
[0007](0007-server-stores-saves-phone-simulates.md) settles that the game will have a thin server: accounts, saves, a trusted clock and notifications. Milestone 1 (foundation, creative mode) is about flying: build a rocket, reach the Moon, land, walk around. Building accounts, hosting and save syncing at the same time would delay that, and creative mode has nothing to cheat, so it doesn't need a trusted clock.

## Decision
Milestone 1 has no server. Saves live on the device, in the browser's storage (IndexedDB), with Export and Import buttons. Universe time comes from the device's clock through one `now()` function.

## Consequences
- Saves are a versioned JSON file, so the same file can be uploaded when the server arrives.
- Export / Import gives a backup and moves saves between the desktop and the phone during development.
- A browser can clear its storage (for example when the user clears site data). Export covers that; installing the game as an app makes storage more durable.
- No notifications in milestone 1 (they need the server, and are out of this milestone anyway).
- Changing the phone's clock skips or holds time. Acceptable in creative mode.
- 0007 still stands; the server arrives in a later milestone.

## Alternatives considered
- Server from milestone 1: accounts, hosting and syncing before the first Moon landing. Too much non-game work up front.
