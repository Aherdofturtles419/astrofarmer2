# 0007: The server stores saves and sends notifications; the phone simulates

**Date:** 2026-12-06
**Status:** accepted
**Builds on:** [0006](0006-game-server.md)

## Context
0006 added a server but left open what it does: (a) store saves and send notifications while the phone computes the catch-up, or (b) run the world itself.

## Decision
Option (a). The server is thin: accounts, saves, a trusted clock, and push notifications. The phone runs the whole simulation, including the catch-up when the game opens.

## Consequences
- **Notifications come from a timeline the phone predicts.** The world is deterministic, so when the game closes (or saves), the phone simulates ahead and uploads the list of upcoming events it expects (burn due, arrival, storage full, ecosystem warning). The server sends each one when its time comes. Events far in the future are less certain, so the list only reaches a limited distance ahead, and the next save replaces it.
- **Catch-up uses the server's time,** not the phone's clock, so moving the phone's clock doesn't cheat. A player can still edit their own save; acceptable for a single-player game.
- **Hosting stays cheap:** the server does almost no computation.
- **No shared, live multiplayer world.** Lighter multiplayer (trading, leaderboards, visiting a snapshot of someone else's empire) is still possible later.
- **Keep the door open to (b):** the simulation code must not depend on the browser (no DOM, canvas or `window`), so it could run on a Node server later if this decision is ever replaced.
- Catch-up speed on the phone is a hard requirement: a week away must catch up in seconds (see pillar 3, "Huge off screen").

## Alternatives considered
- (b) The server runs the world: cheat-proof and ready for multiplayer, but every system becomes server code, hosting costs grow with the number of players, and the game can't run at all without a connection.
