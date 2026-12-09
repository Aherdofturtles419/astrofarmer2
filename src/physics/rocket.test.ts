import { describe, expect, it } from 'vitest';
import { ATMOSPHERE_HEIGHT, MU, PHYSICS_DT, PLANET_RADIUS, WORLD_SEED } from '../config';
import { clamp, wrapAngle } from '../math/util';
import { groundVelocity, toSurface } from '../world/arc';
import { buildHomeSystem } from '../world/home';
import { Planet } from '../world/planet';
import { orbitFromState } from './orbit';
import { Rocket } from './rocket';

const { earth } = buildHomeSystem(new Planet(WORLD_SEED));

type Pilot = (r: Rocket, t: number) => void;

/** Universe time each test rocket has reached (they all start at 0, on the pad as it is then). */
const clocks = new WeakMap<Rocket, number>();
const timeOf = (r: Rocket): number => clocks.get(r) ?? 0;

function run(rocket: Rocket, seconds: number, pilot?: Pilot): void {
  const steps = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < steps && !rocket.crashed; i++) {
    pilot?.(rocket, i * PHYSICS_DT);
    const t = timeOf(rocket) + PHYSICS_DT;
    clocks.set(rocket, t);
    rocket.step(PHYSICS_DT, t);
  }
}

/** Where the rocket is in the surface frame (on the turning ground). */
function onGround(r: Rocket): [number, number] {
  return toSurface(r.x, r.y, earth.turnAt(timeOf(r)));
}

/** Steer the nose towards a world angle, like a player tapping the rotate buttons. */
function steer(r: Rocket, target: number): void {
  r.turn = clamp(3 * wrapAngle(target - r.angle) - 1.2 * r.spin, -1, 1);
}

/** Acceleration at full throttle right now (m/s²): thrust ÷ the vessel's mass, which falls as fuel burns. */
const fullAccel = (r: Rocket): number => r.parts.maxThrust / r.parts.mass;

function lift(r: Rocket, metres: number): void {
  const k = (r.radius + metres) / r.radius;
  r.x *= k;
  r.y *= k;
  r.touching = false;
  r.landed = false;
}

describe('rocket on the ground', () => {
  it('sits still on the pad', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    const [x0, y0] = onGround(r);
    run(r, 10);
    const [x1, y1] = onGround(r);
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThan(0.05);
    expect(r.landed).toBe(true);
    expect(r.crashed).toBe(false);
    expect(r.events).toHaveLength(0);
  });

  it('lifts off at full throttle', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    const start = r.altitude;
    r.throttle = 1;
    run(r, 5);
    // Thrust is about 1.4 times the weight, so it climbs at about 3 m/s² (a little more as fuel burns).
    expect(r.altitude - start).toBeGreaterThan(30);
    expect(r.events.map((e) => e.type)).toContain('liftoff');
  });

  it('explodes when it falls onto the ground', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    lift(r, 200);
    run(r, 30);
    expect(r.crashed).toBe(true);
  });

  it('survives a slow, upright landing', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    lift(r, 25);
    const up = r.localUp;
    // Coming straight down at 4 m/s onto the turning ground (so also moving along with it).
    const [gx, gy] = groundVelocity(r.x, r.y, earth.turnRate);
    r.vx = gx - 4 * Math.cos(up);
    r.vy = gy - 4 * Math.sin(up);
    // Hover throttle keeps the descent speed roughly constant.
    run(r, 15, (rk) => {
      const g = MU / rk.radius ** 2;
      rk.throttle = rk.touching ? 0 : g / fullAccel(rk);
    });
    expect(r.crashed).toBe(false);
    expect(r.landed).toBe(true);
    expect(r.events.map((e) => e.type)).toContain('touchdown');
  });

  it('breaks up when it falls over onto its side, part by part, down to the capsule', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    lift(r, 60);
    r.angle += 1.2;
    run(r, 20);
    // Each part that breaks takes up its crash speed's worth of the blow (step 12).
    const broke = r.events.flatMap((e) => (e.type === 'broke' ? e.parts : []));
    expect(broke.length).toBeGreaterThan(2);
    expect(r.parts.parts.map((p) => p.def.id)).toEqual(['capsule']);
  });

  it('explodes when it hits the ground far too fast', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    lift(r, 600);
    r.angle += 1.2;
    run(r, 40);
    expect(r.crashed).toBe(true);
  });
});

