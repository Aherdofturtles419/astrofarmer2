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
  // These tests follow the path, not the fuel: the prototype design can't reach the Moon on its own tanks.
  r.infiniteFuel = true;
  // The tests point the nose by hand (setting the angle), so SAS mustn't steer it back.
  r.setSas('off');
  return r;
}

/** Throttle that holds the vessel's weight on `body`'s surface right now. */
const hover = (r: Rocket): number => r.body.mu / r.radius ** 2 / (r.parts.maxThrust / r.parts.mass);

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
    const start = r.altitude;
    run(r, 0, 5);
    expect(r.landed).toBe(true);
    expect(r.crashed).toBe(false);
    expect(r.body).toBe(moon);
    // The same rocket is about 8 times its weight here.
    r.throttle = 0.5;
    run(r, 5, 3);
    expect(r.landed).toBe(false);
    expect(r.altitude - start).toBeGreaterThan(10);
  });

  it('goes on rails just above the tallest ground, as there is no air', () => {
    const R = moon.radius + moon.railsHeight + 100;
    const r = coasting(moon, { x: 0, y: R, vx: Math.sqrt(moon.mu / R), vy: 0 });
    run(r, 0, 1);
    expect(r.onRails).toBe(true);
    const done = r.jump(10 * 60, 1);
    expect(done).toBe(600);
    expect(Math.abs(r.radius - R)).toBeLessThan(1e-3);
  });
});

// How far before the Hohmann departure point to burn (rad): the ship gets there before the Moon.
const LEAD = 0.1;

describe('the first Moon trip (prototype design, unlimited fuel)', () => {
  it('burns from low orbit until the map shows an encounter, coasts there and gets captured', () => {
    // Circling Earth in low orbit, clockwise, a little before the departure point.
    const depart = Math.atan2(moonTransfer(earth, moon, 0, LEO).y, moonTransfer(earth, moon, 0, LEO).x);
    const v = Math.sqrt(earth.mu / LEO);
    const start = depart + 0.4;
    const r = coasting(earth, {
      x: LEO * Math.cos(start),
      y: LEO * Math.sin(start),
      vx: v * Math.sin(start),
      vy: -v * Math.cos(start),
    });
    let t = run(r, 0, 0.1);

    // Coast (on-rails warp) until the departure point comes round.
    // Burning a little early gets there before the Moon, passing in front of it rather than hitting it.
    while (Math.abs(Math.atan2(r.y, r.x) - (depart + LEAD)) > 0.02) t += r.jump(1, t);

    // Point prograde and burn until the predicted path meets the Moon, as a player watching the map would.
    let burn = 0;
    let patches = predictPath(earth, r, t, MAX_PATCHES);
    while (patches[0].end !== 'enter') {
      r.angle = Math.atan2(r.vy, r.vx);
      r.throttle = 1;
      t = run(r, t, 0.25);
      burn += 0.25;
      r.throttle = 0;
      patches = predictPath(r.body, r, t, MAX_PATCHES);
      expect(burn).toBeLessThan(600);
    }
    expect(patches[0].next).toBe(moon);
    expect(patches[1].body).toBe(moon);
    expect(patches[1].end).not.toBe('impact');

    // Coast to the Moon's sphere of influence.
    const leave = t;
    run(r, t, 0.1);
    t += 0.1;
    while (r.body !== moon && t - leave < 4 * 3600) t += r.jump(30, t);
    expect(r.body).toBe(moon);
    expect((t - leave) / 60).toBeLessThan(60);

    // Coast to the Moon periapsis, then burn retrograde until captured.
    const pe = predictPath(moon, r, t, 1)[0].periapsis!;
    t += r.jump(Math.max(0, pe.time - 20), t);
    let captured = false;
    for (let i = 0; i < 4000 && !captured; i++) {
      r.angle = Math.atan2(-r.vy, -r.vx);
      r.throttle = 1;
      t = run(r, t, 0.05);
      const o = orbitFromState(r, moon.mu);
      captured = o.bound && o.apoapsis < moon.soi * 0.7;
    }
    r.throttle = 0;
    expect(captured).toBe(true);
    expect(r.crashed).toBe(false);
    const o = orbitFromState(r, moon.mu);
    expect(o.periapsis).toBeGreaterThan(moon.radius + moon.railsHeight);

    // It stays in orbit round the Moon: a day later it is still there.
    run(r, t, 1);
    t += 1;
    t += r.jump(86400, t);
    expect(r.body).toBe(moon);
    expect(r.crashed).toBe(false);
  });
});

describe('landing in a mare', () => {
  it('hops up and comes down gently onto a flat mare, and stays landed', () => {
    const s = (moon.terrain as import('../world/moonTerrain').MoonTerrain).flatMareSpot(0);
    const r = new Rocket(moon);
    r.standAt(moon, s, 0);
    const ground = r.altitude;
    // A short hop, nose kept straight up (as a player holding it level would), then a slow descent.
    r.throttle = 2.4 * hover(r);
    let t = run(r, 0, 2, (rk) => (rk.angle = rk.localUp));
    expect(r.landed).toBe(false);
    let top = 0;
    for (let i = 0; i < 4000 && !(r.landed && i > 40) && !r.crashed; i++) {
      const down = -(r.x * r.vx + r.y * r.vy) / r.radius;
      r.throttle = (down > 1.5 ? 1.3 : 0.72) * hover(r);
      t = run(r, t, 0.05, (rk) => (rk.angle = rk.localUp));
      top = Math.max(top, r.altitude - ground);
    }
    r.throttle = 0;
    run(r, t, 3);
    expect(top).toBeGreaterThan(5);
    expect(r.crashed).toBe(false);
    expect(r.landed).toBe(true);
    // Back down where it started (the spot is level to within a metre).
    expect(Math.abs(r.altitude - ground)).toBeLessThan(1.5);
  });
});
