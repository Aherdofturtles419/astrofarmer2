# Spike: a precomputed sky colour table

**Date:** 2026-12-09 · **Step:** milestone 1, step 8 · **Result:** passes; use the table.

## Question
Can the sky, the Sun's disc and sunlight be coloured from real light scattering (Rayleigh, Mie and ozone) and still run at 60 fps on the Samsung Galaxy S23 (`../data/performance.csv`)? Fallback if not: a hand-tuned colour ramp by Sun angle.

## What was built
- `src/world/scattering.ts` (browser-free): `SkyTable` computes, once per atmosphere when the game loads, the sky colour and the sunlight colour for 48 heights × 128 Sun angles (from 26° below the horizon to straight up). It is worked out for a real-size planet (Earth: 6371 km, air to 80 km), and the game's air height is mapped onto it, because the game's 3 km of air is far too thin to redden a sunset. Calibrated so the noon sky at the ground matches the concept art's #C6E8FF. Settings: [`../data/atmospheres.csv`](../data/atmospheres.csv).
- `src/render/skyView.ts`: each frame, the screen is cut into 6 × 6 CSS-pixel cells; each cell's colour is looked up from the table (by height and by the Sun's angle, plus the glow round the Sun), written to a small image and stretched over the screen.
- Sunlight and skylight colours from the same table light the world layer (step 7), so the ground, clouds and rocket go golden at sunset.
- The hand ramp (`SIMPLE_AIR` in `src/world/light.ts`) is kept for atmospheres without scattering settings.

## Results
Headless Chromium on the cloud machine, phone-sized window at 3× pixels; "CPU 4×" uses the DevTools CPU slowdown as a rough stand-in for a phone.

| Measure | Normal | CPU 4× slower |
|---|---|---|
| Building the table (once, at load) | 50 ms | 220 ms |
| Sky colours per frame, on the pad | 0.6 ms | 2.5 ms |
| … during the ascent | 0.5 ms | 2.2 ms |
| … in orbit | 0.3 ms | 1.3 ms |
| … at dusk | 0.6 ms | 2.4 ms |

At 4 × 4 cells it was about twice that (1.2 ms, 5.3 ms slowed); 6 × 6 looks the same, since the sky has no sharp edges. A 60 fps frame has 16.7 ms, so the sky costs about 15% of it at worst.

Stretching the small image over the screen is slow in this headless browser (up to 8 ms) because it has no GPU and draws everything in software; on a phone that is a GPU copy. The same goes for the light layer from step 7: frames take about 35–40 ms here in total, mostly copying full-screen images in software.

## Decision
Use the table. Confirm on a real S23 in step 19 (the phone check); if it is too slow there, use bigger cells first, then the hand ramp.
