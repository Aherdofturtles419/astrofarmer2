// The save file (design/foundations/persistence.md): what a save slot holds, as plain JSON, and
// how to turn the world into it and back. Browser-free (decision 0007): this runs in Node for
// tests, and could run on the server later. Where saves are kept (IndexedDB) is in
// src/platform/saveStore.ts.
//
// The rules: numbers, strings, booleans, arrays and plain objects only. Parts by id, bodies by id,
// vessels by their place in the list; never objects. Nothing that can be rebuilt from the seed and
// universe time (terrain, clouds, planet positions, predicted paths) and nothing that is only a
// cache. Each vessel keeps its own part list, because staging and breaking leave vessels that are
// no design.
//
// Python comparison: `writeSave` is like a `to_dict()` and `readSave` like a `from_dict()`;
// `upgradeSave` is a chain of migrations, like Django's or Alembic's.

import { Astronaut, astronautName, type Crew } from '../sim/astronaut';
import { UniverseClock } from '../sim/clock';
import { Fleet } from '../sim/fleet';
import { Rocket, SAS_MODES, type SasMode, type VesselMemory } from '../physics/rocket';
import type { StateVec } from '../physics/orbit';
import { Assembly, type LivePart } from '../vessel/assembly';
import { ASTRONAUT, VAB_S } from '../config';
import { BUILT_IN_DESIGNS, DEFAULT_PAINT, PROTOTYPE, type AttachAt, type Paint, type RocketDesign } from '../vessel/design';
import { part } from '../vessel/parts';
import type { StarSystem } from '../world/system';

/**
 * The save format this version of the game writes. Bump it with an upgrade in UPGRADES.
 * 1: milestone 1 step 13. 2: step 15, each vessel's paint and the whole design RESET rolls out.
 * 3: step 16, the astronaut. 4: step 17, each vessel's maneuver nodes. 5: step 18, the
 * auto-delete debris setting, and the world view's zoom kept only when the player pinched it.
 */
export const SAVE_VERSION = 5;

/** Creative mode's settings (progression.md, "Creative mode"), set in the ☰ menu and kept with the slot. */
export interface CreativeSettings {
  /** Engines and electricity never run out. */
  infiniteFuel: boolean;
  /** Debris is deleted as soon as it is outside the physics bubble (version 5). */
  autoDeleteDebris: boolean;
}

/** One part of a vessel: where it sits (its placement) and what is left of it (its live state). */
export interface SavedPart {
  part: string;
  index: number;
  parent: number;
  at: AttachAt | null;
  side: -1 | 0 | 1;
  a: number;
  b0: number;
  b1: number;
  a0: number;
  a1: number;
  stage: number;
  fuel: number;
  lit: boolean;
  charge: number;
  output: number;
  chute: number;
}

/** A maneuver node (version 4): src/physics/nodes.ts. */
export interface SavedNode {
  time: number;
  prograde: number;
  radial: number;
  body: string;
  target: StateVec;
}

/** One vessel: its parts, where it is and how it moves, and its controls. */
export interface SavedVessel {
  name: string;
  /** The body whose sphere of influence it is in. */
  body: string;
  /** Universe time its state is at (ahead of the clock while it is finishing its flight). */
  time: number;
  /** Space frame of `body`, fixed against the stars (src/world/arc.ts). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  throttle: number;
  turn: number;
  sas: SasMode;
  nextStage: number;
  infiniteFuel: boolean;
  landed: boolean;
  touching: boolean;
  crashed: boolean;
  crashSpeed: number;
  onRails: boolean;
  memory: VesselMemory;
  /** The colours of the design it was built from (version 2). */
  paint: Paint;
  /** Its maneuver nodes, soonest first (version 4). */
  nodes: SavedNode[];
  parts: SavedPart[];
}

/** A scheduled event; `vessel` is a place in `vessels`. */
export interface SavedEvent {
  time: number;
  type: 'flightEnds';
  vessel: number;
}

/** The astronaut (version 3): who they are and where (astronaut.md, "State"). */
export interface SavedAstronaut {
  name: string;
  serial: number;
  /** The body they stand on (when on foot), and where: arc position and height of the feet (surface frame). */
  body: string;
  s: number;
  h: number;
  /** The vessel they are in (a place in `vessels`), or null on foot. */
  inside: number | null;
  /** On foot and controlled by the player. */
  walking: boolean;
  /** Accent colour of the design they last flew (the stripe on their suit). */
  accent: string;
}

/** Game-level notes that aren't the simulation but make reopening feel the same. */
export interface SavedGameNotes {
  /** The design RESET rolls out: the whole design (version 2), so it doesn't depend on the design library. */
  design: RocketDesign;
  /** The active vessel has left the pad since its rollout. */
  launched: boolean;
  /** Universe time of the liftoff ("T+"), or −1. */
  liftoffTime: number;
  /**
   * The world view's zoom (CSS px per metre) once the player has pinched it, or null while the
   * camera zooms by itself (version 5; before that, a factor on top of the automatic zoom).
   */
  zoom: number | null;
}

