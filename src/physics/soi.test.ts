import { describe, expect, it } from 'vitest';
import { MAX_PATCHES, PHYSICS_DT } from '../config';
import { buildHomeSystem } from '../world/home';
import { orbitFromState } from './orbit';
import { Rocket } from './rocket';
import { nextSoiChange } from './soi';
import { predictPath } from './trajectory';
import { moonTransfer } from './transfer';

const { sun, earth, moon } = buildHomeSystem();
const LEO = earth.radius + 3600;

/** A rocket coasting on a given state round `body` at universe time 0. */
function coasting(body = earth, state = moonTransfer(earth, moon, 0, LEO, 25000)): Rocket {
  const r = new Rocket(body);
  r.placeOnPad(earth);
  r.body = body;
  Object.assign(r, state);
  r.touching = false;
  r.landed = false;
  r.spin = 0;
  return r;
}

/** Step the physics from universe time t0 for `seconds`, as the game does at 1×. Returns the end time. */
function run(r: Rocket, t0: number, seconds: number, each?: (r: Rocket, t: number) => void): number {
  const steps = Math.round(seconds / PHYSICS_DT);
  let t = t0;
  for (let i = 0; i < steps && !r.crashed; i++) {
    t += PHYSICS_DT;
    r.step(PHYSICS_DT, t);
    each?.(r, t);
  }
  return t;
}

describe('spheres of influence (patched conics)', () => {
  it('a rocket thrown at the Moon falls into its sphere of influence', () => {
    const r = coasting();
    let entered = -1;
    run(r, 0, 2400, (rk, t) => {
      if (entered < 0 && rk.body === moon) entered = t;
    });
    expect(entered).toBeGreaterThan(1200);
    const soi = r.events.find((e) => e.type === 'soi');
    expect(soi).toMatchObject({ from: earth, to: moon });
    // A transfer from low orbit takes about half an hour (scale-and-units.md).
    expect(entered / 60).toBeGreaterThan(20);
    expect(entered / 60).toBeLessThan(40);
  });

  it('finds the same crossing as stepping does', () => {
    const r = coasting();
    const change = nextSoiChange(earth, r, 0, 5000);
    expect(change?.kind).toBe('enter');
    expect(change?.to).toBe(moon);
    let entered = -1;
    run(r, 0, 2400, (rk, t) => {
      if (entered < 0 && rk.body === moon) entered = t;
    });
    expect(Math.abs(entered - change!.time)).toBeLessThan(2 * PHYSICS_DT);
  });

  it('warps and skips through a Moon flyby, landing where stepping does', () => {
    const a = coasting();
    const b = coasting();
    run(a, 0, 0.1);
    run(b, 0, 0.1);
    const seconds = 3600;
    expect(a.jump(seconds, 0.1)).toBeCloseTo(seconds, 6);
    run(b, 0.1, seconds);
    // It went past the Moon and back out into Earth's sphere.
    expect(b.events.filter((e) => e.type === 'soi').map((e) => (e.type === 'soi' ? e.to.id : ''))).toEqual(['moon', 'earth']);
    expect(a.body).toBe(earth);
    expect(b.body).toBe(earth);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(5);
  });

  it('predicts the path in patches: Earth, the Moon, back to Earth', () => {
    const r = coasting();
    const patches = predictPath(earth, r, 0, MAX_PATCHES);
    expect(patches.map((p) => p.body.id)).toEqual(['earth', 'moon', 'earth']);
    expect(patches[0].end).toBe('enter');
    expect(patches[1].end).toBe('exit');
    // Each patch starts when the one before ends.
    expect(patches[1].start).toBeCloseTo(patches[0].endTime, 6);
    expect(patches[2].start).toBeCloseTo(patches[1].endTime, 6);
    // The flyby passes over the Moon, not into it.
    expect(patches[1].orbit.periapsis).toBeGreaterThan(moon.radius);
  });

  it('predicts an impact when aimed straight at the Moon', () => {
    const r = coasting(earth, moonTransfer(earth, moon, 0, LEO, 0));
    const patches = predictPath(earth, r, 0, MAX_PATCHES);
    expect(patches.map((p) => p.body.id)).toEqual(['earth', 'moon']);
    expect(patches[1].end).toBe('impact');
    expect(patches[1].impact).not.toBeNull();
  });

  it('leaves Earth for the Sun on an escape path', () => {
    const v = Math.sqrt((2 * earth.mu) / LEO) * 1.2;
    const r = coasting(earth, { x: 0, y: LEO, vx: v, vy: 0 });
    const stepped = coasting(earth, { x: 0, y: LEO, vx: v, vy: 0 });
    run(r, 0, 0.1);
    run(stepped, 0, 0.1);
    expect(r.jump(3000, 0.1)).toBe(3000);
    run(stepped, 0.1, 3000);
    expect(r.body).toBe(sun);
    expect(stepped.body).toBe(sun);
    // Now on its own orbit round the Sun, well outside Earth's sphere of influence.
    expect(orbitFromState(r, sun.mu).bound).toBe(true);
    const e = earth.stateAt(3000.1);
    expect(Math.hypot(r.x - e.x, r.y - e.y)).toBeGreaterThan(earth.soi);
    expect(Math.hypot(r.x - stepped.x, r.y - stepped.y)).toBeLessThan(5);
  });
});

describe('on the Moon', () => {
  it('stands still on the turning ground, and lifts off easily', () => {
    const r = new Rocket(moon);
    r.standAt(moon, 0, 0);
    run(r, 0, 5);
    expect(r.landed).toBe(true);
    expect(r.crashed).toBe(false);
    expect(r.body).toBe(moon);
    // The same rocket is about 12 times its weight here.
    r.throttle = 0.3;
    run(r, 5, 3);
    expect(r.landed).toBe(false);
    expect(r.altitude).toBeGreaterThan(40);
  });

  it('goes on rails just above the tallest ground, as there is no air', () => {
    const R = moon.radius + 400;
    const r = coasting(moon, { x: 0, y: R, vx: Math.sqrt(moon.mu / R), vy: 0 });
    run(r, 0, 1);
    expect(r.onRails).toBe(true);
    const done = r.jump(10 * 60, 1);
    expect(done).toBe(600);
    expect(Math.abs(r.radius - R)).toBeLessThan(1e-3);
  });
});
