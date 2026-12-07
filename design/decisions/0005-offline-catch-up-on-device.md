# 0005: The world catches up on the device; there is no server

**Date:** 2026-12-06
**Status:** replaced by [0006](0006-game-server.md)

## Context
The world keeps running while the game is closed. A browser game on a phone does not run while closed, so either a server simulates the world, or the game works out what happened when it is reopened.

## Decision
No server. When the game opens, it reads the clock and simulates everything from the last save to now, on the phone.

## Consequences
- Every system needs an **Offline behavior** that can be computed quickly for any length of absence (minutes to weeks). Catch-up time must not grow badly with time away: closed-form where possible, otherwise jump from event to event, never step through every second.
- The catch-up must be deterministic: the same save and the same elapsed time always give the same result.
- The player can move the phone's clock to cheat. Acceptable for a single-player game; at most, refuse to go backwards in time.
- No sync between devices; the save lives on one device (export/import could come later).
- **Notifications while closed are limited.** Without a server there is no web push, and the browser cannot reliably schedule notifications for a closed PWA. See open-questions.md.
- No multiplayer unless a later decision adds a server.

## Alternatives considered
- A server that runs the world: real notifications, cheat-proof, multi-device, but costs money and needs operating, and goes against the client-only web setup in 0002.