/** A whole save slot's universe, in the newest format (SAVE_VERSION). */
export interface SaveFile {
  version: number;
  /** The galaxy seed. In milestone 1 every slot uses WORLD_SEED. */
  seed: number;
  mode: 'creative';
  clock: {
    /** Universe time at the moment of saving. */
    universeTime: number;
    /** Real time (s, from now()) at the same moment. */
    realTime: number;
    /** Creative mode: while paused, universe time doesn't move, even with the game closed. */
    paused: boolean;
  };
  /** Creative-mode settings. */
  creative: CreativeSettings;
  vessels: SavedVessel[];
  /** Which vessel the player is flying (a place in `vessels`). */
  active: number;
  /** The event queue, soonest first. */
  events: SavedEvent[];
  astronaut: SavedAstronaut;
  game: SavedGameNotes;
}


/** The simulation's side of a slot: everything that keeps running while the game is closed. */
export interface World {
  seed: number;
  clock: UniverseClock;
  fleet: Fleet;
  creative: CreativeSettings;
  crew: Crew;
  game: SavedGameNotes;
}

function writePart(p: LivePart): SavedPart {
  return {
    part: p.def.id,
    index: p.index,
    parent: p.parent,
    at: p.at,
    side: p.side,
    a: p.a,
    b0: p.b0,
    b1: p.b1,
    a0: p.a0,
    a1: p.a1,
    stage: p.stage,
    fuel: p.fuel,
    lit: p.lit,
    charge: p.charge,
    output: p.output,
    chute: p.chute,
  };
}

function readPart(s: SavedPart): LivePart {
  return {
    def: part(s.part),
    index: s.index,
    parent: s.parent,
    at: s.at,
    side: s.side,
    a: s.a,
    b0: s.b0,
    b1: s.b1,
    a0: s.a0,
    a1: s.a1,
    stage: s.stage,
    fuel: s.fuel,
    lit: s.lit,
    // Worked out again by `new Assembly` (regroup).
    group: 0,
    charge: s.charge,
    output: s.output,
    chute: s.chute,
  };
}

export function writeVessel(v: Rocket): SavedVessel {
  return {
    name: v.name,
    body: v.body.id,
    time: v.time,
    x: v.x,
    y: v.y,
    vx: v.vx,
    vy: v.vy,
    angle: v.angle,
    spin: v.spin,
    throttle: v.throttle,
    turn: v.turn,
    sas: v.sas,
    nextStage: v.nextStage,
    infiniteFuel: v.infiniteFuel,
    landed: v.landed,
    touching: v.touching,
    crashed: v.crashed,
    crashSpeed: v.crashSpeed,
    onRails: v.onRails,
    memory: v.memory,
    paint: { ...v.parts.paint },
    nodes: v.nodes.map((n) => ({ time: n.time, prograde: n.prograde, radial: n.radial, body: n.body.id, target: { ...n.target } })),
    parts: v.parts.parts.map(writePart),
  };
}

export function readVessel(s: SavedVessel, system: StarSystem): Rocket {
  const v = new Rocket(system.get(s.body), new Assembly(s.parts.map(readPart), s.paint), s.name);
  v.time = s.time;
  v.x = s.x;
  v.y = s.y;
  v.vx = s.vx;
  v.vy = s.vy;
  v.angle = s.angle;
  v.spin = s.spin;
  v.throttle = s.throttle;
  v.turn = s.turn;
  v.sas = SAS_MODES.includes(s.sas) ? s.sas : 'hold';
  v.nextStage = s.nextStage;
  v.infiniteFuel = s.infiniteFuel;
  v.landed = s.landed;
  v.touching = s.touching;
  v.crashed = s.crashed;
  v.crashSpeed = s.crashSpeed;
  v.onRails = s.onRails;
  v.memory = s.memory;
  v.nodes = s.nodes.map((n) => ({ time: n.time, prograde: n.prograde, radial: n.radial, body: system.get(n.body), target: { ...n.target } }));
  v.restoreRails();
  return v;
}

/** The world as a save, at real time `realTime` (seconds, from now()). */
export function writeSave(world: World, realTime: number): SaveFile {
  const { fleet, clock } = world;
  const vessels = fleet.vessels;
  return {
    version: SAVE_VERSION,
    seed: world.seed,
    mode: 'creative',
    clock: { universeTime: clock.time, realTime, paused: clock.paused },
    creative: { ...world.creative },
    vessels: vessels.map(writeVessel),
    active: vessels.indexOf(fleet.active),
    events: fleet.queue.items.map((e) => ({ time: e.time, type: e.type, vessel: vessels.indexOf(e.vessel) })),
    astronaut: writeAstronaut(world.crew, vessels),
    game: { ...world.game, design: structuredClone(world.game.design) },
  };
}

