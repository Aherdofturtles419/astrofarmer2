import { describe, expect, it } from 'vitest';
import { ATMOSPHERE_HEIGHT, MAX_THRUST_ACCEL, MU, PHYSICS_DT, PLANET_RADIUS, WORLD_SEED } from '../config';
import { clamp, wrapAngle } from '../math/util';
import { Planet } from '../world/planet';
import { orbitFromState } from './orbit';
import { Rocket } from './rocket';

const planet = new Planet(WORLD_SEED);

type Pilot = (r: Rocket, t: number) => void;

function run(rocket: Rocket, seconds: number, pilot?: Pilot): void {
  const steps = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < steps && !rocket.crashed; i++) {
    pilot?.(rocket, i * PHYSICS_DT);
    rocket.step(PHYSICS_DT, planet);
  }
}

/** Steer the nose towards a world angle, like a player tapping the rotate buttons. */
function steer(r: Rocket, target: number): void {
  r.turn = clamp(3 * wrapAngle(target - r.angle) - 1.2 * r.spin, -1, 1);
}

function lift(r: Rocket, metres: number): void {
  const k = (r.radius + metres) / r.radius;
  r.x *= k;
  r.y *= k;
  r.touching = false;
  r.landed = false;
}

describe('rocket on the ground', () => {
  it('sits still on the pad', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    const x0 = r.x;
    const y0 = r.y;
    run(r, 10);
    expect(Math.hypot(r.x - x0, r.y - y0)).toBeLessThan(0.05);
    expect(r.landed).toBe(true);
    expect(r.crashed).toBe(false);
    expect(r.events).toHaveLength(0);
  });

  it('lifts off at full throttle', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    const start = r.altitude;
    r.throttle = 1;
    run(r, 5);
    expect(r.altitude - start).toBeGreaterThan(60);
    expect(r.events.map((e) => e.type)).toContain('liftoff');
  });

  it('explodes when it falls onto the ground', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    lift(r, 200);
    run(r, 30);
    expect(r.crashed).toBe(true);
  });

  it('survives a slow, upright landing', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    lift(r, 25);
    const up = r.localUp;
    r.vx = -4 * Math.cos(up);
    r.vy = -4 * Math.sin(up);
    // Hover throttle keeps the descent speed roughly constant.
    run(r, 15, (rk) => {
      const g = MU / rk.radius ** 2;
      rk.throttle = rk.touching ? 0 : g / MAX_THRUST_ACCEL;
    });
    expect(r.crashed).toBe(false);
    expect(r.landed).toBe(true);
    expect(r.events.map((e) => e.type)).toContain('touchdown');
  });

  it('tips over and explodes when it lands on its side', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    lift(r, 60);
    r.angle += 1.2;
    run(r, 20);
    expect(r.crashed).toBe(true);
  });
});

