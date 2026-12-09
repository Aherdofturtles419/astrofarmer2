import { TAU, wrapAngle } from '../math/util';

/** Position and velocity relative to the planet's centre. */
export interface StateVec {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Shape of the orbit the ship would follow if the engine stayed off (a conic section). */
export interface Orbit {
  /** Angular momentum per unit mass; positive means anticlockwise motion. */
  h: number;
  /** Eccentricity: 0 = circle, below 1 = ellipse, 1 or more = escape. */
  e: number;
  /** Semi-latus rectum: the conic is r = p / (1 + e·cos ν). */
  p: number;
  /** Semi-major axis (negative for escape trajectories). */
  a: number;
  /** World angle of the low point (periapsis). */
  argPe: number;
  /** True anomaly now: angle from periapsis, measured in the direction of motion. */
  nu: number;
  /** Distance from the planet's centre at the low and high points. */
  periapsis: number;
  apoapsis: number;
  /** Seconds per orbit (Infinity when escaping). */
  period: number;
  bound: boolean;
}

export function orbitFromState(s: StateVec, mu: number): Orbit {
  const r = Math.hypot(s.x, s.y);
  const v2 = s.vx * s.vx + s.vy * s.vy;
  const h = s.x * s.vy - s.y * s.vx;
  const rv = s.x * s.vx + s.y * s.vy;
  const k = v2 - mu / r;
  const ex = (k * s.x - rv * s.vx) / mu;
  const ey = (k * s.y - rv * s.vy) / mu;
  const e = Math.hypot(ex, ey);
  const energy = v2 / 2 - mu / r;
  const bound = energy < 0;
  const a = -mu / (2 * energy);
  const p = (h * h) / mu;
  const argPe = e > 1e-9 ? Math.atan2(ey, ex) : Math.atan2(s.y, s.x);
  const dir = h >= 0 ? 1 : -1;
  const nu = wrapAngle((Math.atan2(s.y, s.x) - argPe) * dir);
  return {
    h,
    e,
    p,
    a,
    argPe,
    nu,
    periapsis: bound ? a * (1 - e) : p / (1 + e),
    apoapsis: bound ? a * (1 + e) : Infinity,
    period: bound ? TAU * Math.sqrt((a * a * a) / mu) : Infinity,
    bound,
  };
}

function stumpffC(z: number): number {
  if (z > 1e-6) return (1 - Math.cos(Math.sqrt(z))) / z;
  if (z < -1e-6) return (Math.cosh(Math.sqrt(-z)) - 1) / -z;
  return 1 / 2 - z / 24 + (z * z) / 720;
}

function stumpffS(z: number): number {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (s - Math.sin(s)) / (s * s * s);
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.sinh(s) - s) / (s * s * s);
  }
  return 1 / 6 - z / 120 + (z * z) / 5040;
}

/**
 * Where a coasting ship will be after dt seconds, found directly from Kepler's laws
 * instead of by stepping through time. Works for circles, ellipses and escape paths
 * (the "universal variable" method, Curtis algorithm 3.4).
 *
 * Writes the answer into `out` and returns the universal anomaly χ (pass it back as
 * `guess` next time to speed things up), or null if the solver did not converge.
 */
export function propagate(s0: StateVec, dt: number, mu: number, out: StateVec, guess?: number): number | null {
  const r0 = Math.hypot(s0.x, s0.y);
  const v02 = s0.vx * s0.vx + s0.vy * s0.vy;
  const vr0 = (s0.x * s0.vx + s0.y * s0.vy) / r0;
  const alpha = 2 / r0 - v02 / mu;
  const sqrtMu = Math.sqrt(mu);

  let chi: number;
  if (alpha > 1e-12) {
    // On an ellipse, whole orbits change nothing, so keep dt within one period.
    const period = TAU / (sqrtMu * Math.pow(alpha, 1.5));
    dt %= period;
    chi = sqrtMu * alpha * dt;
  } else {
    chi = guess ?? (sqrtMu * dt) / r0;
  }

  const c1 = (r0 * vr0) / sqrtMu;
  const c2 = 1 - alpha * r0;
  let converged = false;
  for (let i = 0; i < 60; i++) {
    const chi2 = chi * chi;
    const z = alpha * chi2;
    const C = stumpffC(z);
    const S = stumpffS(z);
    const F = c1 * chi2 * C + c2 * chi2 * chi * S + r0 * chi - sqrtMu * dt;
    const dF = c1 * chi * (1 - z * S) + c2 * chi2 * C + r0;
    const delta = F / dF;
    chi -= delta;
    if (Math.abs(delta) < 1e-10 * Math.max(1, Math.abs(chi))) {
      converged = true;
      break;
    }
  }
  if (!converged || !Number.isFinite(chi)) return null;

  const chi2 = chi * chi;
  const z = alpha * chi2;
  const C = stumpffC(z);
  const S = stumpffS(z);
  const f = 1 - (chi2 / r0) * C;
  const g = dt - ((chi2 * chi) / sqrtMu) * S;
  const x = f * s0.x + g * s0.vx;
  const y = f * s0.y + g * s0.vy;
  const r = Math.hypot(x, y);
  const fdot = (sqrtMu / (r * r0)) * (z * S - 1) * chi;
  const gdot = 1 - (chi2 / r) * C;
  out.x = x;
  out.y = y;
  out.vx = fdot * s0.x + gdot * s0.vx;
  out.vy = fdot * s0.y + gdot * s0.vy;
  return chi;
}

