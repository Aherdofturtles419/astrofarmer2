import { describe, expect, it } from 'vitest';
import { MAX_TURN_RATE, PHYSICS_DT } from '../config';
import { wrapAngle } from '../math/util';
import { Assembly } from '../vessel/assembly';
import { PROBE, PROTOTYPE, type RocketDesign } from '../vessel/design';
import { buildHomeSystem } from '../world/home';
import { SkyProbe } from '../world/sunlight';
import { Rocket, sasRate, solarRate } from './rocket';

const { earth, system } = buildHomeSystem();
const ORBIT = earth.radius + 3600;

/**
 * A vessel coasting in a circular orbit, clockwise, at the point in the direction `phi` (rad,
 * space frame) from Earth's centre, nose along the motion.
 */
function inOrbit(design: RocketDesign, phi: number): Rocket {
  const r = new Rocket(earth, design);
  r.placeOnPad(earth);
  const v = Math.sqrt(earth.mu / ORBIT);
  r.x = ORBIT * Math.cos(phi);
  r.y = ORBIT * Math.sin(phi);
  r.vx = v * Math.sin(phi);
  r.vy = -v * Math.cos(phi);
  r.angle = Math.atan2(r.vy, r.vx);
  r.spin = 0;
  r.touching = false;
  r.landed = false;
  return r;
}

function run(r: Rocket, t: number, seconds: number, each?: () => void): number {
  const n = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < n; i++) {
    each?.();
    t += PHYSICS_DT;
    r.step(PHYSICS_DT, t);
  }
  return t;
}

/** Direction (rad) from Earth's centre towards the Sun at time t. */
function sunward(t: number): number {
  const s = new SkyProbe(system, earth, t).sun(0, 0);
  return Math.atan2(s.dirY, s.dirX);
}

describe('turning from parts', () => {
  it('turns faster in space the stronger the reaction wheels, and only as fast as they allow', () => {
    const r = inOrbit(PROTOTYPE, 1);
    r.setSas('off');
    r.turn = 1;
    run(r, 0, 1);
    // The capsule's built-in wheel alone: 100 kN·m on about 2,300 t·m².
    const I = r.parts.inertia * r.parts.mass;
    expect(r.spin).toBeCloseTo(r.parts.wheelTorque / I, 2);
    expect(r.spin).toBeLessThan(MAX_TURN_RATE);
    // With the rotate button let go and SAS off, it keeps spinning.
    r.turn = 0;
    const spin = r.spin;
    run(r, 1, 2);
    expect(r.spin).toBeCloseTo(spin, 6);
  });

  it('holds its direction with SAS, braking to a stop', () => {
    const r = inOrbit(PROTOTYPE, 1);
    r.spin = 0.05;
    r.setSas('hold');
    const before = r.parts.charge;
    run(r, 0, 20);
    expect(Math.abs(r.spin)).toBeLessThan(1e-3);
    // Braking took electricity from the capsule's battery.
    expect(r.parts.charge).toBeLessThan(before);
  });

  it('turns to prograde and retrograde with SAS', () => {
    for (const mode of ['prograde', 'retrograde'] as const) {
      const r = inOrbit(PROTOTYPE, 1);
      r.angle += 1; // pointing well off
      r.setSas(mode);
      run(r, 0, 30);
      const dir = Math.atan2(r.vy, r.vx) + (mode === 'retrograde' ? Math.PI : 0);
      expect(Math.abs(wrapAngle(r.angle - dir))).toBeLessThan(0.02);
      // Following the motion round the orbit means turning with it, once per orbit (clockwise).
      expect(r.spin).toBeCloseTo(-Math.hypot(r.vx, r.vy) / ORBIT, 3);
    }
  });

  it("can't be turned without power on a probe, or SAS without power on a capsule", () => {
    // On the night side, so the panels can't charge it.
    const p = inOrbit(PROBE, sunward(0) + Math.PI);
    p.parts.useCharge(1e9);
    p.turn = 1;
    run(p, 0, 1);
    expect(p.commandable).toBe(false);
    expect(p.spin).toBe(0);
    const c = inOrbit(PROTOTYPE, 1);
    c.parts.useCharge(1e9);
    c.spin = 0.05;
    run(c, 0, 5);
    // The capsule has crew, but no power: SAS and the reaction wheel are dead, so it keeps turning.
    expect(c.commandable).toBe(true);
    expect(c.sasWorks).toBe(false);
    expect(c.spin).toBeCloseTo(0.05, 6);
  });

  it('steers with fins in air, more strongly at speed', () => {
    const a = Assembly.fromDesign(PROTOTYPE);
    expect(a.finTorque(0)).toBe(0);
    expect(a.finTorque(20000)).toBeCloseTo(4 * a.finTorque(5000), 6);
    // At 160 m/s in sea-level air the fins turn the prototype about three times as hard as its wheel.
    const q = 0.5 * 1.2 * 160 * 160;
    expect(a.finTorque(q)).toBeGreaterThan(3 * a.wheelTorque);
  });

  it('spins when thrust misses the centre of mass, unless the gimbals and wheels can fight it', () => {
    // One engine on a booster on the right only: its thrust passes right of the centre of mass.
    const lopsided: RocketDesign = {
      name: 'Lopsided',
      parts: [
        { part: 'capsule' },
        { part: 'tank_medium_long', parent: 0, at: 'below' },
        { part: 'engine_vacuum_medium', parent: 1, at: 'below', stage: 0 },
        { part: 'decoupler_side', parent: 1, at: 'right', along: 0.2, stage: 1 },
        { part: 'tank_small_long', parent: 3, at: 'right' },
        { part: 'engine_launch_small', parent: 4, at: 'below', stage: 0 },
      ],
    };
    // The same with a reaction wheel part, which can out-muscle the lopsided thrust.
    const wheeled: RocketDesign = { name: 'Wheeled', parts: [...lopsided.parts, { part: 'reaction_wheel', parent: 1, at: 'left', along: 0.5 }] };
    const free = inOrbit(lopsided, 1);
    free.setSas('off');
    free.throttle = 1;
    run(free, 0, 1);
    // Thrust right of the centre of mass turns the nose left (anticlockwise).
    expect(free.parts.thrustTorque).toBeGreaterThan(0);
    expect(free.spin).toBeGreaterThan(0.01);
    // SAS on, but the swivelling bells and the capsule's wheel are too weak: it still turns away.
    const weak = inOrbit(lopsided, 1);
    weak.setSas('hold');
    weak.throttle = 1;
    const from = weak.angle;
    run(weak, 0, 5);
    expect(Math.abs(wrapAngle(weak.angle - from))).toBeGreaterThan(0.3);
    const held = inOrbit(wheeled, 1);
    held.setSas('hold');
    held.throttle = 1;
    const start = held.angle;
    run(held, 0, 5);
    // With the wheel part, SAS cancels the turn: it barely moves.
    expect(Math.abs(wrapAngle(held.angle - start))).toBeLessThan(0.05);
  });

  it('works out the SAS braking curve', () => {
    expect(sasRate(0, 1)).toBe(0);
    expect(sasRate(3, 100)).toBe(MAX_TURN_RATE);
    expect(sasRate(-3, 100)).toBe(-MAX_TURN_RATE);
    // Slow turning force: slow enough to stop in time (v² = 2·a·d with 60% of a).
    expect(sasRate(1, 0.01)).toBeCloseTo(Math.sqrt(2 * 0.6 * 0.01 * 1), 9);
  });
});

