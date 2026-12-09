// Milestone 1 step 13: the save format. A vessel in every state goes into a save and comes back
// out, then flies on exactly as the original does.
import { describe, expect, it } from 'vitest';
import { PHYSICS_DT, WORLD_SEED } from '../config';
import { Rocket } from '../physics/rocket';
import { UniverseClock } from '../sim/clock';
import { Fleet } from '../sim/fleet';
import { DEFAULT_PAINT, LANDER, MOON_ROCKET, PROBE, PROTOTYPE, type RocketDesign } from '../vessel/design';
import { buildHomeSystem } from '../world/home';
import type { Body } from '../world/system';
import { readSave, SAVE_VERSION, upgradeSave, writeSave, type SaveFile, type World } from './format';

const home = buildHomeSystem();
const { earth, moon, system, moonTerrain, planet } = home;

function world(fleet: Fleet, time: number): World {
  return { seed: WORLD_SEED, clock: new UniverseClock(time), fleet, infiniteFuel: false, game: { design: PROTOTYPE, launched: true, liftoffTime: -1, zoom: 1 } };
}

/** Through JSON and back, as a save on disk would be, loaded at the same real time it was saved. */
function reload(w: World): World {
  const text = JSON.stringify(writeSave(w, 1000));
  return readSave(JSON.parse(text), system, 1000).world;
}

/** Run a world as the game does: physics steps for the bubble, the fleet's bookkeeping each step. */
function run(w: World, seconds: number): void {
  const n = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < n; i++) {
    w.clock.time += PHYSICS_DT;
    w.fleet.step(PHYSICS_DT, w.clock.time);
    w.fleet.update(w.clock.time);
    w.fleet.events.length = 0;
    for (const v of w.fleet.vessels) v.events.length = 0;
  }
}

/** The saved form of a world, without the real-time stamp: equal when the worlds are the same. */
function state(w: World): SaveFile {
  return writeSave(w, 0);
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
  return r;
}

/** Save at `saveAt` seconds, then run the original and the reloaded copy on side by side. */
function sideBySide(w: World, saveAt: number, after: number): { a: World; b: World } {
  run(w, saveAt);
  const copy = reload(w);
  expect(state(copy)).toEqual(state(w));
  run(w, after);
  run(copy, after);
  return { a: w, b: copy };
}

