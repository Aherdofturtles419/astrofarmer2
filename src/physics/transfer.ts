// Transfer orbits worked out by hand, for tests, screenshots and the debug console (until
// maneuver nodes exist, step 17). Browser-free (decision 0007).

import type { Body } from '../world/system';
import type { StateVec } from './orbit';

/**
 * A ship just after the burn of a minimum-energy (Hohmann) transfer from a circular orbit of
 * radius r1 round `planet` to its moon, timed so it arrives where the moon will be. `aim`
 * moves the high point outwards (m) so the ship passes beside the moon instead of hitting it.
 * The state is in the planet's frame; everything goes round clockwise.
 */
export function moonTransfer(planet: Body, moon: Body, time: number, r1: number, aim = 0): StateVec {
  let r2 = Math.hypot(moon.stateAt(time).x, moon.stateAt(time).y) + aim;
  let theta = 0;
  let a = (r1 + r2) / 2;
  // The flight time depends on how far the moon is when the ship arrives, so repeat a few times.
  for (let i = 0; i < 6; i++) {
    a = (r1 + r2) / 2;
    const flight = Math.PI * Math.sqrt((a * a * a) / planet.mu);
    const m = moon.stateAt(time + flight);
    r2 = Math.hypot(m.x, m.y) + aim;
    // Half an orbit later the ship is on the opposite side, where the moon will be.
    theta = Math.atan2(m.y, m.x) + Math.PI;
  }
  const v = Math.sqrt(planet.mu * (2 / r1 - 1 / a));
  return {
    x: r1 * Math.cos(theta),
    y: r1 * Math.sin(theta),
    vx: v * Math.sin(theta),
    vy: -v * Math.cos(theta),
  };
}