/**
 * Where a body on fixed rails is at universe time t, relative to its parent: an ellipse
 * travelled clockwise (the way Earth spins, so every orbit in the home system goes "east").
 *
 * argPe is the world angle of the closest point (anticlockwise from +x), meanAnomalyAtEpoch
 * where along the ellipse it is at time 0. Works straight from the time, so any moment, now or
 * a year from now, costs the same (no stepping). Writes into `out` and returns it.
 */
export function ellipseState(
  a: number,
  e: number,
  argPe: number,
  meanAnomalyAtEpoch: number,
  mu: number,
  t: number,
  out: StateVec,
): StateVec {
  const n = Math.sqrt(mu / (a * a * a));
  // Wrap the mean anomaly first, so it stays precise after months of universe time.
  const M = wrapAngle(meanAnomalyAtEpoch + n * (t % ((2 * Math.PI) / n)));
  // Kepler's equation E − e·sin E = M, by Newton's method (a few steps for small e).
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-14) break;
  }
  const b = a * Math.sqrt(1 - e * e);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const k = 1 - e * cosE;
  // Orbit-plane position and velocity, with the second axis 90° ahead in the direction of travel.
  const xp = a * (cosE - e);
  const yp = b * sinE;
  const vxp = (-a * n * sinE) / k;
  const vyp = (b * n * cosE) / k;
  // Clockwise: "ahead" is 90° clockwise from the periapsis direction.
  const cw = Math.cos(argPe);
  const sw = Math.sin(argPe);
  out.x = xp * cw + yp * sw;
  out.y = xp * sw - yp * cw;
  out.vx = vxp * cw + vyp * sw;
  out.vy = vxp * sw - vyp * cw;
  return out;
}

/**
 * Seconds until a coasting ship first reaches distance `r` from the centre while moving
 * outwards, or null if its path never gets that far. 0 if it is already beyond r and
 * moving out.
 */
export function timeToRadius(s: StateVec, mu: number, r: number): number | null {
  const o = orbitFromState(s, mu);
  const r0 = Math.hypot(s.x, s.y);
  const rv = s.x * s.vx + s.y * s.vy;
  const e = o.e;
  if (o.bound) {
    if (o.apoapsis < r) return null;
    const a = o.a;
    if (e < 1e-12) return null;
    const n = Math.sqrt(mu / (a * a * a));
    // Eccentric anomaly now, and where the path crosses r on the way out (between 0 and π).
    const E0 = Math.atan2(rv / Math.sqrt(mu * a), 1 - r0 / a);
    const Et = Math.acos(Math.max(-1, Math.min(1, (1 - r / a) / e)));
    if (r0 >= r && rv >= 0) return 0;
    let dE = Et - E0;
    if (dE < 0) dE += 2 * Math.PI;
    const M0 = E0 - e * Math.sin(E0);
    const Mt = E0 + dE - e * Math.sin(Et);
    return (Mt - M0) / n;
  }
  // Escape path: r = |a|(e·cosh F − 1).
  const a = -o.a;
  const n = Math.sqrt(mu / (a * a * a));
  const F0 = Math.asinh(rv / (e * Math.sqrt(mu * a)));
  const Ft = Math.acosh(Math.max(1, (1 + r / a) / e));
  if (F0 >= Ft) return 0;
  return (e * Math.sinh(Ft) - Ft - (e * Math.sinh(F0) - F0)) / n;
}
