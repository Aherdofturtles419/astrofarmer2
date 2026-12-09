import { CIRCUMFERENCE, PLANET_RADIUS } from '../config';
import { wrap, wrapDelta } from '../math/util';

// Positions on the planet use an "arc position" s: the distance along the surface
// (at the base radius) measured clockwise from the top of the planet. s and
// s + CIRCUMFERENCE are the same place.
//
// Two frames of reference, both with the planet's centre at (0, 0) and y pointing up:
// - The SURFACE frame turns with the ground. In it the ground never moves, so s = 0 is
//   always the point (0, PLANET_RADIUS). All drawing happens in this frame, and the
//   functions below that take s work in it.
// - The SPACE frame doesn't turn (it is fixed against the stars). Physics and orbits
//   live in it. Earth spins clockwise in it, once an hour: after universe time t the
//   ground has turned clockwise by the angle planet.turnAt(t).
// toSurface / fromSurface convert between them; `turn` is that angle.

/** A stretch of the surface: [s0, s1], or the whole planet. */
export interface Arc {
  s0: number;
  s1: number;
  full: boolean;
}

export const FULL_ARC: Arc = { s0: 0, s1: CIRCUMFERENCE, full: true };

/** Arc position of a world point. */
export function arcOf(x: number, y: number): number {
  return Math.atan2(x, y) * PLANET_RADIUS;
}

/** World angle of the local "up" direction at arc position s. */
export function upAngleAt(s: number): number {
  return Math.PI / 2 - s / PLANET_RADIUS;
}

/** True if s lies within the arc, widened by margin. */
export function inArc(arc: Arc, s: number, margin = 0): boolean {
  if (arc.full) return true;
  const mid = (arc.s0 + arc.s1) / 2;
  const half = (arc.s1 - arc.s0) / 2;
  return Math.abs(wrapDelta(s, mid, CIRCUMFERENCE)) <= half + margin;
}

function lowerBound(items: readonly { s: number }[], s: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (items[m].s < s) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** Call fn for each item inside the arc. Items must be sorted by s, with s in [0, CIRCUMFERENCE). */
export function forEachInArc<T extends { s: number }>(
  items: readonly T[],
  s0: number,
  s1: number,
  fn: (item: T) => void,
): void {
  if (s1 - s0 >= CIRCUMFERENCE) {
    for (const it of items) fn(it);
    return;
  }
  const start = wrap(s0, CIRCUMFERENCE);
  const end = start + (s1 - s0);
  for (let i = lowerBound(items, start); i < items.length && items[i].s <= end; i++) fn(items[i]);
  if (end > CIRCUMFERENCE) {
    const end2 = end - CIRCUMFERENCE;
    for (let i = 0; i < items.length && items[i].s <= end2; i++) fn(items[i]);
  }
}

/** Space-frame point → surface frame, when the ground has turned clockwise by `turn` (rad). */
export function toSurface(x: number, y: number, turn: number): [number, number] {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [x * c - y * s, x * s + y * c];
}

/** Surface-frame point (or direction) → space frame. The reverse of toSurface. */
export function fromSurface(x: number, y: number, turn: number): [number, number] {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [x * c + y * s, -x * s + y * c];
}

/**
 * Velocity (space frame) of the ground, or of the air, which turns with it, at space-frame
 * point (x, y). turnRate is the planet's clockwise spin in rad/s.
 */
export function groundVelocity(x: number, y: number, turnRate: number): [number, number] {
  return [turnRate * y, -turnRate * x];
}
