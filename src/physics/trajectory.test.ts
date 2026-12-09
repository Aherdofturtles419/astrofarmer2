import { describe, expect, it } from 'vitest';
import { MU, PLANET_RADIUS } from '../config';
import { groundVelocity } from '../world/arc';
import { pathInSurfaceFrame, predictTrajectory, type PathBody } from './trajectory';

const R = PLANET_RADIUS;
/** A smooth Earth-sized ball, turning `turnRate` rad/s. */
const flat = (turnRate = 0): PathBody => ({ mu: MU, radius: R, groundHeight: () => 0, turnNow: 0, turnRate, limit: 5 * R });

describe('predicted path', () => {
  it('goes all the way round a circular orbit without hitting the ground', () => {
    const r = R + 600;
    const t = predictTrajectory({ x: 0, y: r, vx: Math.sqrt(MU / r), vy: 0 }, flat());
    expect(t.impact).toBeNull();
    const pts = t.points;
    // Every point is at the orbit's height, and the path ends where it started.
    for (let i = 0; i < pts.length; i += 2) expect(Math.hypot(pts[i], pts[i + 1])).toBeCloseTo(r, 3);
    expect(Math.hypot(pts[pts.length - 2] - pts[0], pts[pts.length - 1] - pts[1])).toBeLessThan(1e-6);
  });

  it('goes straight up and comes back down for a vertical launch', () => {
    const r = R + 100;
    const t = predictTrajectory({ x: 0, y: r, vx: 0, vy: 40 }, flat());
    // Energy says it rises v²/2g-ish (slightly more, because gravity weakens with height).
    const expected = 1 / (2 / r - (40 * 40) / MU) / 0.5 - R;
    expect(t.apoapsis).not.toBeNull();
    expect(t.apoapsis!.altitude).toBeCloseTo(expected, 1);
    expect(t.impact).not.toBeNull();
    expect(Math.abs(t.impact!.x)).toBeLessThan(1e-3);
    expect(t.impact!.y).toBeCloseTo(R, 3);
    // Nothing goes below the ground.
    for (let i = 0; i < t.points.length; i += 2) {
      expect(Math.hypot(t.points[i], t.points[i + 1])).toBeGreaterThan(R - 1e-3);
    }
  });

  it('marks the high point and the impact of a sideways hop', () => {
    const r = R + 200;
    const t = predictTrajectory({ x: 0, y: r, vx: 60, vy: 30 }, flat());
    expect(t.orbit.bound).toBe(true);
    expect(t.apoapsis).not.toBeNull();
    expect(t.periapsis).toBeNull(); // the low point is underground, after the impact
    expect(t.impact).not.toBeNull();
    expect(t.impact!.x).toBeGreaterThan(0); // lands ahead, in the direction of travel
  });

  it('heads off to a distance on an escape path', () => {
    const r = R + 600;
    const t = predictTrajectory({ x: 0, y: r, vx: 1.2 * Math.sqrt((2 * MU) / r), vy: 0 }, flat());
    expect(t.orbit.bound).toBe(false);
    expect(t.impact).toBeNull();
    expect(t.periapsis?.altitude).toBeCloseTo(600, 3);
    const n = t.points.length;
    expect(Math.hypot(t.points[n - 2], t.points[n - 1])).toBeGreaterThan(4 * R);
  });

  it('lands back near the launch spot after a straight-up hop from the turning ground', () => {
    const rate = (2 * Math.PI) / 3600; // Earth's spin
    const r = R + 100;
    const [gx, gy] = groundVelocity(0, r, rate);
    const t = predictTrajectory({ x: 0, y: r, vx: gx, vy: gy + 60 }, flat(rate));
    expect(t.impact).not.toBeNull();
    // In space the rocket lands well to the east (it kept the ground's sideways speed)...
    expect(t.impact!.x).toBeGreaterThan(200);
    // ...but the ground moved too, so on the ground it is back within a few metres (the
    // Coriolis effect: it lands about 10 m west).
    const onGround = pathInSurfaceFrame(t, 0, rate, true).impact!;
    expect(Math.abs(Math.atan2(onGround.x, onGround.y) * R)).toBeLessThan(20);
  });
});