describe('rocket in flight', () => {
  it('reaches a stable orbit with a simple gravity turn', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    let phase: 'ascent' | 'coast' | 'circularise' | 'done' = 'ascent';
    let elapsed = 0;
    run(r, 240, (rk, t) => {
      if (phase !== 'done') elapsed = t;
      const up = rk.localUp;
      const o = orbitFromState(rk, MU);
      const apAlt = o.apoapsis - PLANET_RADIUS;
      const peAlt = o.periapsis - PLANET_RADIUS;
      const vr = (rk.x * rk.vx + rk.y * rk.vy) / rk.radius;
      const vh = Math.abs(rk.x * rk.vy - rk.y * rk.vx) / rk.radius;
      const g = MU / rk.radius ** 2;
      if (phase === 'ascent') {
        // Gravity turn: straight up at first, then lean over towards horizontal.
        const pitch = Math.min(1, Math.max(0, (rk.altitude - 300) / 1700)) * 1.4;
        steer(rk, up - pitch);
        rk.throttle = 1;
        if (apAlt > 1.3 * ATMOSPHERE_HEIGHT) phase = 'coast';
      } else if (phase === 'coast') {
        steer(rk, up - Math.PI / 2);
        rk.throttle = 0;
        const burnTime = Math.max(0, Math.sqrt(MU / o.apoapsis) - vh) / MAX_THRUST_ACCEL;
        if (apAlt < 1.25 * ATMOSPHERE_HEIGHT) phase = 'ascent'; // drag pulled the high point down: burn a little more
        else if (vr < 0.5 * g * burnTime + 1 && rk.altitude > 0.8 * ATMOSPHERE_HEIGHT) phase = 'circularise';
      } else if (phase === 'circularise') {
        steer(rk, up - Math.PI / 2 + Math.min(0.5, Math.max(0, -vr * 0.03)));
        rk.throttle = 1;
        if (peAlt > ATMOSPHERE_HEIGHT + 100 || apAlt > 3 * ATMOSPHERE_HEIGHT) phase = 'done';
      } else {
        rk.throttle = 0;
        rk.turn = 0;
      }
    });
    const o = orbitFromState(r, MU);
    expect(r.crashed).toBe(false);
    expect(phase).toBe('done');
    expect(o.bound).toBe(true);
    expect(o.periapsis - PLANET_RADIUS).toBeGreaterThan(ATMOSPHERE_HEIGHT);
    expect(o.apoapsis - PLANET_RADIUS).toBeLessThan(2 * ATMOSPHERE_HEIGHT);
    // The milestone's target: about a minute from the pad to orbit.
    expect(elapsed).toBeGreaterThan(45);
    expect(elapsed).toBeLessThan(80);
    expect(r.onRails).toBe(true);
    console.log(
      `orbit: Ap ${(o.apoapsis - PLANET_RADIUS).toFixed(0)} m, Pe ${(o.periapsis - PLANET_RADIUS).toFixed(0)} m, ` +
        `period ${o.period.toFixed(0)} s, reached after ${elapsed.toFixed(0)} s of flight`,
    );
  });

  it('reaches orbit when flown the way the README describes, with key presses only', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    // How far to lean from straight up (0°) towards the horizon (90°), by the altitude on the HUD.
    const lean = (alt: number): number => {
      const deg = alt < 300 ? 0 : alt < 1500 ? ((alt - 300) * 45) / 1200 : alt < 2500 ? 45 + (alt - 1500) * 0.03 : 75;
      return (deg * Math.PI) / 180;
    };
    // A player holds A or D until the nose is nearly where they want it, letting go a little early.
    const keys = (rk: Rocket, target: number): void => {
      const err = wrapAngle(target - rk.angle) - 0.25 * rk.spin;
      rk.turn = err > 0.04 ? 1 : err < -0.04 ? -1 : 0;
    };
    let phase: 'climb' | 'coast' | 'burn' | 'orbit' = 'climb';
    run(r, 300, (rk) => {
      const up = rk.localUp;
      const o = orbitFromState(rk, MU);
      const vertical = (rk.x * rk.vx + rk.y * rk.vy) / rk.radius;
      if (phase === 'climb') {
        rk.throttle = 1; // Z
        keys(rk, up - lean(rk.altitude)); // D, a little at a time
        if (o.apoapsis - PLANET_RADIUS > 4500) phase = 'coast';
      } else if (phase === 'coast') {
        rk.throttle = 0; // X
        keys(rk, up - Math.PI / 2); // nose flat along the horizon, the way it is moving
        if (vertical < 60) phase = 'burn'; // well before the top: the burn takes a while
      } else if (phase === 'burn') {
        rk.throttle = 1; // Z
        keys(rk, up - Math.PI / 2);
        if (o.periapsis - PLANET_RADIUS > 3200) phase = 'orbit';
      } else {
        rk.throttle = 0; // X
        rk.turn = 0;
      }
    });
    const o = orbitFromState(r, MU);
    expect(r.crashed).toBe(false);
    expect(phase).toBe('orbit');
    expect(o.periapsis - PLANET_RADIUS).toBeGreaterThan(ATMOSPHERE_HEIGHT);
    console.log(
      `README flight: Ap ${(o.apoapsis - PLANET_RADIUS).toFixed(0)} m, Pe ${(o.periapsis - PLANET_RADIUS).toFixed(0)} m`,
    );
  });

  it('keeps a circular orbit on rails', () => {
    const r = new Rocket();
    r.placeOnPad(planet);
    const radius = PLANET_RADIUS + ATMOSPHERE_HEIGHT + 600;
    r.x = radius;
    r.y = 0;
    r.vx = 0;
    r.vy = Math.sqrt(MU / radius);
    r.touching = false;
    r.landed = false;
    let maxError = 0;
    run(r, 400, (rk) => {
      maxError = Math.max(maxError, Math.abs(rk.radius - radius));
    });
    expect(r.onRails).toBe(true);
    expect(maxError).toBeLessThan(1e-6);
  });
});

describe('jumping ahead on rails (warp and skip)', () => {
  function inOrbit(periapsisAlt: number, apoapsisAlt: number): Rocket {
    const r = new Rocket();
    r.placeOnPad(planet);
    const ra = PLANET_RADIUS + apoapsisAlt;
    const rp = PLANET_RADIUS + periapsisAlt;
    const a = (ra + rp) / 2;
    r.x = ra;
    r.y = 0;
    r.vx = 0;
    r.vy = Math.sqrt(MU * (2 / ra - 1 / a)); // at the high point, moving anticlockwise
    r.touching = false;
    r.landed = false;
    run(r, 0.1); // one coasting step puts it on rails
    return r;
  }

  it('lands exactly where Kepler says, however far it jumps', () => {
    const a = inOrbit(ATMOSPHERE_HEIGHT + 500, ATMOSPHERE_HEIGHT + 2000);
    const b = inOrbit(ATMOSPHERE_HEIGHT + 500, ATMOSPHERE_HEIGHT + 2000);
    expect(a.canJump).toBe(true);
    expect(a.jump(1234.5)).toBe(1234.5);
    run(b, 1234.5);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-3);
  });

  it('stops at the edge of the air when the path dips into it', () => {
    const r = inOrbit(ATMOSPHERE_HEIGHT - 800, ATMOSPHERE_HEIGHT + 2000);
    const done = r.jump(86400);
    expect(done).toBeGreaterThan(10);
    expect(done).toBeLessThan(orbitFromState(r, MU).period);
    expect(r.altitude).toBeGreaterThan(ATMOSPHERE_HEIGHT);
    expect(r.altitude).toBeLessThan(ATMOSPHERE_HEIGHT + 10);
    // The physics takes over from there and the rocket enters the air.
    run(r, 5);
    expect(r.onRails).toBe(false);
  });

  it('cannot jump with the engine on', () => {
    const r = inOrbit(ATMOSPHERE_HEIGHT + 500, ATMOSPHERE_HEIGHT + 2000);
    r.throttle = 0.5;
    expect(r.canJump).toBe(false);
    expect(r.jump(100)).toBe(0);
  });
});
