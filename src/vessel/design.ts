// Rocket designs: which parts, how they attach, and which stage each one fires in
// (design/systems/vehicle-assembly.md). Browser-free.
//
// A design is a tree, like the editor builds it: the first part is the root, and every other
// part hangs off one already placed: below or above it (stack), or on its left or right side.
// Coordinates of a laid-out design: a = metres to the right of the main axis, b = metres up
// from the design's lowest point.

import { part, type PartDef } from './parts';

export type AttachAt = 'below' | 'above' | 'left' | 'right';

export interface DesignPart {
  /** Part id from design/data/parts.csv. */
  part: string;
  /** Index (in the design's list) of the part this one attaches to. Left out for the root. */
  parent?: number;
  at?: AttachAt;
  /**
   * Side parts: where the part's bottom sits along its parent, as a fraction of the parent's
   * length from its bottom (0 = level with the parent's bottom, may be negative to hang below).
   */
  along?: number;
  /**
   * The stage this part acts in: engines light, decouplers fire, parachutes open. Stage 0 is
   * lit at rollout (the launch engines); the STAGE button fires 1, then 2, and so on.
   */
  stage?: number;
  /**
   * The editor's mirror twin (index of the part on the other side, placed with mirror symmetry
   * on), so moving, removing or restaging one does the same to the other. Layout ignores it.
   */
  twin?: number;
}

/** A design's paint: the colour of its bodies and of its accents (fins, the band on the lowest tank, the astronaut's stripe). */
export interface Paint {
  /** CSS colours, "#rrggbb". */
  body: string;
  accent: string;
}

/** The prototype's colours: white bodies, red-orange fins. */
export const DEFAULT_PAINT: Paint = { body: '#ececE9', accent: '#d64e2a' };

/** The editor's paint choices (vehicle-assembly.md, "Paint"). */
export const BODY_PAINTS: readonly string[] = ['#ececE9', '#c9ccd2', '#3a3e48', '#e8dcc0', '#2f4f7a'];
export const ACCENT_PAINTS: readonly string[] = ['#d64e2a', '#e8a030', '#3a8fd6', '#46b06a', '#9a5ad0', '#e0e0e0'];

export interface RocketDesign {
  name: string;
  parts: DesignPart[];
  /** Left out: DEFAULT_PAINT. */
  paint?: Paint;
  /** The player has changed the staging by hand, so the editor no longer orders it automatically. */
  manualStaging?: boolean;
}

/** One part of a laid-out design. */
export interface PlacedPart {
  /** Index in the design's part list. */
  index: number;
  def: PartDef;
  /** Index of the part it attaches to, or −1 for the root. */
  parent: number;
  at: AttachAt | null;
  /** −1 / +1 for parts on a left / right side, 0 for parts on the main axis or a booster's axis. */
  side: -1 | 0 | 1;
  /** Stack parts: the axis it sits on. Side parts: where it is attached (the parent's surface). */
  a: number;
  /** Bottom and top (m up from the design's lowest point). */
  b0: number;
  b1: number;
  /** Left and right edges (m). */
  a0: number;
  a1: number;
  stage: number;
}

/** Radius of a stack part at a height `t` (0 bottom … 1 top) along it. */
export function radiusAt(def: PartDef, t: number): number {
  return (def.diameterBottom + (def.diameterTop - def.diameterBottom) * t) / 2;
}

/** Place every part of a design. Throws if a part attaches to one that isn't placed before it. */
export function layout(design: RocketDesign): PlacedPart[] {
  const placed: PlacedPart[] = [];
  design.parts.forEach((d, index) => {
    const def = part(d.part);
    const stage = d.stage ?? 0;
    if (d.parent === undefined) {
      placed.push(box({ index, def, parent: -1, at: null, side: 0, a: 0, b0: 0, b1: def.length, a0: 0, a1: 0, stage }));
      return;
    }
    const p = placed[d.parent];
    if (!p) throw new Error(`${design.name}: part ${index} attaches to part ${d.parent}, which comes later`);
    const at = d.at ?? 'below';
    if (at === 'below' || at === 'above') {
      const b0 = at === 'below' ? p.b0 - def.length : p.b1;
      placed.push(box({ index, def, parent: d.parent, at, side: 0, a: p.a, b0, b1: b0 + def.length, a0: 0, a1: 0, stage }));
      return;
    }
    const s = at === 'left' ? -1 : 1;
    const along = d.along ?? 0;
    if (def.stack) {
      // A stack part on the side of a side decoupler: a booster, centred on the decoupler.
      const r = Math.max(def.diameterBottom, def.diameterTop) / 2;
      const outer = p.side === 0 ? p.a + s * Math.max(p.a1 - p.a, p.a - p.a0) : s > 0 ? p.a1 : p.a0;
      const mid = (p.b0 + p.b1) / 2;
      const b0 = mid - def.length / 2 + along * def.length;
      placed.push(box({ index, def, parent: d.parent, at, side: 0, a: outer + s * r, b0, b1: b0 + def.length, a0: 0, a1: 0, stage }));
      return;
    }
    const b0 = p.b0 + along * (p.b1 - p.b0);
    const t = Math.min(1, Math.max(0, (b0 + def.length / 2 - p.b0) / (p.b1 - p.b0)));
    const a = p.a + s * radiusAt(p.def, t);
    placed.push(box({ index, def, parent: d.parent, at, side: s, a, b0, b1: b0 + def.length, a0: 0, a1: 0, stage }));
  });
  // Put the lowest point at b = 0.
  const low = Math.min(...placed.map((p) => p.b0));
  for (const p of placed) {
    p.b0 -= low;
    p.b1 -= low;
  }
  return placed;
}

