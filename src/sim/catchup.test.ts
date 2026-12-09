// Milestone 1 step 14: the event queue and catch-up (time-and-simulation.md, "The catch-up step").
import { describe, expect, it } from 'vitest';
import { PHYSICS_DT } from '../config';
import { Rocket } from '../physics/rocket';
import { moonTransfer } from '../physics/transfer';
import { LANDER, MOON_ROCKET, PROBE, PROTOTYPE, type RocketDesign } from '../vessel/design';
import { buildHomeSystem } from '../world/home';
import type { Body } from '../world/system';
import { EventQueue } from './events';
import { Fleet } from './fleet';

const { earth, moon, moonTerrain, planet } = buildHomeSystem();
const DAY = 86400;

function inOrbit(body: Body, design: RocketDesign, height: number, phi = 0): Rocket {
  const r = new Rocket(body, design);
  const radius = body.radius + height;
  const v = Math.sqrt(body.mu / radius);
  Object.assign(r, {
    x: radius * Math.cos(phi),
    y: radius * Math.sin(phi),
    vx: v * Math.sin(phi),
    vy: -v * Math.cos(phi),
    angle: phi,
    spin: 0,
    landed: false,
    touching: false,
  });
  return r;
}

function dropped(body: Body, design: RocketDesign, s: number, height: number, speed: number): Rocket {
  const r = new Rocket(body, design);
  r.standAt(body, s, 0);
  const ux = r.x / r.radius;
  const uy = r.y / r.radius;
  r.x += ux * height;
  r.y += uy * height;
  r.vx -= ux * speed;
  r.vy -= uy * speed;
  r.touching = false;
  r.landed = false;
  r.setSas('off');
  return r;
}

/** Step the fleet at 1×, as the game does with nobody touching the controls. */
function stepFor(fleet: Fleet, t: number, seconds: number): number {
  const n = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < n; i++) {
    t += PHYSICS_DT;
    fleet.step(PHYSICS_DT, t);
    fleet.update(t);
  }
  return t;
}

describe('the event queue', () => {
  it('keeps events in time order, and events at the same time in the order they came', () => {
    const q = new EventQueue<{ time: number; name: string }>();
    q.push({ time: 5, name: 'b' });
    q.push({ time: 1, name: 'a' });
    q.push({ time: 5, name: 'c' });
    q.push({ time: 9, name: 'd' });
    expect(q.items.map((e) => e.name)).toEqual(['a', 'b', 'c', 'd']);
    expect(q.popDue(0.5)).toBeUndefined();
    expect(q.popDue(5)?.name).toBe('a');
    expect(q.popDue(5)?.name).toBe('b');
    expect(q.popDue(5)?.name).toBe('c');
    expect(q.popDue(5)).toBeUndefined();
    expect(q.length).toBe(1);
  });
});