describe('electricity', () => {
  it('charges from the solar panels in sunlight, when they face the Sun', () => {
    const t = 1000;
    const sun = sunward(t);
    const panels = Assembly.fromDesign(PROBE).panels;
    const x = ORBIT * Math.cos(sun);
    const y = ORBIT * Math.sin(sun);
    // Nose along the orbit, so one panel faces the Sun and the other away from it.
    const along = sun - Math.PI / 2;
    expect(solarRate(system, earth, x, y, along, t, panels)).toBeCloseTo(2, 1);
    // Nose at the Sun: the panels are edge on.
    expect(solarRate(system, earth, x, y, sun, t, panels)).toBeLessThan(1e-9);
    // Behind Earth: night.
    expect(solarRate(system, earth, -x, -y, along, t, panels)).toBe(0);
  });

  it('runs a probe flat on the night side, and the panels bring it back on the day side', () => {
    let t = 0;
    const r = inOrbit(PROBE, sunward(0) + Math.PI);
    const events: string[] = [];
    let flatAt = -1;
    // Hold the nose along the motion; on the night side it lives on its small battery.
    const step = () => {
      for (const e of r.events) events.push(e.type);
      r.events.length = 0;
      if (flatAt < 0 && !r.powered) flatAt = t;
    };
    r.setSas('prograde');
    while (t < 3 * 3600 && r.powered) t = run(r, t, 10, step);
    for (const e of r.events) events.push(e.type);
    r.events.length = 0;
    expect(events).toContain('powerOut');
    expect(r.commandable).toBe(false);
    // No power: no throttle either.
    r.throttle = 1;
    t = run(r, t, 1);
    expect(r.throttle).toBe(0);
    expect(r.thrust).toBe(0);
    // Out of power on the night side: Earth is between it and the Sun.
    const sun = new SkyProbe(system, earth, t).sun(r.x, r.y);
    expect(sun.visible).toBe(0);
    // It tumbles slowly, so sooner or later a panel faces the Sun on the day side and it wakes up.
    r.spin = 0.2;
    let back = false;
    for (let i = 0; i < 2000 && !back; i++) {
      t = run(r, t, 1);
      back = r.powered;
    }
    expect(back).toBe(true);
    console.log(`probe: flat after ${(t / 60).toFixed(0)} min of orbit (night side), panels revived it`);
  });

  it('makes electricity from a firing launch engine', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth);
    r.parts.useCharge(20);
    const before = r.parts.charge;
    r.throttle = 1;
    run(r, 0, 2);
    expect(r.parts.charge).toBeGreaterThan(before);
  });

  it('charges a landed probe in daylight during a time skip, and uses nothing at night', () => {
    const r = new Rocket(earth, PROBE);
    r.placeOnPad(earth);
    r.parts.useCharge(1e9);
    // The pad sees sunrise at about t = 0 and noon at about 1,000 s: skip through the morning.
    r.jump(1800, 100);
    expect(r.parts.charge).toBeGreaterThan(0);
    const c = r.parts.charge;
    // Night: no light, and a landed probe uses nothing.
    r.jump(600, 2700);
    expect(r.parts.charge).toBeCloseTo(c, 9);
  });

  it('splits stored electricity with the parts at a decoupler', () => {
    const a = Assembly.fromDesign(PROTOTYPE);
    expect(a.charge).toBe(a.chargeCapacity);
    expect(a.chargeCapacity).toBe(50);
    a.useCharge(20);
    expect(a.charge).toBeCloseTo(30, 9);
    a.addCharge(1000);
    expect(a.charge).toBe(50);
  });
});
