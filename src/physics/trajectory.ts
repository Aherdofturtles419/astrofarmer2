import { toSurface } from '../world/arc';
import type { Body } from '../world/system';
import { orbitFromState, propagate, timeToRadius, type Orbit, type StateVec } from './orbit';
import { changeFrame, nextSoiChange } from './soi';

/** A labelled point on the predicted path. */
export interface PathMarker {
  x: number;
  y: number;
  /** Height above the base radius. */
  altitude: number;
  /** Seconds from now until the ship gets there. */
  time: number;
}

/** The path the ship will follow if the engine stays off. */
export interface Trajectory {
  orbit: Orbit;
  /** Space-frame points [x0, y0, x1, y1, ...] from the ship forwards. */
  points: number[];
  /** Seconds from now until the ship reaches each point (one per point). */
  times: number[];
  apoapsis: PathMarker | null;
  periapsis: PathMarker | null;
  /** Where the path meets the ground, if it does. */
  impact: { x: number; y: number; time: number } | null;
}

const SAMPLES = 900;

/** The body a path is predicted round, as predictTrajectory needs it. */
export interface PathBody {
  mu: number;
  /** Base radius (m). */
  radius: number;
  /** Ground height above the base radius at arc position s, in the surface frame. */
  groundHeight(s: number): number;
  /** How far the surface frame has turned now (clockwise, rad), and how fast it turns (rad/s). */
  turnNow: number;
  turnRate: number;
  /** Stop escape paths this far from the centre (the edge of the sphere of influence). */
  limit: number;
  /** Stop the path this many seconds from now (where it crosses into another sphere). */
  until?: number;
}

/**
 * Predict the coasting path round one body. Points are spaced evenly in the eccentric (or,
 * for escape paths, hyperbolic) anomaly, which spreads them well even for very thin orbits
 * such as flying almost straight up.
 *
 * The ground has turned clockwise by `turnNow` and keeps turning at `turnRate` rad/s while the
 * ship flies, so the path is checked against the ground where it will be when the ship gets
 * there.
 */