describe('rocket in flight', () => {
  it('reaches a stable orbit with a simple gravity turn', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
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
        const burnTime = Math.max(0, Math.sqrt(MU / o.apoapsis) - vh) / fullAccel(rk);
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
        `period ${o.period.toFixed(0)} s, reached after ${elapsed.toFixed(0)} s of flight, ` +
        `fuel left ${((100 * r.parts.fuel) / r.parts.fuelCapacity).toFixed(0)}%, Δv left ${r.parts.deltaV(0).toFixed(0)} m/s`,
    );
  });

  it('reaches orbit when flown the way the README describes, with key presses only', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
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
        if (vertical < 25) phase = 'burn'; // a little before the top: the burn takes a while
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
    const r = new Rocket(earth);
    r.placeOnPad(earth);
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
    const r = new Rocket(earth);
    r.placeOnPad(earth);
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
    expect(a.jump(1234.5, timeOf(a))).toBe(1234.5);
    run(b, 1234.5);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-3);
  });

  it('stops at the edge of the air when the path dips into it', () => {
    const r = inOrbit(ATMOSPHERE_HEIGHT - 800, ATMOSPHERE_HEIGHT + 2000);
    const done = r.jump(86400, timeOf(r));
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
    expect(r.jump(100, timeOf(r))).toBe(0);
  });
});

describe('Earth spins (once an hour)', () => {
  it('turns the landed rocket with the ground, whether stepped or jumped', () => {
    const r = new Rocket(earth);
    r.placeOnPad(earth);
    const [x0, y0] = onGround(r);
    const a0 = r.angle;
    run(r, 60);
    expect(r.jump(1800, timeOf(r))).toBe(1800);
    clocks.set(r, timeOf(r) + 1800);
    const [x1, y1] = onGround(r);
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThan(0.05);
    // In space it has gone more than half way round: the ground turns 1/60 of a turn per minute.
    expect(wrapAngle(r.angle - a0)).toBeCloseTo(wrapAngle(-earth.turnAt(1860)), 6);
    expect(r.landed).toBe(true);
    // ...and it still lifts off from there.
    r.throttle = 1;
    run(r, 3);
    expect(r.landed).toBe(false);
  });

  it('needs less to reach orbit launching east (with the spin) than west', () => {
    const deltaV = (dir: 1 | -1): number => {
      const r = new Rocket(earth);
      r.placeOnPad(earth);
      let dv = 0;
      let phase: 'ascent' | 'coast' | 'circularise' | 'done' = 'ascent';
      run(r, 400, (rk) => {
        const up = rk.localUp;
        const o = orbitFromState(rk, MU);
        const vr = (rk.x * rk.vx + rk.y * rk.vy) / rk.radius;
        const vh = Math.abs(rk.x * rk.vy - rk.y * rk.vx) / rk.radius;
        const g = MU / rk.radius ** 2;
        if (phase === 'ascent') {
          steer(rk, up - dir * Math.min(1, Math.max(0, (rk.altitude - 300) / 1700)) * 1.4);
          rk.throttle = 1;
          if (o.apoapsis - PLANET_RADIUS > 1.3 * ATMOSPHERE_HEIGHT) phase = 'coast';
        } else if (phase === 'coast') {
          steer(rk, up - (dir * Math.PI) / 2);
          rk.throttle = 0;
          const burnTime = Math.max(0, Math.sqrt(MU / o.apoapsis) - vh) / fullAccel(rk);
          if (o.apoapsis - PLANET_RADIUS < 1.25 * ATMOSPHERE_HEIGHT) phase = 'ascent';
          else if (vr < 0.5 * g * burnTime + 1 && rk.altitude > 0.8 * ATMOSPHERE_HEIGHT) phase = 'circularise';
        } else if (phase === 'circularise') {
          steer(rk, up - dir * (Math.PI / 2 - Math.min(0.5, Math.max(0, -vr * 0.03))));
          rk.throttle = 1;
          if (o.periapsis - PLANET_RADIUS > ATMOSPHERE_HEIGHT + 100) phase = 'done';
        } else {
          rk.throttle = 0;
        }
        dv += (rk.thrust / rk.parts.mass) * PHYSICS_DT;
      });
      expect(phase).toBe('done');
      return dv;
    };
    const east = deltaV(1);
    const west = deltaV(-1);
    console.log(`delta-v to orbit: east ${east.toFixed(0)} m/s, west ${west.toFixed(0)} m/s`);
    // The ground moves at about 52 m/s, so the difference should be about twice that.
    expect(west - east).toBeGreaterThan(70);
  });
});
