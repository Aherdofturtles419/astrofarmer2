// Spheres of influence (patched conics): where a coasting path leaves its body's sphere of
// influence, or enters a moon's. Browser-free (simulation code, decision 0007).
//
// Inside a sphere of influence only that body's gravity counts, so a coasting path is an exact
// Kepler orbit (a "patch") until it crosses into another sphere. These functions find the
// crossing; the rocket (warp and skip) and the predicted path (the map) both use them.

import type { Body } from '../world/system';
import { orbitFromState, propagate, timeToRadius, type StateVec } from './orbit';

/**
 * A moon's sphere counts as entered this far inside its edge (m), and left as soon as the path
 * is outside. The small gap stops a path that has just left from counting as re-entering
 * because of rounding.
 */
export const SOI_MARGIN = 0.5;
/** Shortest time step when searching for an encounter (s); at most a graze this short is missed. */
const MIN_SEARCH_STEP = 0.5;

export interface SoiChange {
  /** Universe time of the crossing. */
  time: number;
  /** 'exit' leaves for the parent; 'enter' moves into a moon's sphere. */
  kind: 'exit' | 'enter';
  /** The body whose sphere the path is in after the crossing. */
  to: Body;
}

/** Move a state from `from`'s frame into `to`'s frame (both fixed against the stars) at universe time t. */
export function changeFrame(s: StateVec, from: Body, to: Body, t: number): void {
  const d = from.relativeTo(to, t);
  s.x += d.x;
  s.y += d.y;
  s.vx += d.vx;
  s.vy += d.vy;
}

/** The sphere a state belongs in right now, starting from `body`: leave it if outside, enter a moon if inside one. */
export function soiChangeNow(body: Body, s: StateVec, t: number): Body | null {
  const r = Math.hypot(s.x, s.y);
  if (body.parent && r > body.soi) return body.parent;
  for (const c of body.children) {
    const m = c.stateAt(t);
    if (Math.hypot(s.x - m.x, s.y - m.y) < c.soi - SOI_MARGIN) return c;
  }
  return null;
}

/**
 * The first sphere-of-influence crossing of a coasting path between universe times t0 and t1,
 * or null if it stays in `body`'s sphere. `s` is the state at t0 in body's frame.
 */
export function nextSoiChange(body: Body, s: StateVec, t0: number, t1: number): SoiChange | null {
  if (!(t1 > t0)) return null;
  let best: SoiChange | null = null;
  if (body.parent && Number.isFinite(body.soi)) {
    const dt = timeToRadius(s, body.mu, body.soi);
    if (dt !== null && t0 + dt <= t1) best = { time: t0 + dt, kind: 'exit', to: body.parent };
  }
  for (const c of body.children) {
    const end = best ? best.time : t1;
    const t = encounterTime(body, c, s, t0, end);
    if (t !== null && (!best || t < best.time)) best = { time: t, kind: 'enter', to: c };
  }
  return best;
}

/**
 * When the path first comes within a moon's sphere of influence, between t0 and t1.
 *
 * It steps through time, each step as long as the gap could possibly close in that time: the
 * distance to the sphere's edge divided by the fastest the two could approach (the ship's top
 * speed plus the moon's). So no crossing is jumped over, and far from the moon the steps are
 * long. The crossing is then pinned down by halving the last step.
 */
function encounterTime(body: Body, moon: Body, s: StateVec, t0: number, t1: number): number | null {
  const o = orbitFromState(s, body.mu);
  // Quick test: can the path's distance from the planet ever match the moon's band?
  const rMin = o.periapsis;
  const rMax = o.bound ? o.apoapsis : Infinity;
  if (rMax < moon.nearest - moon.soi || rMin > moon.farthest + moon.soi) return null;
  // Fastest point of the path (vis-viva at the low point; a is negative for escape paths).
  const vShip = Math.sqrt(body.mu * Math.max(0, 2 / Math.max(rMin, 1) - 1 / o.a));
  const vMax = vShip + moon.fastest;
  const edge = moon.soi - SOI_MARGIN;
  const ship: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
  const m: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
  let chi: number | undefined;
  const gap = (t: number): number => {
    const c = propagate(s, t - t0, body.mu, ship, chi);
    if (c === null) return Infinity;
    chi = c;
    moon.stateAt(t, m);
    return Math.hypot(ship.x - m.x, ship.y - m.y) - edge;
  };
  let prev = t0;
  let t = t0;
  for (let i = 0; i < 200000; i++) {
    const d = gap(t);
    if (d <= 0) {
      if (t === t0) return t0;
      let lo = prev;
      let hi = t;
      for (let j = 0; j < 50 && hi - lo > 1e-6; j++) {
        const mid = (lo + hi) / 2;
        if (gap(mid) <= 0) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    if (t >= t1) return null;
    prev = t;
    t = Math.min(t1, t + Math.max(MIN_SEARCH_STEP, d / vMax));
  }
  return null;
}
