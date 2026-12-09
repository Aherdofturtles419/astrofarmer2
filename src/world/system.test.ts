import { describe, expect, it } from 'vitest';
import { PAD_S } from '../config';
import { wrapAngle } from '../math/util';
import { ellipseState, orbitFromState, propagate, type StateVec } from '../physics/orbit';
import { buildHomeSystem } from './home';
import { orbitalPeriod } from './body';
import { fromSurface } from './arc';

const { sun, earth, moon } = buildHomeSystem();

/** Height of a body above the launch site's horizon at universe time t (rad; negative = below it). */
function heightInSky(other: { x: number; y: number }, t: number): number {
  const R = earth.radius;
  const phi = PAD_S / R;
  const turn = earth.turnAt(t);
  const [px, py] = fromSurface(R * Math.sin(phi), R * Math.cos(phi), turn);
  const up = Math.atan2(py, px);
  const dir = Math.atan2(other.y - py, other.x - px);
  return Math.PI / 2 - Math.abs(wrapAngle(dir - up));
}

describe('bodies on rails', () => {
  it('go round in their periods from bodies.csv', () => {
    for (const [body, period] of [
      [earth, 30600],
      [moon, 8270],
    ] as const) {
      const T = orbitalPeriod(body.def, body.parent!.def);
      expect(Math.abs(T - period) / period).toBeLessThan(0.002);
      const a = body.stateAt(1000);
      const b = body.stateAt(1000 + T);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-3);
    }
  });

  it('agree with the vessel orbit maths, and go round clockwise', () => {
    const s0 = moon.stateAt(0);
    expect(orbitFromState(s0, earth.mu).h).toBeLessThan(0);
    expect(Math.hypot(s0.x, s0.y)).toBeCloseTo(moon.nearest, 3);
    const out: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    propagate(s0, 3000, earth.mu, out);
    const rails = ellipseState(221_800, 0.055, moon.def.orbit!.argPeriapsis, 0, earth.mu, 3000, { x: 0, y: 0, vx: 0, vy: 0 });
    expect(Math.hypot(out.x - rails.x, out.y - rails.y)).toBeLessThan(1e-3);
    expect(Math.hypot(out.vx - rails.vx, out.vy - rails.vy)).toBeLessThan(1e-6);
  });

  it('have the spheres of influence from scale-and-units.md', () => {
    expect(earth.soi / 1000).toBeCloseTo(339, -1);
    expect(moon.soi / 1000).toBeCloseTo(38, 0);
    expect(sun.soi).toBe(Infinity);
  });

  it('can be placed relative to each other', () => {
    const m = moon.relativeTo(earth, 500);
    const e = earth.relativeTo(moon, 500);
    expect(m.x).toBeCloseTo(-e.x, 6);
    const viaSun = moon.relativeTo(sun, 500);
    const earthAtSun = earth.stateAt(500);
    expect(viaSun.x - earthAtSun.x).toBeCloseTo(m.x, 3);
  });
});

describe('the start of a new game', () => {
  it('opens at sunrise at the launch site', () => {
    const sunAt = (t: number) => sun.relativeTo(earth, t);
    const h0 = heightInSky(sunAt(0), 0);
    expect(h0).toBeGreaterThan(0.03); // the whole disc is up (4.9° wide)
    expect(h0).toBeLessThan(0.12);
    // ...and it is rising, on the eastern (right-hand, +x) side.
    expect(sunAt(0).x).toBeGreaterThan(0);
    expect(heightInSky(sunAt(60), 60)).toBeGreaterThan(h0);
  });

  it('has the Moon high in the western sky, setting about 20 minutes later', () => {
    const at = (t: number) => moon.relativeTo(earth, t);
    expect(heightInSky(at(0), 0)).toBeGreaterThan(1.1);
    expect(at(0).x).toBeLessThan(0); // west
    let set = 0;
    for (let t = 0; t < 7200; t += 10) {
      if (heightInSky(at(t), t) < 0) {
        set = t;
        break;
      }
    }
    expect(set / 60).toBeGreaterThan(15);
    expect(set / 60).toBeLessThan(30);
  });
});

describe('the Moon is tidally locked', () => {
  it('keeps its near side towards Earth, rocking by a few degrees', () => {
    for (let t = 0; t < 3 * 8270; t += 731) {
      const turn = moon.turnAt(t);
      const nearSide = Math.PI / 2 - turn; // world angle of arc position 0
      const toEarth = earth.relativeTo(moon, t);
      const off = Math.abs(wrapAngle(nearSide - Math.atan2(toEarth.y, toEarth.x)));
      expect(off).toBeLessThan(2.2 * 0.055); // libration: about 2e at most
    }
  });

  it('turns once per orbit, the same way as Earth', () => {
    expect(moon.turnRate * 8270).toBeCloseTo(2 * Math.PI, 1);
    expect(earth.turnRate * 3600).toBeCloseTo(2 * Math.PI, 9);
  });
});