export function predictTrajectory(state: StateVec, body: PathBody): Trajectory {
  const { mu, radius: R, groundHeight, turnNow, turnRate } = body;
  const until = body.until ?? Infinity;
  const o = orbitFromState(state, mu);
  const dir = o.h >= 0 ? 1 : -1;
  const cw = Math.cos(o.argPe);
  const sw = Math.sin(o.argPe);
  const out: Trajectory = { orbit: o, points: [state.x, state.y], times: [0], apoapsis: null, periapsis: null, impact: null };

  // Orbit-plane coordinates (x towards the low point, y 90° ahead in the direction of motion) to world.
  const toWorld = (xp: number, yp: number): [number, number] => [xp * cw - dir * yp * sw, xp * sw + dir * yp * cw];
  const below = (x: number, y: number, t: number): boolean =>
    Math.hypot(x, y) < R + groundHeight((Math.atan2(x, y) - turnNow - turnRate * t) * R);

  let at: (u: number) => [number, number];
  /** Seconds from now to anomaly u (Kepler's equation). */
  let timeAt: (u: number) => number;
  let u0: number;
  let u1: number;
  let apU = NaN;
  let peU = NaN;
  const e = o.e;
  const r0 = Math.hypot(state.x, state.y);
  const rv = state.x * state.vx + state.y * state.vy;
  // The starting anomaly comes straight from position and velocity. (Going via the true
  // anomaly breaks down for flights that go almost straight up and down.)
  if (o.bound) {
    const a = o.a;
    const b = a * Math.sqrt(Math.max(0, 1 - e * e));
    at = (E) => toWorld(a * (Math.cos(E) - e), b * Math.sin(E));
    const n = Math.sqrt(mu / (a * a * a));
    // For near-circles, take it from the true anomaly instead: there both numbers above are
    // rounding noise, and the direction of the low point (argPe) comes from the same noise.
    u0 =
      e < 0.1
        ? Math.atan2(Math.sqrt(1 - e * e) * Math.sin(o.nu), e + Math.cos(o.nu))
        : Math.atan2(rv / Math.sqrt(mu * a), 1 - r0 / a);
    u1 = u0 + 2 * Math.PI;
    const m0 = u0 - e * Math.sin(u0);
    timeAt = (E) => (E - e * Math.sin(E) - m0) / n;
    // Next low point and high point ahead of the ship.
    peU = Math.ceil(u0 / (2 * Math.PI)) * 2 * Math.PI;
    apU = Math.ceil((u0 - Math.PI) / (2 * Math.PI)) * 2 * Math.PI + Math.PI;
  } else {
    const a = Math.min(-o.a, 1e12);
    const b = a * Math.sqrt(Math.max(0, e * e - 1));
    at = (F) => toWorld(a * (e - Math.cosh(F)), b * Math.sinh(F));
    u0 = Math.asinh(rv / (e * Math.sqrt(mu * a)));
    const n = Math.sqrt(mu / (a * a * a));
    const m0 = e * Math.sinh(u0) - u0;
    timeAt = (F) => (e * Math.sinh(F) - F - m0) / n;
    const coshMax = (body.limit / a + 1) / e;
    u1 = Math.max(u0, Math.acosh(Math.max(1, coshMax)));
    if (u0 <= 0) peU = 0;
  }
  // Cut the path where it crosses into another sphere of influence. Time only grows along the
  // path, so halving finds the anomaly for that moment.
  if (until < timeAt(u1)) {
    let lo = u0;
    let hi = u1;
    for (let j = 0; j < 60; j++) {
      const mid = (lo + hi) / 2;
      if (timeAt(mid) < until) lo = mid;
      else hi = mid;
    }
    u1 = lo;
  }

  const step = (u1 - u0) / SAMPLES;
  let prev = u0;
  let wasBelow = below(state.x, state.y, 0);
  for (let i = 1; i <= SAMPLES; i++) {
    const u = u0 + step * i;
    const [x, y] = at(u);
    const t = timeAt(u);
    const isBelow = below(x, y, t);
    if (isBelow && !wasBelow) {
      // Find the impact point between the last two samples.
      let lo = prev;
      let hi = u;
      for (let j = 0; j < 20; j++) {
        const mid = (lo + hi) / 2;
        const [mx, my] = at(mid);
        if (below(mx, my, timeAt(mid))) hi = mid;
        else lo = mid;
      }
      const [ix, iy] = at(hi);
      const it = timeAt(hi);
      out.points.push(ix, iy);
      out.times.push(it);
      out.impact = { x: ix, y: iy, time: it };
      u1 = hi;
      break;
    }
    wasBelow = isBelow;
    out.points.push(x, y);
    out.times.push(t);
    prev = u;
  }

  // Only label the high and low points if the ship gets there before hitting the ground,
  // and only if the orbit is not (almost) a circle, where they would jump around.
  if (e > 0.003) {
    if (peU >= u0 && peU <= u1) {
      const [x, y] = at(peU);
      out.periapsis = { x, y, altitude: o.periapsis - R, time: timeAt(peU) };
    }
    if (!Number.isNaN(apU) && apU >= u0 && apU <= u1) {
      const [x, y] = at(apU);
      out.apoapsis = { x, y, altitude: o.apoapsis - R, time: timeAt(apU) };
    }
  }
  return out;
}

/**
 * The path as it should be drawn, in the surface frame (see world/arc.ts).
 *
 * - followGround = false (the map): each point as it is in space now. The map turns with
 *   the stars, so an orbit stays still on screen while the planet turns under it.
 * - followGround = true (flying near the ground): each point over the patch of ground the
 *   ship will be above when it gets there, so the end of the path is the real landing spot.
 */
export function pathInSurfaceFrame(t: Trajectory, turnNow: number, turnRate: number, followGround: boolean): Trajectory {
  const turn = (time: number): number => turnNow + (followGround ? turnRate * time : 0);
  const points: number[] = [];
  for (let i = 0; i < t.times.length; i++) {
    const [x, y] = toSurface(t.points[2 * i], t.points[2 * i + 1], turn(t.times[i]));
    points.push(x, y);
  }
  const move = <M extends { x: number; y: number; time: number }>(m: M | null): M | null => {
    if (!m) return null;
    const [x, y] = toSurface(m.x, m.y, turn(m.time));
    return { ...m, x, y };
  };
  return { ...t, points, apoapsis: move(t.apoapsis), periapsis: move(t.periapsis), impact: move(t.impact) };
}

/** How a patch of the predicted path ends. */
export type PatchEnd = 'none' | 'impact' | 'exit' | 'enter' | 'node';

/** One piece of the predicted path inside a single sphere of influence (glossary: patch). */
export interface Patch extends Trajectory {
  /** The body it goes round; its points are in that body's space frame. */
  body: Body;
  /** Seconds from now when the ship enters this patch (0 for the first). */
  start: number;
  end: PatchEnd;
  /** Seconds from now when the patch ends (Infinity if it goes on round). */
  endTime: number;
  /** For 'exit' and 'enter': the body whose sphere comes next. */
  next: Body | null;
  /** The ship's state at the start of the patch, in its body's space frame (to find any point on it exactly). */
  startState: StateVec;
  /** 0 for the path the ship is on; k for the path planned after its k-th maneuver node (src/physics/nodes.ts). */
  leg: number;
}

