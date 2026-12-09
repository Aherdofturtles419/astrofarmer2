// How bright, and what colour, the light is at a point: sunlight, light from the sky, and the
// dim night light with moonlight on top (design/systems/star-systems.md, "Sunlight", and
// climate-and-weather.md, "Sky and sunset colours").
//
// Browser-free: plain numbers in, plain numbers out. The drawing code turns them into canvas
// colours; tests can check them in Node.
//
// Light is an RGB triple where [1, 1, 1] means "as the concept art paints it" (noon on Earth),
// so drawing multiplies each painted colour by it. Values can go a little over 1.
//
// Python comparison: an RGB here is a 3-tuple of floats; `readonly` just means the code
// promises not to change it in place.

import { LIGHT } from '../config';
import { clamp, smoothstep, type RGB } from '../math/util';
import type { SkyProbe, Sunlight } from './sunlight';

/**
 * The colours an atmosphere gives the light, by height (0 = ground, 1 = top of the air) and by
 * the Sun's angle above the horizon (rad). Step 7 uses a hand-tuned ramp; step 8 a table
 * worked out from light scattering. Both answer the same two questions.
 */
export interface AirColours {
  /** Colour of sunlight after passing through the air, with 1 = noon at the ground. */
  sunlight(height: number, sunAngle: number): RGB;
  /** Light from the whole sky on a surface facing up (blue skylight, twilight glow), noon ≈ LIGHT.skyShare. */
  skylight(height: number, sunAngle: number): RGB;
}

/** The light at one point, split into its parts. */
export interface LightHere {
  sun: Sunlight;
  /** Sunlight reaching the point (colour × how much of the Sun can be seen), before facing. */
  direct: RGB;
  /** Light from the sky in every direction (none in space). */
  sky: RGB;
  /**
   * The night light with moonlight on top. It is a floor, not added to daylight: whatever
   * the Sun and sky give, nothing is darker than this.
   */
  night: RGB;
}

/** The step-7 colours: white sunlight that turns orange near the horizon, and a blue-white skylight. */
export const SIMPLE_AIR: AirColours = {
  sunlight(_h, e) {
    const warm = smoothstep(0.35, -0.02, e);
    return [1, 1 - 0.35 * warm, 1 - 0.65 * warm];
  },
  skylight(_h, e) {
    const k = smoothstep(-0.25, 0.25, e) * LIGHT.skyShare;
    return [k * 0.95, k, k * 1.08];
  },
};

/** No air: the Sun is white and there is no skylight. */
const VACUUM_SUN: RGB = [1, 1, 1];

/**
 * How much of the direct sunlight a flat, upward-facing patch of ground gets at Sun angle e.
 * Rises faster than a real sine, so mornings are not gloomy ("looks real, tuned for fun").
 */
export function groundFacing(e: number): number {
  return smoothstep(-0.04, LIGHT.fullDayAngle, e);
}

/**
 * Light from the night sky: a dim blue base everywhere, plus light from every moon or planet
 * above the horizon, by how much of its disc is lit and how big it looks.
 */
export function nightLight(probe: SkyProbe, x: number, y: number): RGB {
  let k = 0;
  for (const o of probe.others) {
    const { elevation, angularRadius } = probe.heightOf(o, x, y);
    const up = smoothstep(-0.05, 0.2, elevation);
    if (up <= 0) continue;
    const look = litFraction(probe, o.x, o.y, x, y);
    // Compared with the full Moon seen from Earth; Earth from the Moon is far bigger, so capped.
    const size = Math.min(LIGHT.moonlightMax, (angularRadius / LIGHT.moonAngularRadius) ** 2);
    k += up * look * size;
  }
  const n = LIGHT.night;
  const m = LIGHT.moonlight;
  return [n[0] + k * m[0], n[1] + k * m[1], n[2] + k * m[2]];
}

/** Fraction of a body's disc that looks lit from (x, y), times how much sunlight reaches it. */
function litFraction(probe: SkyProbe, bx: number, by: number, x: number, y: number): number {
  // Seen from the other body's centre, the probe's own body is just one more disc that can
  // hide the Sun (a lunar eclipse, seen from Earth).
  const sun = probe.sun(bx, by);
  let vx = x - bx;
  let vy = y - by;
  const d = Math.hypot(vx, vy) || 1;
  vx /= d;
  vy /= d;
  const cos = clamp(sun.dirX * vx + sun.dirY * vy, -1, 1);
  return ((1 + cos) / 2) * sun.visible;
}

/**
 * The light at point (x, y) in the probe body's space frame. `airHeight` is the point's height
 * as a fraction of the air (ignored on airless bodies); `inAir` (0..1) is how much the sky
 * lights it (1 near the ground, 0 in space).
 */
export function lightAt(probe: SkyProbe, x: number, y: number, air: AirColours | null, airHeight: number, inAir: number): LightHere {
  const sun = probe.sun(x, y);
  const e = sun.elevation;
  const colour = air ? air.sunlight(airHeight, e) : VACUUM_SUN;
  const direct: RGB = [colour[0] * sun.visible, colour[1] * sun.visible, colour[2] * sun.visible];
  // The night light fades in as the Sun goes down (or is eclipsed), so it doesn't wash the
  // warm colours out of a sunset.
  const dark = 1 - smoothstep(-0.12, 0.1, e) * (1 - sun.eclipse);
  const n = nightLight(probe, x, y);
  const night: RGB = [n[0] * dark, n[1] * dark, n[2] * dark];
  let sky: RGB = [0, 0, 0];
  if (air && inAir > 0) {
    // The sky is lit by the Sun too, so an eclipse darkens it.
    const s = air.skylight(airHeight, e);
    const k = inAir * (1 - sun.eclipse);
    sky = [s[0] * k, s[1] * k, s[2] * k];
  }
  return { sun, direct, sky, night };
}

/**
 * The light on a surface that gets `facing` (0..1+) of the direct sunlight: skylight plus that
 * share of the Sun, but never darker than the night light.
 */
export function surfaceLight(l: LightHere, facing: number): RGB {
  const f = facing * LIGHT.directShare;
  return [
    Math.max(l.night[0], l.sky[0] + l.direct[0] * f),
    Math.max(l.night[1], l.sky[1] + l.direct[1] * f),
    Math.max(l.night[2], l.sky[2] + l.direct[2] * f),
  ];
}

/** The light on flat ground facing up: the direct part weakened by the low Sun. */
export function groundLight(l: LightHere): RGB {
  return surfaceLight(l, groundFacing(l.sun.elevation));
}
