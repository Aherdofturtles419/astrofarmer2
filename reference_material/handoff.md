# 2D Rocket Game: Project Brief

A simple, beautiful 2D take on Kerbal Space Program 1, made as a **portrait mobile game**. The player flies a rocket off a big circular planet with realistic 2D physics and orbital mechanics. The long-term goal is a procedurally generated galaxy of star systems to explore. There's no title yet.

## Who's building it and how

- Developer: Dwight. He's strong in Python and newer to TypeScript and web development. Explain every change in plain language alongside the code.
- Work in small, incremental steps. Every push should leave the game playable.
- If an approach isn't working, start that piece fresh rather than piling on patches.
- **Workflow:** Dwight works through the Claude Code app linked to this GitHub repo. Each push triggers a GitHub Action that builds and deploys the game. He opens the URL on his phone (Samsung Galaxy S23, Android, Chrome) and refreshes to see the change.
- **Before pushing:** run the game in a headless browser (Playwright) at a phone-sized portrait viewport (S23 is about 360×780 CSS px at 3× pixel ratio). Check a screenshot and the console for errors.

## Tech decisions (made)

- **A plain web game:** TypeScript and HTML Canvas 2D, built with Vite. No game engine. Switch to WebGL later only if performance demands it.
- **Why not Godot:** the game is mostly custom code (orbit math, plus a world drawn entirely in code), so an engine's editor and physics add little. The web gives the fastest loop from phone to phone, lets Claude screenshot-test its own work, and loads almost instantly. Godot's web export would also force GDScript, because C# web export was still experimental in 2026, and it means a large download.
- **Precision:** JavaScript numbers are 64-bit, which is good for orbits. Still nest the coordinates (galaxy → system → body-local) and draw relative to the camera (a floating origin).
- **Install as an app (PWA):** a web manifest with `"orientation": "portrait"` and `"display": "fullscreen"` (or `"standalone"`), so it installs to the home screen and stays in portrait. Size the canvas for `devicePixelRatio` so it's sharp. Respect screen safe areas.
- **Build stamp:** show the short commit hash and build time in a corner, so Dwight can tell the new version loaded. Watch out for service-worker caching: skip the service worker early on, or have it check the network first.
- **Hosting:** GitHub Pages if the repo is public, since free GitHub accounts only serve Pages from public repos. If the repo is private, use Cloudflare Pages or Netlify.
- If Claude pushes to a working branch, the deploy must also run for that branch, or the changes must be merged into main.

## Visual direction (from the concept art)

The reference is `concept/planet_concept.png`, made by `concept/render.py` (Python/numpy). Port its noise, color palettes and cloud shading.

- **Planet:** a big circle. The surface is a thin green layer that fades into brown, then into black toward the core. The planet is drawn as a solid disk, so this cross-section shows.
- **Atmosphere:** sky blue near the ground, with a smooth gradient through deeper blues and indigo into the black of space.
- **Space:** stars in the black that fade in as the atmosphere thins, a faint Milky Way band, and a gray cratered moon. The moon was added in the concept art and is optional.
- **Ground:** covered in grass blades with a few small flowers, with forests and meadows. Trees are either round leafy ones (layered puffs with a highlight) or layered conifers, and conifers are more common on higher ground. Trees and buildings stand straight out from the surface, pointing away from the planet's center.
- **Clouds:**
  - White fair-weather cumulus with flat bottoms, lit from the upper left and shadowed by their own puffs.
  - Gray rain clouds with slanted rain falling from them.
  - Thunderstorms: a tall storm cloud with an anvil-shaped top, heavy rain, lightning, and darker sky and ground beneath it.
- **Launch site (drawn by hand, not procedural):**
  - A launch pad with a red truss service tower and swing arms, floodlights, and round fuel tanks.
  - A VAB close by: a big light-gray building with a tall blue-gray door, an emblem panel and a side building, connected to the pad by a road. The VAB is bigger than the rocket.
