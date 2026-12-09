// Ghosts: where a body will be when the predicted path gets near it (glossary: ghost).
// Browser-free (decision 0007).
//
// When a patch of the path passes close to a moon's orbital path, the player needs to know
// where the moon will be at that moment: with an encounter, where it will be on arrival; without
// one, how far the ship will miss it and whether it is early or late. That is how a Moon trip is
// aimed (systems/orbits-and-flight.md, "The predicted path across spheres of influence").

import { GHOST_NEAR_ORBIT } from '../config';
import { wrapAngle } from '../math/util';
import type { Body } from '../world/system';
import type { Patch } from './trajectory';

export interface Ghost {
  body: Body;
  /** Seconds from now: the encounter, or the moment the path is closest to the body's orbital path. */
  time: number;
  /** True when the path enters the body's sphere of influence then. */
  encounter: boolean;
  /** Without an encounter: how far apart the ship and the body are at that moment (m)... */
  miss: number;
  /** ...and how much earlier the ship gets there than the body (s; negative = later). */
  early: number;
}

/**
 * The ghosts for a predicted path: one for each encounter, and one for each moon whose orbital
 * path a patch passes within GHOST_NEAR_ORBIT of its sphere-of-influence radius without
 * entering it. `now` is universe time.
 */
export function findGhosts(patches: readonly Patch[], now: number): Ghost[] {
  const ghosts: Ghost[] = [];
  patches.forEach((p, n) => {
    for (const moon of p.body.children) {
      // A path that has just left a moon's sphere starts on its edge: no ghost for that one.
      if (n > 0 && patches[n - 1].body === moon) continue;
      if (p.end === 'enter' && p.next === moon) {
        ghosts.push({ body: moon, time: p.endTime, encounter: true, miss: 0, early: 0 });
        continue;
      }
      const o = moon.def.orbit;
      if (!o) continue;
      // The moon's orbital path in polar form: r = a(1 − e²) / (1 + e·cos(angle − periapsis)).
      const semiLatus = o.semiMajorAxis * (1 - o.eccentricity * o.eccentricity);
      const near = GHOST_NEAR_ORBIT * moon.soi;
      let best = Infinity;
      let bestIndex = 0;
      let bestAngle = 0;
      for (let i = 0; i < p.times.length; i++) {
        const x = p.points[2 * i];
        const y = p.points[2 * i + 1];
        const angle = Math.atan2(y, x);
        const onOrbit = semiLatus / (1 + o.eccentricity * Math.cos(angle - o.argPeriapsis));
        const d = Math.abs(Math.hypot(x, y) - onOrbit);
        if (d < best) {
          best = d;
          bestIndex = i;
          bestAngle = angle;
        }
      }
      if (best > near) continue;
      const bestTime = p.times[bestIndex];
      const m = moon.stateAt(now + bestTime);
      const miss = Math.hypot(p.points[2 * bestIndex] - m.x, p.points[2 * bestIndex + 1] - m.y);
      // Moons go round clockwise, so their angle falls with time. If the moon's angle is still
      // above the ship's, it hasn't got there yet: the ship is early.
      const rate = Math.sqrt(p.body.mu / o.semiMajorAxis ** 3);
      const early = wrapAngle(Math.atan2(m.y, m.x) - bestAngle) / rate;
      ghosts.push({ body: moon, time: bestTime, encounter: false, miss, early });
    }
  });
  return ghosts;
}
