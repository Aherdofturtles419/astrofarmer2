// Milestone 1 step 13: the save format. A vessel in every state goes into a save and comes back
// out, then flies on exactly as the original does.
import { describe, expect, it } from 'vitest';
import { PHYSICS_DT, WORLD_SEED } from '../config';
import { Rocket } from '../physics/rocket';
import { Astronaut } from '../sim/astronaut';
import { UniverseClock } from '../sim/clock';
import { Fleet } from '../sim/fleet';
import { DEFAULT_PAINT, LANDER, MOON_ROCKET, PROBE, PROTOTYPE, type RocketDesign } from '../vessel/design';
import { buildHomeSystem } from '../world/home';
import type { Body } from '../world/system';
import { readSave, SAVE_VERSION, upgradeSave, writeSave, type SaveFile, type World } from './format';

const home = buildHomeSystem();
const { earth, moon, system, moonTerrain, planet } = home;

function world(fleet: Fleet, time: number): World {
  // The astronaut aboard the active vessel, as in a game in flight.
  const astronaut = new Astronaut('Ada Okafor', 1, earth);
  astronaut.standAt(earth, -290);
  const crew = { astronaut, inside: fleet.active, walking: false, accent: '#d64e2a' };
  return { seed: WORLD_SEED, clock: new UniverseClock(time), fleet, creative: { infiniteFuel: false, autoDeleteDebris: false }, crew, game: { design: PROTOTYPE, launched: true, liftoffTime: -1, zoom: null } };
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

describe('the astronaut', () => {
  it('comes back aboard the same vessel', () => {
    const a = new Rocket(earth, PROTOTYPE);
    a.placeOnPad(earth, 0);
    const b = dropped(moon, LANDER, moonTerrain.flatMareSpot(0), 0, 0);
    const fleet = new Fleet(a);
    fleet.add(b);
    const w = world(fleet, 0);
    w.crew.inside = b;
    const back = reload(w);
    expect(back.crew.inside).toBe(back.fleet.vessels[1]);
    expect(back.crew.astronaut.name).toBe('Ada Okafor');
  });

  it('comes back on foot where they stood, standing on the ground, still walking', () => {
    const r = new Rocket(moon, LANDER);
    const s = moonTerrain.flatMareSpot(0) + 12;
    r.standAt(moon, s - 12, 0);
    const w = world(new Fleet(r), 0);
    const astronaut = new Astronaut('Leo Brandt', 2, moon);
    astronaut.standAt(moon, s);
    // Mid-jump when saved.
    astronaut.step(0.1, { dir: 1, run: false, jump: true });
    w.crew = { astronaut, inside: null, walking: true, accent: '#3a7bd5' };
    const back = reload(w).crew;
    expect(back.inside).toBeNull();
    expect(back.walking).toBe(true);
    expect(back.astronaut.body).toBe(moon);
    expect(back.astronaut.s).toBeCloseTo(astronaut.s, 9);
    expect(back.astronaut.grounded).toBe(true);
    expect(back.astronaut.h).toBeCloseTo(moonTerrain.height(astronaut.s), 9);
    expect(back.accent).toBe('#3a7bd5');
    expect(back.astronaut.serial).toBe(2);
  });
});

describe('maneuver nodes', () => {
  it('come back with their vessel, the plan unchanged', () => {
    const r = new Rocket(earth, PROTOTYPE);
    const R = earth.radius + 3600;
    Object.assign(r, { x: 0, y: R, vx: Math.sqrt(earth.mu / R), vy: 0, landed: false, touching: false });
    const target = { x: 0, y: -R, vx: -2000, vy: 3 };
    r.nodes = [{ time: 600, prograde: 55.5, radial: -3, body: earth, target }];
    const back = reload(world(new Fleet(r), 0)).fleet.active;
    expect(back.nodes).toEqual(r.nodes);
    expect(back.nodes[0].body).toBe(earth);
  });

  it('are none for vessels from a version 3 save', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    const v4 = writeSave(world(new Fleet(r), 0), 0);
    const v3 = { ...v4, version: 3, vessels: v4.vessels.map(({ nodes: _nodes, ...v }) => v) };
    const { world: w } = readSave(JSON.parse(JSON.stringify(v3)), system, 0);
    expect(w.fleet.active.nodes).toEqual([]);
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
    const { astronaut: _astronaut, ...noAstronaut } = v2;
    const vessels = (v2.vessels as Record<string, unknown>[]).map(({ paint: _paint, nodes: _nodes, ...v }) => v);
    const v1 = { ...noAstronaut, version: 1, vessels, game: { ...(v2.game as object), design: 'Moon rocket' } };
    const { world: w } = readSave(JSON.parse(JSON.stringify(v1)), system, 0);
    expect(w.game.design).toEqual(MOON_ROCKET);
    expect(w.fleet.active.parts.paint).toEqual(DEFAULT_PAINT);
    expect(w.fleet.active.name).toBe('Moon rocket');
  });

  it('upgrades a version 2 save: the first astronaut is aboard the active vessel', () => {
    const r = new Rocket(earth, LANDER);
    r.placeOnPad(earth, 0);
    const { astronaut: _astronaut, ...v3 } = writeSave(world(new Fleet(r), 0), 0);
    const v2 = { ...v3, version: 2, vessels: v3.vessels.map(({ nodes: _nodes, ...v }) => v) };
    const { world: w } = readSave(JSON.parse(JSON.stringify(v2)), system, 0);
    expect(w.crew.inside).toBe(w.fleet.active);
    expect(w.crew.walking).toBe(false);
    expect(w.crew.astronaut.serial).toBe(1);
    expect(w.crew.accent).toBe(w.fleet.active.parts.paint.accent);
  });

  it('upgrades a version 4 save: auto-delete debris off, and the camera zooming by itself again', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    const v5 = writeSave(world(new Fleet(r), 0), 0);
    const v4 = { ...v5, version: 4, creative: { infiniteFuel: true }, game: { ...v5.game, zoom: 2.5 } };
    const { world: w } = readSave(JSON.parse(JSON.stringify(v4)), system, 0);
    expect(w.creative).toEqual({ infiniteFuel: true, autoDeleteDebris: false });
    expect(w.game.zoom).toBeNull();
  });

  it('keeps the creative settings and a pinched zoom', () => {
    const r = new Rocket(earth, PROTOTYPE);
    r.placeOnPad(earth, 0);
    const w = world(new Fleet(r), 0);
    w.creative = { infiniteFuel: true, autoDeleteDebris: true };
    w.game.zoom = 3.25;
    const back = reload(w);
    expect(back.creative).toEqual({ infiniteFuel: true, autoDeleteDebris: true });
    expect(back.game.zoom).toBe(3.25);
  });

  it('refuses saves from a newer game, and things that are not saves', () => {
    expect(() => upgradeSave({ version: SAVE_VERSION + 1 })).toThrow(/newer/);
    expect(() => upgradeSave('hello')).toThrow(/Not a save/);
    expect(() => upgradeSave({ version: 0 })).toThrow(/No upgrade/);
  });
});