- **Rocket (drawn by hand):** a white stack with black roll-pattern bands, an orange stripe, orange-red fins, a dark engine bell, a gray capsule with a window, and an escape tower on top.
- **Scale is cheated:** buildings, trees and clouds are far bigger than they would really be against the planet. The game needs this exaggeration, a camera that zooms in near the ground, or both.
- **Sky colors,** by how far through the atmosphere you are (0 = ground, 1 = space): 0.00 `#C6E8FF`, 0.07 `#A0D7FC`, 0.28 `#7CC2F7`, 0.47 `#5698E9`, 0.62 `#2C58B8`, 0.76 `#111F58`, 0.89 `#06091F`, 1.00 `#03040B`.
- **Crust colors,** by depth in px (the concept art used a planet radius of 2200 px and an atmosphere 380 px thick): 0 `#8ED458`, 2.5 `#70BE42`, 7 `#529E34`, 12 `#40822C`, 17 `#526E2E`, 25 `#705634`, 38 `#785333`, 95 `#65442A`, 175 `#4C3220`, 270 `#2E1F15`, 390 `#120D0A`, 540 `#050404`.

## Procedural rules

- Everything is procedural except the rocket and the buildings (launch pad and VAB).
- The world is deterministic: the same seed always gives the same world. Use a seeded random number generator and seeded noise (Perlin or simplex, layered at several scales).
- Terrain height comes from noise along the planet's surface, flattened around the launch site.
- **Generate on demand:** create a star system or planet from a hash of the galaxy seed and its coordinates or ID, only when it's needed. Save only what the player changed.
- Draw expensive procedural layers (terrain, crust, trees) once into offscreen canvases or tiles and reuse them. Don't redraw them every frame.

## Physics and orbital mechanics

- Realistic 2D gravity (inverse square) and thrust.
- A fixed physics timestep that doesn't depend on frame rate, with a stable integrator: semi-implicit Euler or velocity Verlet, or RK4 if needed.
- **Orbits on rails:** when the rocket is coasting above the atmosphere, calculate its position directly from Kepler's equations (converting between position/velocity and orbital elements) instead of simulating step by step. Only simulate step by step while thrusting or inside the atmosphere.
- Use patched conics with spheres of influence, as KSP does, once there's a moon or other bodies.
- Draw the predicted orbit ahead of the ship, with markers for the high point (apoapsis) and low point (periapsis).
- Atmosphere: simplified drag, with air density falling off with altitude.
- Precision: 64-bit numbers, nested coordinates, and drawing relative to the camera. This avoids KSP's "Kraken" jitter.

## Bigger ideas from earlier design talks

These came from earlier discussions about a 3D low-poly version and aren't decided yet for this 2D game.

**Dwight's own goals:**
- Rockets only, no planes. Simplified atmosphere physics. A scaled-down solar system with KSP-like orbital mechanics.
- No time warp. The world keeps running in real time even when the game is closed, and a trip to the Mars-equivalent should take about 6 real hours.

**Claude's suggestions (open):**
- Orbits on rails make "keeps running while closed" cheap: when the game starts, read the clock and calculate where everything is.
- A 6-hour trip to Mars means the universe runs about 1,000× faster than reality. That calls for small, dense planets: low orbit takes about 15–20 minutes, the home planet's year is about 8.5 hours, and launch windows come roughly every 18 hours.
- For burns that come due while the game is closed: maneuver nodes that run automatically, plus notifications.
- Quitting during atmospheric flight: either freeze that vessel, or only allow quitting from a stable orbit or the ground.
- Core loop: several missions in flight at once while building the next rocket, something like "KSP crossed with an idle game".
- Treat each rocket as a single rigid body, with no wobbly joints between parts.

## Controls (not discussed yet; a starting proposal)

A throttle slider, rotate-left and rotate-right buttons, pinch to zoom and drag to pan. Make the controls big enough for thumbs and keep them clear of the screen's safe areas.

## Build plan (each step should deploy and be playable)

1. **Skeleton:** Vite + TypeScript, a full-screen portrait canvas, the PWA manifest, the GitHub Action deploy, and the build stamp on screen.
2. **Planet:** the circle with its crust gradient, the atmosphere gradient and the starfield, plus a camera with pinch-zoom and pan.
3. **Rocket on the pad:** thrust, rotation, gravity, touch controls and the fixed timestep.
4. **Orbit line:** the predicted orbit with high and low point markers, and coasting on rails.
5. **Procedural surface:** seeded terrain, grass and trees, plus the launch pad and VAB.
6. **Weather:** clouds, rain, storms and lightning.
7. **Later:** staging, a moon and transitions between spheres of influence, saving, more star systems, galaxy generation, and the real-time world.

## Open questions

- Public or private repo? This decides the hosting.
- Game title.
- Touch controls.
- Whether the moon and the "no time warp, runs while closed" rule carry over to the 2D game.
