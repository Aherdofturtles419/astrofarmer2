import { MU, PLANET_RADIUS } from '../config';
import { toSurface } from '../world/arc';
import { orbitFromState, type Orbit, type StateVec } from './orbit';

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
/** Stop drawing escape paths this far from the planet's centre. */
const ESCAPE_LIMIT = 5 * PLANET_RADIUS;

/**
 * Predict the coasting path. Points are spaced evenly in the eccentric (or, for escape
 * paths, hyperbolic) anomaly, which spreads them well even for very thin orbits such as
 * flying almost straight up.
 *
 * groundHeight(s) gives the ground height above the base radius at arc position s (in the
 * surface frame). The ground has turned clockwise by `turnNow` and keeps turning at `turnRate`
 * rad/s while the ship flies, so the path is checked against the ground where it will be when
 * the ship gets there.
 */
export function predictTrajectory(
  state: StateVec,
  groundHeight: (s: number) => number,
  turnNow = 0,
  turnRate = 0,
): Trajectory {
  const o = orbitFromState(state, MU);
  const dir = o.h >= 0 ? 1 : -1;
  const cw = Math.cos(o.argPe);
  const sw = Math.sin(o.argPe);
  const out: Trajectory = { orbit: o, points: [state.x, state.y], times: [0], apoapsis: null, periapsis: null, impact: null };

  // Orbit-plane coordinates (x towards the low point, y 90° ahead in the direction of motion) to world.
  const toWorld = (xp: number, yp: number): [number, number] => [xp * cw - dir * yp * sw, xp * sw + dir * yp * cw];
  const below = (x: number, y: number, t: number): boolean =>
    Math.hypot(x, y) < PLANET_RADIUS + groundHeight((Math.atan2(x, y) - turnNow - turnRate * t) * PLANET_RADIUS);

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
    const n = Math.sqrt(MU / (a * a * a));
    // For near-circles, take it from the true anomaly instead: there both numbers above are
    // rounding noise, and the direction of the low point (argPe) comes from the same noise.
    u0 =
      e < 0.1
        ? Math.atan2(Math.sqrt(1 - e * e) * Math.sin(o.nu), e + Math.cos(o.nu))
        : Math.atan2(rv / Math.sqrt(MU * a), 1 - r0 / a);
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
    u0 = Math.asinh(rv / (e * Math.sqrt(MU * a)));
    const n = Math.sqrt(MU / (a * a * a));
    const m0 = e * Math.sinh(u0) - u0;
    timeAt = (F) => (e * Math.sinh(F) - F - m0) / n;
    const coshMax = (ESCAPE_LIMIT / a + 1) / e;
    u1 = Math.max(u0, Math.acosh(Math.max(1, coshMax)));
    if (u0 <= 0) peU = 0;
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
      out.periapsis = { x, y, altitude: o.periapsis - PLANET_RADIUS, time: timeAt(peU) };
    }
    if (!Number.isNaN(apU) && apU >= u0 && apU <= u1) {
      const [x, y] = at(apU);
      out.apoapsis = { x, y, altitude: o.apoapsis - PLANET_RADIUS, time: timeAt(apU) };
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
