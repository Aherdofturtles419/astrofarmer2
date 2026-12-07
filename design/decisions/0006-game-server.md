# 0006: The game has a server

**Date:** 2026-12-06
**Status:** accepted
**Replaces:** [0005](0005-offline-catch-up-on-device.md)

## Context
0005 chose catch-up on the phone with no server. Its biggest cost was that the game cannot tell the player about events while it is closed: a web app needs a server to send push notifications. A server also opens up saves that survive a lost phone, play on more than one device, and resistance to clock cheating.

## Decision
The game has a server. What exactly it does (only stores saves and sends notifications, or runs the world itself) is still open; see open-questions.md.

## Consequences
- Push notifications while the game is closed become possible (web push to the installed PWA).
- Saves can live on the server, so they survive a lost phone and can be opened on another device. This needs player accounts.
- The server's clock can be trusted, so moving the phone's clock no longer cheats.
- Hosting now costs money and needs looking after. GitHub Pages alone is no longer enough for the whole game (it can still serve the game's files).
- Every system still needs an **Offline behavior** that can be computed quickly and deterministically for any absence, whether the server or the phone does the computing.
- Open: what happens when the phone has no connection?

## Alternatives considered
- No server, catch-up on the phone (0005): free and simple, but no notifications while closed, no cloud saves, and easy clock cheating.
