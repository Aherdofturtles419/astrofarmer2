// Maneuver nodes (design/systems/orbits-and-flight.md, "Maneuver nodes"): planned burns placed on
// the predicted path. Browser-free (decision 0007).
//
// In 2D a node has two handles: prograde (speed up or slow down along the path) and radial (away
// from or towards the body). When a node is placed or edited, the state the ship would have right
// after the burn is worked out and kept (`target`); the planned path after the node comes from it,
// so it stays put while the player burns. What is left to burn is the difference between that
// planned velocity and where the ship is actually heading. Nothing burns by itself: with no
// autopilot, a missed node stays a plan until it is done or deleted.
//
// Python comparison: ManeuverNode is a small dataclass; planPath is a pure function that returns
// lists of patches (a list of lists).

import type { Body } from '../world/system';
import { propagate, type StateVec } from './orbit';
import { predictPath, type Patch } from './trajectory';

export interface ManeuverNode {
  /** Universe time of the burn (its middle). */
  time: number;
  /** Δv along the direction of motion (m/s, negative = retrograde)... */
  prograde: number;
  /** ...and outwards, square to it (m/s, negative = radial in). */
  radial: number;
  /** The body whose sphere the ship is in at the node. */
  body: Body;
  /** The ship's state right after the burn, in `body`'s space frame at `time`. Fixed until the node is edited. */
  target: StateVec;
}

/** Directions at a state: prograde (along the velocity) and radial out (square to it, away from the body). */
export function nodeBasis(s: StateVec): { px: number; py: number; rx: number; ry: number } {
  const v = Math.hypot(s.vx, s.vy) || 1;
  const px = s.vx / v;
  const py = s.vy / v;
  let rx = -py;
  let ry = px;
  if (rx * s.x + ry * s.y < 0) {
    rx = -rx;
    ry = -ry;
  }
  return { px, py, rx, ry };
}

/** A state with a burn of (prograde, radial) added to its velocity. */
export function applyBurn(s: StateVec, prograde: number, radial: number): StateVec {
  const b = nodeBasis(s);
  return { x: s.x, y: s.y, vx: s.vx + prograde * b.px + radial * b.rx, vy: s.vy + prograde * b.py + radial * b.ry };
}

/** The total Δv of a node (m/s). */
export function nodeDeltaV(n: ManeuverNode): number {
  return Math.hypot(n.prograde, n.radial);
}

/**
 * Where the ship is at `t` seconds from now on a list of patches (one leg of the path), in the
 * space frame of the body it is going round then; null if the path doesn't get there (it hits
 * the ground first, or `t` is before it starts).
 */
export function stateOnPath(patches: readonly Patch[], t: number): { body: Body; state: StateVec; index: number } | null {
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i];
    if (t < p.start - 1e-6 || t > p.endTime + 1e-6) continue;
    const out: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    if (propagate(p.startState, Math.max(0, t - p.start), p.body.mu, out) === null) return null;
    return { body: p.body, state: out, index: i };
  }
  return null;
}

/** Move a patch's times (all seconds from now) by `dt`. */
function shiftPatch(p: Patch, dt: number, leg: number): Patch {
  const shift = <M extends { time: number }>(m: M | null): M | null => m && { ...m, time: m.time + dt };
  return {
    ...p,
    times: p.times.map((t) => t + dt),
    start: p.start + dt,
    endTime: p.endTime + dt,
    apoapsis: shift(p.apoapsis),
    periapsis: shift(p.periapsis),
    impact: shift(p.impact),
    leg,
  };
}

/** A leg of the path cut at `t` seconds from now, where the next node is: the part after it is replaced by the plan. */
function cutAt(patches: readonly Patch[], t: number): Patch[] {
  const out: Patch[] = [];
  for (const p of patches) {
    if (p.start > t) break;
    if (p.endTime <= t) {
      out.push(p);
      continue;
    }
    const at = stateOnPath([p], t);
    const points: number[] = [];
    const times: number[] = [];
    for (let i = 0; i < p.times.length && p.times[i] < t; i++) {
      points.push(p.points[2 * i], p.points[2 * i + 1]);
      times.push(p.times[i]);
    }
    if (at) {
      points.push(at.state.x, at.state.y);
      times.push(t);
    }
    const before = <M extends { time: number }>(m: M | null): M | null => (m && m.time <= t ? m : null);
    out.push({ ...p, points, times, apoapsis: before(p.apoapsis), periapsis: before(p.periapsis), impact: null, end: 'node', endTime: t, next: null });
    break;
  }
  return out;
}

/**
 * The predicted path with maneuver nodes, as legs: leg 0 is the path the ship is on, up to the
 * first node; leg k is the path planned after node k, up to the next node. Each leg has up to
 * `maxPatches` patches. `state` is the ship's state round `body` at universe time `now`; patch
 * times are seconds from now.
 *
 * Nodes from index `retargetFrom` on get a new `target`, worked out from the leg before them and
 * their handles (do this after placing or editing a node: the nodes after it change too). A node
 * the path never reaches (it hits the ground first) ends the plan there.
 */
export function planPath(body: Body, state: StateVec, now: number, nodes: ManeuverNode[], maxPatches: number, retargetFrom = Infinity): Patch[][] {
  const legs: Patch[][] = [predictPath(body, state, now, maxPatches)];
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k];
    const before = legs[k];
    const dt = n.time - now;
    if (k >= retargetFrom) {
      const at = stateOnPath(before, Math.max(0, dt));
      if (!at) break;
      n.body = at.body;
      n.target = applyBurn(at.state, n.prograde, n.radial);
    }
    // Cut the leg before at the node, unless the node is already behind the ship (then the
    // ship's own path stays whole: the burn is late, or missed).
    if (dt > 0) legs[k] = cutAt(before, dt);
    // The plan after the node: from the target, brought up to now if the node is in the past.
    const from = Math.max(now, n.time);
    const s: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    if (propagate(n.target, from - n.time, n.body.mu, s) === null) break;
    legs.push(predictPath(n.body, s, from, maxPatches).map((p) => shiftPatch(p, from - now, k + 1)));
  }
  return legs;
}

/** What is left to burn for a node, in its prograde / radial directions where the ship is (m/s). */
export interface BurnLeft {
  prograde: number;
  radial: number;
  total: number;
  /** Direction to point, in the node body's space frame (rad). */
  angle: number;
}

/**
 * What is left to burn for node `n`: its planned velocity minus the velocity the ship has at the
 * node's moment, both at that moment. Before the node, the ship's comes from `before` (the leg
 * before the node). Once the node has passed (a burn running late, or a missed node), it comes
 * from the ship's orbit now (`ship`, round `shipBody`) traced back to that moment, so what is left
 * stays the same however long ago the node was. Null if they can't be compared (the ship isn't
 * round the node's body).
 */
export function burnLeft(n: ManeuverNode, before: readonly Patch[], now: number, ship: StateVec, shipBody: Body): BurnLeft | null {
  const dt = n.time - now;
  let cur: StateVec;
  if (dt > 0) {
    const at = stateOnPath(before, dt);
    if (!at || at.body !== n.body) return null;
    cur = at.state;
  } else {
    if (shipBody !== n.body) return null;
    cur = { x: 0, y: 0, vx: 0, vy: 0 };
    if (propagate(ship, dt, n.body.mu, cur) === null) return null;
  }
  const tgt = n.target;
  const dx = tgt.vx - cur.vx;
  const dy = tgt.vy - cur.vy;
  const b = nodeBasis(cur);
  return { prograde: dx * b.px + dy * b.py, radial: dx * b.rx + dy * b.ry, total: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
}
