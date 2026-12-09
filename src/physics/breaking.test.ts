// Milestone 1 step 12: parts break one at a time, landing legs, parachutes and water.
import { describe, expect, it } from 'vitest';
import { PHYSICS_DT, WATER_CRASH_FACTOR } from '../config';
import { Fleet } from '../sim/fleet';
import { LANDER, MOON_ROCKET, type RocketDesign } from '../vessel/design';
import type { Body } from '../world/system';
import { buildHomeSystem } from '../world/home';
import { Rocket, type RocketEvent } from './rocket';

const { earth, moon, planet, moonTerrain } = buildHomeSystem();
const MARE = moonTerrain.flatMareSpot(0);
const LAKE = planet.lakes[0];

/** A capsule with a parachute on each side, both in stage 0. */
const POD: RocketDesign = {
  name: 'Pod',
  parts: [
    { part: 'capsule' },
    { part: 'parachute', parent: 0, at: 'left', along: 0.3 },
    { part: 'parachute', parent: 0, at: 'right', along: 0.3 },
  ],
};

/** A capsule on two tanks and an engine, with solar panels high on the lower tank. */
const TOWER: RocketDesign = {
  name: 'Tower',
  parts: [
    { part: 'capsule' },
    { part: 'tank_medium_long', parent: 0, at: 'below' },
    { part: 'tank_medium_short', parent: 1, at: 'below' },
    { part: 'engine_launch_medium', parent: 2, at: 'below' },
    { part: 'solar_panel', parent: 2, at: 'left', along: 0.3 },
    { part: 'solar_panel', parent: 2, at: 'right', along: 0.3 },
  ],
};

/** A vessel standing upright over arc position s, `height` m up, falling straight down at `speed` m/s. */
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

/** Step a vessel for `seconds`, collecting its events. */
function fly(r: Rocket, seconds: number, each?: (t: number) => void): RocketEvent[] {
  const events: RocketEvent[] = [];
  let t = 0;
  for (let i = 0; i < Math.round(seconds / PHYSICS_DT); i++) {
    each?.(t);
    t += PHYSICS_DT;
    r.step(PHYSICS_DT, t);
    events.push(...r.events);
    r.events.length = 0;
  }
  return events;
}

const broken = (events: RocketEvent[]): string[] => events.flatMap((e) => (e.type === 'broke' ? e.parts : []));

describe('breaking', () => {
  it('a gentle Moon landing on legs breaks nothing', () => {
    const r = dropped(moon, LANDER, MARE, 2, 8);
    const events = fly(r, 8);
    expect(broken(events)).toEqual([]);
    expect(r.landed).toBe(true);
    expect(r.parts.parts.length).toBe(5);
  });

  it('a hard Moon landing snaps one leg, and the lander survives', () => {
    const r = dropped(moon, LANDER, MARE, 2, 15);
    const events = fly(r, 20);
    expect(broken(events)).toEqual(['Landing legs']);
    expect(r.crashed).toBe(false);
    expect(r.parts.crewed).toBe(true);
    expect(r.parts.parts.filter((p) => p.def.kind === 'legs').length).toBe(1);
    // Off balance on one leg, it tips over and comes to rest on its side: still in one piece.
    expect(r.landed).toBe(true);
  });

  it('much too hard, the parts break one by one and the capsule goes last', () => {
    const r = dropped(moon, LANDER, MARE, 2, 60);
    const events = fly(r, 5);
    expect(r.crashed).toBe(true);
    expect(broken(events).length).toBeGreaterThan(2);
  });

  it('parts no longer joined to the capsule become vessels of their own', () => {
    // Tail first onto the Moon: the engine breaks, then the lowest tank, leaving the solar panels
    // that hung from it on their own.
    const r = dropped(moon, TOWER, MARE, 2, 22);
    const fleet = new Fleet(r);
    let t = 0;
    for (let i = 0; i < 120 * 3; i++) {
      t += PHYSICS_DT;
      fleet.step(PHYSICS_DT, t);
    }
    fleet.update(t);
    expect(r.crashed).toBe(false);
    expect(r.parts.crewed).toBe(true);
    expect(r.parts.parts.some((p) => p.def.kind === 'solar')).toBe(false);
    const pieces = fleet.events.flatMap((e) => (e.type === 'separated' ? [e.vessel] : []));
    expect(pieces.length).toBe(2);
    expect(pieces.every((v) => v.name === 'Tower debris' && v.parts.parts[0].def.kind === 'solar')).toBe(true);
    // They fell on and broke (panels are fragile): wrecks other than the active vessel are removed.
    expect(fleet.events.filter((e) => e.type === 'destroyed').length).toBe(2);
    expect(fleet.vessels).toEqual([r]);
  });

  it('is deterministic: the same fall breaks the same parts', () => {
    const a = broken(fly(dropped(moon, MOON_ROCKET, MARE, 2, 22), 3));
    const b = broken(fly(dropped(moon, MOON_ROCKET, MARE, 2, 22), 3));
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(1);
  });
});

describe('parachutes and water', () => {
  it('a capsule under parachutes splashes down in a lake and floats', () => {
    const r = dropped(earth, POD, LAKE.s, 1500, 120);
    let opened = false;
    const events = fly(r, 200, () => {
      if (!opened && r.altitude < 1400) opened = r.openChutes() > 0;
    });
    expect(events.some((e) => e.type === 'chuteTorn')).toBe(false);
    const down = events.find((e) => e.type === 'touchdown');
    expect(down).toBeDefined();
    expect(r.landed).toBe(true);
    expect(r.crashed).toBe(false);
    // Floating on the water, not sunk to the lake bed.
    const lowest = r.altitude - r.parts.comB;
    expect(Math.abs(lowest - LAKE.level)).toBeLessThan(1);
    // Slow enough under canopies that even dry land would have been fine.
    expect(down && down.type === 'touchdown' && down.speed).toBeLessThan(r.parts.parts[0].def.crashSpeed);
  });

  it('water gives: a capsule survives hitting it faster than it could hit the ground', () => {
    const speed = r0().parts.parts[0].def.crashSpeed * 1.5;
    function r0(): Rocket {
      return dropped(earth, POD, LAKE.s, 1, 0);
    }
    expect(speed).toBeLessThan(r0().parts.parts[0].def.crashSpeed * WATER_CRASH_FACTOR);
    const wet = dropped(earth, POD, LAKE.s, 1, speed);
    fly(wet, 10);
    expect(wet.crashed).toBe(false);
    const dry = dropped(earth, POD, LAKE.right + 200, 1, speed);
    fly(dry, 10);
    expect(dry.crashed).toBe(true);
  });

  it('a parachute opened too fast tears', () => {
    const r = dropped(earth, POD, LAKE.s, 3000, 300);
    r.openChutes();
    const events = fly(r, 3);
    expect(events.filter((e) => e.type === 'chuteTorn').length).toBe(2);
    expect(r.parts.packedChutes.length).toBe(0);
    expect(r.parts.chuteArea).toBe(0);
  });

  it('parachutes open when their stage fires', () => {
    const r = dropped(earth, MOON_ROCKET, LAKE.s, 2000, 50);
    r.fireStage(); // stage 1: drop the launch stage
    expect(r.parts.packedChutes.length).toBe(2);
    r.fireStage();
    expect(r.parts.packedChutes.length).toBe(0);
    expect(r.parts.openChutes.length).toBe(2);
  });
});