describe('the save format', () => {
  it('round-trips a vessel landed on the Moon, which then stays put exactly as the original', () => {
    const r = new Rocket(moon, LANDER);
    r.standAt(moon, moonTerrain.flatMareSpot(0), 0);
    const { a, b } = sideBySide(world(new Fleet(r), 0), 2, 30);
    expect(b.fleet.active.landed).toBe(true);
    expect(state(b)).toEqual(state(a));
  });

  it('round-trips a flying rocket mid-ascent, burning and turning, which flies on exactly the same', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    r.throttle = 1;
    r.setSas('prograde');
    const { a, b } = sideBySide(world(new Fleet(r), 0), 15, 20);
    expect(b.fleet.active.altitude).toBeGreaterThan(500);
    expect(b.fleet.active.landed).toBe(false);
    expect(state(b)).toEqual(state(a));
  });

  it('round-trips a vessel on rails, which follows the same orbit (to rounding)', () => {
    const r = new Rocket(earth, PROBE);
    const radius = earth.radius + 4000;
    const v = Math.sqrt(earth.mu / radius);
    Object.assign(r, { x: radius, y: 0, vx: 0, vy: -v, angle: 0, spin: 0, landed: false, touching: false });
    const { a, b } = sideBySide(world(new Fleet(r), 0), 1, 600);
    const ra = a.fleet.active;
    const rb = b.fleet.active;
    expect(rb.onRails).toBe(true);
    expect(Math.hypot(ra.x - rb.x, ra.y - rb.y)).toBeLessThan(1e-3);
    expect(Math.hypot(ra.vx - rb.vx, ra.vy - rb.vy)).toBeLessThan(1e-6);
    expect(rb.parts.charge).toBeCloseTo(ra.parts.charge, 6);
  });

  it('round-trips a pending vessel and its scheduled event, which then lands where the original does', () => {
    // The active vessel on the pad; a stage falling far away finishes its flight at once.
    const pad = new Rocket(earth, PROTOTYPE);
    pad.placeOnPad(earth, 0);
    const fleet = new Fleet(pad);
    const far = dropped(earth, MOON_ROCKET, planet.lakes[0].s + 4000, 800, 0);
    fleet.add(far);
    const w = world(fleet, 0);
    run(w, 0.1);
    expect(fleet.isPending(far)).toBe(true);
    const saved = writeSave(w, 0);
    // (It may break up on the way down: each piece's end is an event too.)
    expect(saved.events.some((e) => e.vessel === 1)).toBe(true);
    const copy = reload(w);
    const twin = copy.fleet.vessels[1];
    expect(copy.fleet.isPending(twin)).toBe(true);
    expect(twin.time).toBe(far.time);
    // Run both past the moment the fall ends.
    const left = far.time - w.clock.time + 5;
    run(w, left);
    run(copy, left);
    expect(state(copy)).toEqual(state(w));
  });

  it('round-trips a lander that has just snapped a leg and is tipping over, which comes to rest the same', () => {
    const r = dropped(moon, LANDER, moonTerrain.flatMareSpot(0), 2, 15);
    r.setSas('off');
    const legs = r.parts.parts.filter((p) => p.def.kind === 'legs').length;
    const w = world(new Fleet(r), 0);
    run(w, 1.2);
    expect(r.parts.parts.filter((p) => p.def.kind === 'legs').length).toBe(legs - 1);
    const { a, b } = sideBySide(w, 0, 20);
    expect(b.fleet.active.landed).toBe(true);
    expect(state(b)).toEqual(state(a));
  });

  it('round-trips pieces that broke off as vessels of their own', () => {
    // Tail first onto the Moon: the engine and the lowest tank break, leaving the solar panels
    // that hung from it on their own (as in src/physics/breaking.test.ts).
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
    const r = dropped(moon, TOWER, moonTerrain.flatMareSpot(0), 2, 22);
    r.setSas('off');
    const w = world(new Fleet(r), 0);
    let found = false;
    for (let i = 0; i < 600 && !found; i++) {
      run(w, PHYSICS_DT);
      found = w.fleet.vessels.length > 1;
    }
    expect(found).toBe(true);
    const { a, b } = sideBySide(w, 0, 10);
    expect(b.fleet.vessels.length).toBe(a.fleet.vessels.length);
    expect(state(b)).toEqual(state(a));
  });

  it('round-trips parachutes half open and a half-drained battery', () => {
    const pod = dropped(earth, MOON_ROCKET, planet.lakes[0].s, 1200, 60);
    // Drop everything but the capsule and its chutes: fire the stages.
    const fleet = new Fleet(pod);
    while (pod.stagesLeft > 1) fleet.stage();
    fleet.stage();
    const w = world(fleet, 0);
    run(w, 1);
    expect(pod.parts.parts.some((p) => p.chute > 0 && p.chute < 1)).toBe(true);
    pod.parts.useCharge(pod.parts.charge / 2);
    const { a, b } = sideBySide(w, 0, 30);
    expect(b.fleet.active.parts.openChutes.length).toBeGreaterThan(0);
    expect(state(b)).toEqual(state(a));
  });

  it('is plain JSON: part and body ids, no objects', () => {
    const r = new Rocket(earth, MOON_ROCKET);
    r.placeOnPad(earth, 0);
    const s = writeSave(world(new Fleet(r), 0), 0);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.vessels[0].body).toBe('earth');
    expect(typeof s.vessels[0].parts[0].part).toBe('string');
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('carries on from the real time since saving, and not while paused', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    const w = world(new Fleet(r), 500);
    const s = writeSave(w, 10_000);
    expect(readSave(s, system, 10_600).awaySeconds).toBe(600);
    // The clock jumped backwards: nothing to catch up, never negative.
    expect(readSave(s, system, 9_000).awaySeconds).toBe(0);
    w.clock.setPaused(true);
    const p = readSave(writeSave(w, 10_000), system, 99_999);
    expect(p.awaySeconds).toBe(0);
    expect(p.world.clock.paused).toBe(true);
    expect(p.world.clock.time).toBe(500);
  });
});

describe('save versions', () => {
  it('runs every upgrade in order, like database migrations', () => {
    const upgrades = {
      1: (s: Record<string, unknown>) => ({ ...s, added: 'in 2' }),
      2: (s: Record<string, unknown>) => ({ ...s, renamed: s.added }),
    };
    const out = upgradeSave({ version: 1, keep: true }, upgrades, 3) as unknown as Record<string, unknown>;
    expect(out).toEqual({ version: 3, keep: true, added: 'in 2', renamed: 'in 2' });
  });

  it('upgrades a version 1 save: paint for every vessel, and the design RESET rolls out kept whole', () => {
    const r = new Rocket(earth, MOON_ROCKET);
    r.placeOnPad(earth, 0);
    const v2 = writeSave(world(new Fleet(r), 0), 0) as unknown as Record<string, unknown>;
    // What step 13 wrote: no paint, the design by name.
    const vessels = (v2.vessels as Record<string, unknown>[]).map(({ paint: _paint, ...v }) => v);
    const v1 = { ...v2, version: 1, vessels, game: { ...(v2.game as object), design: 'Moon rocket' } };
    const { world: w } = readSave(JSON.parse(JSON.stringify(v1)), system, 0);
    expect(w.game.design).toEqual(MOON_ROCKET);
    expect(w.fleet.active.parts.paint).toEqual(DEFAULT_PAINT);
    expect(w.fleet.active.name).toBe('Moon rocket');
  });

  it('refuses saves from a newer game, and things that are not saves', () => {
    expect(() => upgradeSave({ version: SAVE_VERSION + 1 })).toThrow(/newer/);
    expect(() => upgradeSave('hello')).toThrow(/Not a save/);
    expect(() => upgradeSave({ version: 0 })).toThrow(/No upgrade/);
  });
});