/** Fill in a part's left and right edges. */
function box(p: PlacedPart): PlacedPart {
  if (p.def.stack) {
    const r = Math.max(p.def.diameterBottom, p.def.diameterTop) / 2;
    p.a0 = p.a - r;
    p.a1 = p.a + r;
  } else {
    p.a0 = p.side < 0 ? p.a - p.def.reach : p.a;
    p.a1 = p.side < 0 ? p.a : p.a + p.def.reach;
  }
  return p;
}

/**
 * The prototype rocket rebuilt from parts (milestone 1 step 9): the reference design of
 * design/systems/rocket-parts.md. A capsule on two long medium tanks and a medium launch
 * engine, with fins: enough for orbit, not for the Moon.
 */
export const PROTOTYPE: RocketDesign = {
  name: 'Prototype',
  parts: [
    { part: 'capsule' },
    { part: 'tank_medium_long', parent: 0, at: 'below' },
    { part: 'tank_medium_long', parent: 1, at: 'below' },
    { part: 'engine_launch_medium', parent: 2, at: 'below', stage: 0 },
    { part: 'fins', parent: 2, at: 'left', along: -0.05 },
    { part: 'fins', parent: 2, at: 'right', along: -0.05 },
  ],
};

/**
 * A two-stage Moon rocket (milestone 1 step 10): the prototype's first stage, shortened, under a
 * capsule on a short tank and a medium vacuum engine. Stage 1 drops the first stage and lights
 * the vacuum engine; the upper stage has enough left after orbit to land on the Moon and come back.
 * Stage 2 (step 12) drops the tank and engine from the capsule and opens its parachutes.
 */
export const MOON_ROCKET: RocketDesign = {
  name: 'Moon rocket',
  parts: [
    { part: 'capsule' },
    // Stage 2: the capsule leaves its tank and engine behind and comes home under parachutes (step 12).
    { part: 'decoupler_medium', parent: 0, at: 'below', stage: 2 },
    { part: 'tank_medium_short', parent: 1, at: 'below' },
    { part: 'engine_vacuum_medium', parent: 2, at: 'below', stage: 1 },
    { part: 'decoupler_medium', parent: 3, at: 'below', stage: 1 },
    { part: 'tank_medium_long', parent: 4, at: 'below' },
    { part: 'tank_medium_short', parent: 5, at: 'below' },
    { part: 'engine_launch_medium', parent: 6, at: 'below', stage: 0 },
    { part: 'fins', parent: 6, at: 'left', along: -0.1 },
    { part: 'fins', parent: 6, at: 'right', along: -0.1 },
    { part: 'parachute', parent: 0, at: 'left', along: 0.3, stage: 2 },
    { part: 'parachute', parent: 0, at: 'right', along: 0.3, stage: 2 },
  ],
};

/**
 * A Moon lander (milestone 1 step 12): a capsule on a short tank and a vacuum engine, standing on
 * two landing legs whose feet reach below the engine bell. Starts in space (the debug helpers put
 * it there); it can't lift off from Earth.
 */
export const LANDER: RocketDesign = {
  name: 'Lander',
  parts: [
    { part: 'capsule' },
    { part: 'tank_medium_short', parent: 0, at: 'below' },
    { part: 'engine_vacuum_medium', parent: 1, at: 'below', stage: 0 },
    { part: 'legs', parent: 1, at: 'left', along: -0.75 },
    { part: 'legs', parent: 1, at: 'right', along: -0.75 },
  ],
};

/**
 * A small uncrewed probe (milestone 1 step 11): a probe core under a nose cone, flown on electricity
 * from its own small battery, charged by two fixed solar panels, one facing each side. No battery
 * part, so on the night side it soon runs flat.
 */
export const PROBE: RocketDesign = {
  name: 'Probe',
  parts: [
    { part: 'nose_small' },
    { part: 'probe_core', parent: 0, at: 'below' },
    { part: 'tank_small_long', parent: 1, at: 'below' },
    { part: 'engine_launch_small', parent: 2, at: 'below', stage: 0 },
    { part: 'solar_panel', parent: 2, at: 'left', along: 0.45 },
    { part: 'solar_panel', parent: 2, at: 'right', along: 0.45 },
    { part: 'fins', parent: 2, at: 'left', along: -0.1 },
    { part: 'fins', parent: 2, at: 'right', along: -0.1 },
  ],
};

/** The designs the game can roll out until the editor exists (step 15). */
export const BUILT_IN_DESIGNS: readonly RocketDesign[] = [PROTOTYPE, MOON_ROCKET, PROBE, LANDER];