describe('catch-up', () => {
  it('finds a rocket closed while burning where its flight ended: up, out of fuel, and back down', () => {
    // Straight up at full throttle, and the game closed after 5 s.
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    r.throttle = 1;
    r.setSas('hold');
    const fleet = new Fleet(r);
    const t = stepFor(fleet, 0, 5);
    expect(r.landed).toBe(false);
    // An hour away.
    const s = fleet.catchUp(t + 3600);
    // Straight up, the prototype has the Δv to leave Earth for good, or fall back and crash.
    expect(r.crashed || r.onRails).toBe(true);
    expect(r.time).toBeCloseTo(t + 3600, 6);
    expect(s.seconds).toBeCloseTo(3600, 6);
    // It burnt everything on the way.
    expect(r.parts.reachableFuel).toBeLessThan(1);
  });

  it('gives the same result as watching the whole time', () => {
    const make = (): Fleet => {
      const r = new Rocket(earth, PROTOTYPE);
      r.placeOnPad(earth, 0);
      r.throttle = 1;
      return new Fleet(r);
    };
    const watched = make();
    stepFor(watched, 0, 300);
    const away = make();
    away.catchUp(300);
    const a = watched.active;
    const b = away.active;
    expect(b.crashed).toBe(a.crashed);
    expect(b.crashSpeed).toBe(a.crashSpeed);
    expect(b.x).toBeCloseTo(a.x, 3);
    expect(b.y).toBeCloseTo(a.y, 3);
  });

  it('stops following the active flight at the catch-up time, where the player takes over', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    r.throttle = 1;
    const fleet = new Fleet(r);
    fleet.catchUp(20);
    expect(r.time).toBeLessThanOrEqual(20 + 1e-9);
    expect(r.time).toBeGreaterThan(20 - PHYSICS_DT);
    expect(r.thrusting).toBe(true);
    expect(fleet.isPending(r)).toBe(false);
  });

  it('skips a day: a dropped stage is gone, an orbiting vessel moved on, a landed one rode the ground', () => {
    const ship = inOrbit(earth, PROTOTYPE, 4000);
    const fleet = new Fleet(ship);
    // A stage falling far away (more than the physics bubble): its flight is finished at once.
    const stage = dropped(earth, MOON_ROCKET, planet.lakes[0].s + 6000, 900, 0);
    // Something landed on the Moon.
    const lander = new Rocket(moon, LANDER);
    lander.standAt(moon, moonTerrain.flatMareSpot(0), 0);
    fleet.add(stage);
    fleet.add(lander);
    // The same orbit, worked out by hand: one physics step puts it on rails, then one jump.
    const twin = inOrbit(earth, PROTOTYPE, 4000);
    twin.step(PHYSICS_DT, PHYSICS_DT);
    const s = fleet.catchUp(DAY);
    expect(fleet.vessels).not.toContain(stage);
    expect(s.destroyed.length).toBeGreaterThan(0);
    expect(fleet.queue.length).toBe(0);
    // The orbit worked out in one go is where the ship is.
    twin.jump(DAY - PHYSICS_DT, PHYSICS_DT);
    expect(Math.hypot(ship.x - twin.x, ship.y - twin.y)).toBeLessThan(1e-3);
    expect(ship.time).toBe(DAY);
    expect(lander.landed).toBe(true);
    expect(lander.time).toBe(DAY);
  });

  it('is the same in one go or in pieces (time away twice, or a skip after time away)', () => {
    const make = (): Fleet => {
      const f = new Fleet(inOrbit(earth, PROBE, 5000, 1));
      f.add(dropped(earth, PROTOTYPE, planet.lakes[0].s + 5000, 400, 10));
      const l = new Rocket(moon, LANDER);
      l.standAt(moon, moonTerrain.flatMareSpot(0), 0);
      f.add(l);
      return f;
    };
    const once = make();
    once.catchUp(3 * 3600);
    const twice = make();
    twice.catchUp(1234.5);
    twice.catchUp(3 * 3600);
    expect(twice.vessels.length).toBe(once.vessels.length);
    for (let i = 0; i < once.vessels.length; i++) {
      const a = once.vessels[i];
      const b = twice.vessels[i];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-2);
      expect(b.parts.charge).toBeCloseTo(a.parts.charge, 0);
    }
  });

  it('a flight that ends after the catch-up time stays pending, with its result on the queue', () => {
    const ship = inOrbit(earth, PROTOTYPE, 4000);
    const fleet = new Fleet(ship);
    const high = dropped(earth, PROTOTYPE, planet.lakes[0].s + 6000, 2500, 0);
    fleet.add(high);
    fleet.catchUp(1);
    expect(fleet.isPending(high)).toBe(true);
    const due = fleet.queue.items.find((e) => e.vessel === high);
    expect(due!.time).toBeGreaterThan(10);
    fleet.catchUp(due!.time + 1);
    expect(fleet.isPending(high)).toBe(false);
  });

  it('charges solar panels while away, by the average sunlight', () => {
    const probe = inOrbit(earth, PROBE, 5000);
    probe.parts.useCharge(probe.parts.charge * 0.9);
    const before = probe.parts.charge;
    new Fleet(probe).catchUp(6 * 3600);
    expect(probe.parts.charge).toBeGreaterThan(before);
  });

  it('runs a week away with several vessels quickly (the step 14 spike)', () => {
    const ship = inOrbit(earth, PROBE, 4000);
    const fleet = new Fleet(ship);
    fleet.add(inOrbit(earth, PROTOTYPE, 9000, 2));
    fleet.add(inOrbit(moon, LANDER, 1000));
    const transfer = new Rocket(earth, MOON_ROCKET);
    Object.assign(transfer, moonTransfer(earth, moon, 0, earth.radius + 3600, 25000), { landed: false, touching: false });
    fleet.add(transfer);
    const l = new Rocket(moon, LANDER);
    l.standAt(moon, moonTerrain.flatMareSpot(0), 0);
    fleet.add(l);
    const p = new Rocket(earth, PROTOTYPE);
    p.placeOnPad(earth, 0);
    fleet.add(p);
    // Two stages falling, one burning.
    fleet.add(dropped(earth, MOON_ROCKET, planet.lakes[0].s + 5000, 1500, 0));
    const burning = dropped(earth, PROTOTYPE, planet.lakes[0].s - 5000, 100, 0);
    burning.throttle = 1;
    fleet.add(burning);
    const s = fleet.catchUp(7 * DAY);
    console.log(`A week away with ${fleet.vessels.length + s.destroyed.length} vessels: ${(s.took * 1000).toFixed(0)} ms (${s.destroyed.length} destroyed)`);
    expect(s.took).toBeLessThan(2);
    for (const v of fleet.vessels) if (!fleet.isPending(v)) expect(v.time).toBeCloseTo(7 * DAY, 3);
  });
});