/** How far out to draw an escape path round a body whose sphere has no edge (the star). */
function pathLimit(b: Body): number {
  if (Number.isFinite(b.soi)) return b.soi;
  const far = b.children.reduce((m, c) => Math.max(m, c.farthest), 0);
  return Math.max(50 * b.radius, 2 * far);
}

/**
 * The predicted coasting path, as up to `maxPatches` patches: it follows the path from one
 * sphere of influence into the next (leaving Earth's, entering the Moon's) until it hits the
 * ground, goes round without crossing anything, or runs out of patches. `now` is universe time;
 * all times in the result are seconds from now.
 */
export function predictPath(body: Body, state: StateVec, now: number, maxPatches: number): Patch[] {
  const patches: Patch[] = [];
  let b = body;
  let t = now;
  const s: StateVec = { x: state.x, y: state.y, vx: state.vx, vy: state.vy };
  for (let i = 0; i < maxPatches; i++) {
    const o = orbitFromState(s, b.mu);
    const limit = pathLimit(b);
    // Look one orbit ahead, or along an escape path until it reaches the edge.
    const horizon = o.bound ? o.period : (timeToEdge(s, b.mu, limit) ?? 0);
    const change = nextSoiChange(b, s, t, t + horizon);
    const turnNow = b.turnAt(t);
    const traj = predictTrajectory(s, {
      mu: b.mu,
      radius: b.radius,
      groundHeight: (x) => b.terrain.groundHeight(x),
      turnNow,
      turnRate: b.turnRate,
      limit,
      until: change ? change.time - t : undefined,
    });
    const offset = t - now;
    const shift = <M extends { time: number }>(m: M | null): M | null => m && { ...m, time: m.time + offset };
    const patch: Patch = {
      ...traj,
      times: traj.times.map((x) => x + offset),
      apoapsis: shift(traj.apoapsis),
      periapsis: shift(traj.periapsis),
      impact: shift(traj.impact),
      body: b,
      start: offset,
      end: traj.impact ? 'impact' : change ? change.kind : 'none',
      endTime: traj.impact ? traj.impact.time + offset : change ? change.time - now : Infinity,
      next: !traj.impact && change ? change.to : null,
      startState: { x: s.x, y: s.y, vx: s.vx, vy: s.vy },
      leg: 0,
    };
    patches.push(patch);
    if (traj.impact || !change) break;
    // Carry on from the crossing, in the next body's frame.
    const out: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    if (propagate(s, change.time - t, b.mu, out) === null) break;
    changeFrame(out, b, change.to, change.time);
    Object.assign(s, out);
    b = change.to;
    t = change.time;
  }
  return patches;
}

/** Seconds until an escape path reaches distance `limit`. */
function timeToEdge(s: StateVec, mu: number, limit: number): number | null {
  const r = Math.hypot(s.x, s.y);
  if (r >= limit) return 0;
  return timeToRadius(s, mu, limit);
}

/**
 * A patch as it should be drawn by a camera on body `ref` (in ref's surface frame, turned by
 * `turnNow`), at universe time `now`.
 *
 * A patch round ref itself is drawn as pathInSurfaceFrame does. A patch round another body is
 * drawn round that body where it will be when the ship enters the patch (KSP style), which is
 * where its ghost is drawn; so the path into a moon's sphere joins up with the path round it.
 */
export function placePatch(patch: Patch, ref: Body, now: number, turnNow: number, followGround: boolean): Patch {
  if (patch.body === ref) return { ...patch, ...pathInSurfaceFrame(patch, turnNow, ref.turnRate, followGround) };
  const at = patch.body.relativeTo(ref, now + patch.start);
  const moved = (x: number, y: number): [number, number] => toSurface(x + at.x, y + at.y, turnNow);
  const points: number[] = [];
  for (let i = 0; i < patch.points.length; i += 2) points.push(...moved(patch.points[i], patch.points[i + 1]));
  const move = <M extends { x: number; y: number }>(m: M | null): M | null => {
    if (!m) return null;
    const [x, y] = moved(m.x, m.y);
    return { ...m, x, y };
  };
  return { ...patch, points, apoapsis: move(patch.apoapsis), periapsis: move(patch.periapsis), impact: move(patch.impact) };
}
