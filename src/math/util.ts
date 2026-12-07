export const TAU = Math.PI * 2;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth 0→1 ramp between two edges (the edges may be given in either order). */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Wrap x into [0, period). */
export function wrap(x: number, period: number): number {
  const r = x % period;
  return r < 0 ? r + period : r;
}

/** Shortest signed difference a − b on a loop of the given length, in (−period/2, period/2]. */
export function wrapDelta(a: number, b: number, period: number): number {
  let d = wrap(a - b, period);
  if (d > period / 2) d -= period;
  return d;
}

/** Wrap an angle into (−π, π]. */
export function wrapAngle(a: number): number {
  return wrapDelta(a, 0, TAU);
}

export type RGB = readonly [number, number, number];

export function hex(h: string): RGB {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** CSS colour string, optionally with each channel multiplied by k and with an alpha. */
export function rgb(c: RGB, k: number | RGB = 1, alpha = 1): string {
  const kr = typeof k === 'number' ? k : k[0];
  const kg = typeof k === 'number' ? k : k[1];
  const kb = typeof k === 'number' ? k : k[2];
  const r = Math.round(clamp(c[0] * kr, 0, 255));
  const g = Math.round(clamp(c[1] * kg, 0, 255));
  const b = Math.round(clamp(c[2] * kb, 0, 255));
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

export type ColorStops = readonly (readonly [number, RGB])[];

/** Piecewise-linear colour ramp (like numpy.interp on each channel). */
export function ramp(stops: ColorStops, x: number): RGB {
  if (x <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [x1, c1] = stops[i];
    if (x <= x1) {
      const [x0, c0] = stops[i - 1];
      const t = (x - x0) / (x1 - x0);
      return [mix(c0[0], c1[0], t), mix(c0[1], c1[1], t), mix(c0[2], c1[2], t)];
    }
  }
  return stops[stops.length - 1][1];
}