/**
 * A save back into a world, as it was at the moment of saving: the clock reads the saved universe
 * time. The caller then catches up to now (`awaySeconds` says how far). Runs the upgrades first.
 * Throws on a save it can't read.
 */
export function readSave(raw: unknown, system: StarSystem, realTime: number): { world: World; awaySeconds: number } {
  const save = upgradeSave(raw);
  const vessels = save.vessels.map((s) => readVessel(s, system));
  const active = vessels[save.active];
  if (!active) throw new Error('The save has no active vessel');
  const fleet = new Fleet(active);
  for (const v of vessels) fleet.add(v);
  for (const e of save.events) {
    const v = vessels[e.vessel];
    if (v && v !== active) fleet.schedule(v);
  }
  const crew = readAstronaut(save.astronaut, vessels, system);
  const clock = new UniverseClock(save.clock.universeTime);
  clock.setPaused(save.clock.paused);
  // Universe time = saved universe time + real time since (time-and-simulation.md); never backwards.
  const awaySeconds = save.clock.paused ? 0 : Math.max(0, realTime - save.clock.realTime);
  return {
    world: { seed: save.seed, clock, fleet, creative: { ...save.creative }, crew, game: { ...save.game, design: structuredClone(save.game.design) } },
    awaySeconds,
  };
}

export function writeAstronaut(crew: Crew, vessels: readonly Rocket[]): SavedAstronaut {
  const a = crew.astronaut;
  const inside = crew.inside ? vessels.indexOf(crew.inside) : -1;
  return {
    name: a.name,
    serial: a.serial,
    body: a.body.id,
    s: a.s,
    h: a.h,
    inside: inside >= 0 ? inside : null,
    walking: crew.walking && inside < 0,
    accent: crew.accent,
  };
}

export function readAstronaut(s: SavedAstronaut, vessels: readonly Rocket[], system: StarSystem): Crew {
  const a = new Astronaut(s.name, s.serial, system.get(s.body));
  a.s = s.s;
  a.h = s.h;
  // On foot they stand where they were (a jump in progress has landed by the time anyone looks).
  a.settle();
  const inside = s.inside === null ? null : (vessels[s.inside] ?? null);
  return { astronaut: a, inside, walking: s.walking && !inside, accent: s.accent };
}

/**
 * Upgrades from each old format to the next (persistence.md, "Save versions"): UPGRADES[n] turns a
 * version-n save into version n + 1. Never change one once a save in that format can exist; add a
 * new one instead.
 */
export const UPGRADES: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {
  // 1 → 2 (step 15): vessels get the prototype's paint; the design RESET rolls out is kept whole
  // instead of by the name of a built-in design.
  1: (old) => {
    const vessels = (old.vessels as Record<string, unknown>[]).map((v) => ({ ...v, paint: { ...DEFAULT_PAINT } }));
    const game = old.game as Record<string, unknown>;
    const design = BUILT_IN_DESIGNS.find((d) => d.name === game.design) ?? PROTOTYPE;
    return { ...old, vessels, game: { ...game, design: structuredClone(design) } };
  },
  // 2 → 3 (step 16): the astronaut. Older saves had no astronaut, but someone was flying the
  // active vessel: the first astronaut is aboard it.
  2: (old) => {
    const vessels = old.vessels as { paint: Paint }[];
    const active = old.active as number;
    const astronaut: SavedAstronaut = {
      name: astronautName(1),
      serial: 1,
      body: 'earth',
      s: VAB_S + ASTRONAUT.spawnFromVab,
      h: 0,
      inside: active,
      walking: false,
      accent: vessels[active]?.paint.accent ?? DEFAULT_PAINT.accent,
    };
    return { ...old, astronaut };
  },
  // 3 → 4 (step 17): maneuver nodes. Older vessels have none.
  3: (old) => ({ ...old, vessels: (old.vessels as Record<string, unknown>[]).map((v) => ({ ...v, nodes: [] })) }),
  // 4 → 5 (step 18): auto-delete debris, off; the camera goes back to zooming by itself (the old
  // zoom was a factor on the automatic zoom, which no longer exists).
  4: (old) => ({
    ...old,
    creative: { ...(old.creative as object), autoDeleteDebris: false },
    game: { ...(old.game as object), zoom: null },
  }),
};

/** Bring a save of any known version up to SAVE_VERSION. Throws on something that isn't a save, or one from a newer game. */
export function upgradeSave(raw: unknown, upgrades = UPGRADES, current = SAVE_VERSION): SaveFile {
  if (typeof raw !== 'object' || raw === null || typeof (raw as { version?: unknown }).version !== 'number') {
    throw new Error('Not a save file');
  }
  let save = raw as Record<string, unknown>;
  let version = save.version as number;
  if (version > current) throw new Error(`This save is from a newer version of the game (format ${version}; this game reads up to ${current})`);
  while (version < current) {
    const up = upgrades[version];
    if (!up) throw new Error(`No upgrade from save format ${version}`);
    save = up(save);
    version++;
    save.version = version;
  }
  return save as unknown as SaveFile;
}
