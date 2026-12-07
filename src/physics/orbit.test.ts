import { describe, expect, it } from 'vitest';
import { MU } from '../config';
import { orbitFromState, propagate, type StateVec } from './orbit';

/** Reference answer: classic 4th-order Runge–Kutta with tiny steps. */
function rk4(s: StateVec, seconds: number, steps: number): StateVec {
  const dt = seconds / steps;
  let { x, y, vx, vy } = s;
  const acc = (px: number, py: number): [number, number] => {
    const r3 = Math.hypot(px, py) ** 3;
    return [(-MU * px) / r3, (-MU * py) / r3];
  };
  for (let i = 0; i < steps; i++) {
    const [a1x, a1y] = acc(x, y);
    const [a2x, a2y] = acc(x + (vx * dt) / 2, y + (vy * dt) / 2);
    const v2x = vx + (a1x * dt) / 2;
    const v2y = vy + (a1y * dt) / 2;
    const [a3x, a3y] = acc(x + (v2x * dt) / 2, y + (v2y * dt) / 2);
    const v3x = vx + (a2x * dt) / 2;
    const v3y = vy + (a2y * dt) / 2;
    const [a4x, a4y] = acc(x + v3x * dt, y + v3y * dt);
    const v4x = vx + a3x * dt;
    const v4y = vy + a3y * dt;
    x += (dt / 6) * (vx + 2 * v2x + 2 * v3x + v4x);
    y += (dt / 6) * (vy + 2 * v2y + 2 * v3y + v4y);
    vx += (dt / 6) * (a1x + 2 * a2x + 2 * a3x + a4x);
    vy += (dt / 6) * (a1y + 2 * a2y + 2 * a3y + a4y);
  }
  return { x, y, vx, vy };
}

describe('orbitFromState', () => {
  it('finds the high and low points of an ellipse', () => {
    const r = 2600;
    const v = Math.sqrt(MU / r) * 1.1;
    const o = orbitFromState({ x: r, y: 0, vx: 0, vy: v }, MU);
    const a = 1 / (2 / r - (v * v) / MU);
    expect(o.bound).toBe(true);
    expect(o.periapsis).toBeCloseTo(r, 6);
    expect(o.apoapsis).toBeCloseTo(2 * a - r, 6);
    expect(o.nu).toBeCloseTo(0, 9);
    expect(o.h).toBeGreaterThan(0);
  });

  it('recognises an escape trajectory', () => {
    const r = 2600;
    const o = orbitFromState({ x: 0, y: r, vx: -1.2 * Math.sqrt((2 * MU) / r), vy: 0 }, MU);
    expect(o.bound).toBe(false);
    expect(o.e).toBeGreaterThan(1);
    expect(o.apoapsis).toBe(Infinity);
  });
});

describe('propagate (on rails)', () => {
  const out: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };

  it('matches step-by-step integration on an ellipse', () => {
    const s0 = { x: 0, y: 2700, vx: -125, vy: 8 };
    for (const t of [1, 37.5, 120, 333]) {
      expect(propagate(s0, t, MU, out)).not.toBeNull();
      const ref = rk4(s0, t, 20000);
      expect(Math.hypot(out.x - ref.x, out.y - ref.y)).toBeLessThan(1e-3);
      expect(Math.hypot(out.vx - ref.vx, out.vy - ref.vy)).toBeLessThan(1e-5);
    }
  });

  it('matches step-by-step integration on an escape trajectory', () => {
    const s0 = { x: 2600, y: 0, vx: 30, vy: 240 };
    let guess: number | undefined;
    for (const t of [2, 40, 150]) {
      const chi = propagate(s0, t, MU, out, guess);
      expect(chi).not.toBeNull();
      guess = chi ?? undefined;
      const ref = rk4(s0, t, 20000);
      expect(Math.hypot(out.x - ref.x, out.y - ref.y)).toBeLessThan(1e-3);
    }
  });

  it('comes back to the start after exactly one orbit', () => {
    const s0 = { x: 2650, y: 0, vx: 0, vy: 120 };
    const o = orbitFromState(s0, MU);
    propagate(s0, o.period, MU, out);
    expect(Math.hypot(out.x - s0.x, out.y - s0.y)).toBeLessThan(1e-6);
  });
});
