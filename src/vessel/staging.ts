// Staging in the editor (design/systems/vehicle-assembly.md, "Staging"): the automatic order,
// what each stage gives (Δv, thrust-to-weight, burn time) and warnings for likely mistakes.
// Browser-free (decision 0007), so the tests can check it in Node.
//
// A stage number says when a part acts: stage 0 is lit at rollout (the launch engines); the
// STAGE button fires 1, then 2, and so on. Engines light, decouplers drop what hangs below them,
// parachutes open.

import { Assembly } from './assembly';
import { layout, type DesignPart, type RocketDesign } from './design';
import { part, type PartKind } from './parts';

/** Part kinds that act when their stage fires. */
const STAGED: readonly PartKind[] = ['engine', 'decoupler', 'sideDecoupler', 'parachute'];

export function isStaged(kind: PartKind): boolean {
  return STAGED.includes(kind);
}

const isDecoupler = (id: string): boolean => {
  const k = part(id).kind;
  return k === 'decoupler' || k === 'sideDecoupler';
};

/** Engines whose bottoms are this close to the lowest engine's are launch engines (boosters and core together). */
const LEVEL = 0.5;

/**
 * Renumber the stages in use to run on without gaps: 0, 1, 2… if something acts at rollout, else
 * 1, 2, 3… (parachutes and decouplers never act at rollout). Changes the design's parts.
 */
export function compactStages(parts: DesignPart[]): void {
  const staged = parts.filter((p) => isStaged(part(p.part).kind));
  const used = [...new Set(staged.map((p) => p.stage ?? 0))].sort((a, b) => a - b);
  const first = used[0] === 0 ? 0 : 1;
  const to = new Map(used.map((s, i) => [s, i + first]));
  for (const p of staged) p.stage = to.get(p.stage ?? 0);
  for (const p of parts) if (!isStaged(part(p.part).kind)) p.stage = 0;
}

/**
 * The automatic order (vehicle-assembly.md): the lowest engines light first, then the decoupler
 * that drops them lights the engines above it, and so on up; the parachutes open last, with the
 * last decoupler if no engine lights then. Each part's place in the order is how many decouplers
 * lie between it and the design's first part (the command part, where the editor puts it). Changes
 * the design's parts and returns the design.
 */
export function autoStage(design: RocketDesign): RocketDesign {
  const parts = design.parts;
  // Decouplers between each part and the root, counting the part itself.
  const depth: number[] = [];
  parts.forEach((p, i) => {
    const up = p.parent === undefined ? 0 : depth[p.parent];
    depth[i] = up + (isDecoupler(p.part) ? 1 : 0);
  });
  const placed = layout(design);
  const kinds = parts.map((p) => part(p.part).kind);
  let deepest = 0;
  parts.forEach((_, i) => {
    if (kinds[i] === 'engine' || isDecoupler(parts[i].part)) deepest = Math.max(deepest, depth[i]);
  });
  const engineBottoms = placed.filter((p) => p.def.kind === 'engine').map((p) => p.b0);
  const lowest = engineBottoms.length ? Math.min(...engineBottoms) : 0;
  parts.forEach((p, i) => {
    if (kinds[i] === 'engine') p.stage = placed[i].b0 <= lowest + LEVEL ? 0 : deepest - depth[i];
    else if (isDecoupler(p.part)) p.stage = deepest - depth[i] + 1;
    else p.stage = 0;
  });
  // Parachutes last: with the last stage if no engine lights in it, else in a stage of their own.
  let last = 0;
  for (const p of parts) if (isStaged(part(p.part).kind)) last = Math.max(last, p.stage ?? 0);
  const engineInLast = parts.some((p, i) => kinds[i] === 'engine' && p.stage === last);
  const chuteStage = Math.max(1, engineInLast ? last + 1 : last);
  parts.forEach((p, i) => {
    if (kinds[i] === 'parachute') p.stage = chuteStage;
  });
  compactStages(parts);
  return design;
}

/** One stage, as the staging panel shows it. */
export interface StageSummary {
  stage: number;
  /** Indices (in the design) of the parts that act in it. */
  parts: number[];
  /** Δv of the engines burning after it fires (m/s): stage 0 at sea level on Earth, the rest in vacuum. */
  deltaV: number;
  /** Thrust-to-weight on Earth's surface when it starts (0 with no engines burning). */
  twr: number;
  /** How long its engines burn at full throttle (s). */
  burnTime: number;
}

/**
 * Every stage of a design, in firing order (stage 0 first), with what it gives. `gravity` is the
 * surface gravity thrust-to-weight is measured against (Earth's).
 */
export function stageSummaries(design: RocketDesign, gravity: number): StageSummary[] {
  if (!design.parts.length) return [];
  const asm = Assembly.fromDesign(design);
  const plan = asm.stagePlan(1, 1);
  const out: StageSummary[] = [];
  const last = asm.lastStage;
  for (let n = 0; n <= last; n++) {
    const p = plan[n];
    out.push({
      stage: n,
      parts: design.parts.flatMap((d, i) => (isStaged(part(d.part).kind) && (d.stage ?? 0) === n ? [i] : [])),
      deltaV: p?.deltaV ?? 0,
      twr: p && p.mass > 0 ? p.thrust / (p.mass * gravity) : 0,
      burnTime: p?.burnTime ?? 0,
    });
  }
  return out;
}

/** The design's totals for the editor's readouts. */
export interface DesignReadouts {
  /** Total Δv, every stage in vacuum, and with stage 0 burnt at sea level (m/s). */
  deltaVVacuum: number;
  deltaVLaunch: number;
  /** Thrust-to-weight at launch on Earth's surface. */
  twr: number;
  /** Total mass, tanks full (kg). */
  mass: number;
}

export function readouts(design: RocketDesign, gravity: number): DesignReadouts {
  if (!design.parts.length) return { deltaVVacuum: 0, deltaVLaunch: 0, twr: 0, mass: 0 };
  const asm = Assembly.fromDesign(design);
  const sum = (xs: number[]): number => xs.reduce((s, x) => s + x, 0);
  return {
    deltaVVacuum: sum(asm.stageDeltaV(0, 1)),
    deltaVLaunch: sum(asm.stageDeltaV(1, 1)),
    twr: asm.maxThrust / (asm.mass * gravity),
    mass: asm.mass,
  };
}

/** Likely mistakes in a design's staging (vehicle-assembly.md, "Warnings"), in plain words. */
export function stagingWarnings(design: RocketDesign, gravity: number): string[] {
  const parts = design.parts;
  if (!parts.length) return [];
  const out: string[] = [];
  const kinds = parts.map((p) => part(p.part).kind);
  const stageOf = (i: number): number => parts[i].stage ?? 0;
  if (!kinds.some((k) => k === 'capsule' || k === 'probe')) out.push('No crew capsule or probe core: nothing can fly it');
  const engines = kinds.flatMap((k, i) => (k === 'engine' ? [i] : []));
  if (!engines.length) return [...out, 'No engines'];
  if (!engines.some((i) => stageOf(i) === 0)) out.push('No engine lights at launch (stage 0)');
  // Parachutes opening while an engine lights.
  const chuteStages = new Set(kinds.flatMap((k, i) => (k === 'parachute' ? [stageOf(i)] : [])));
  for (const n of [...chuteStages].sort((a, b) => a - b)) {
    if (engines.some((i) => stageOf(i) === n)) out.push(`Stage ${n} opens a parachute as an engine lights`);
  }
  // A decoupler dropping an engine that hasn't fired yet, and engines with no fuel to reach.
  const asm = Assembly.fromDesign(design);
  const byIndex = new Map(asm.parts.map((p, k) => [p.index, k]));
  parts.forEach((p, i) => {
    if (!isDecoupler(p.part)) return;
    const k = byIndex.get(i)!;
    const dropped = asm.hanging(k).map((m) => asm.parts[m]);
    if (dropped.length === asm.parts.length) return;
    if (dropped.some((d) => d.def.kind === 'engine' && d.stage > stageOf(i))) out.push(`Stage ${stageOf(i)} drops an engine before it fires`);
  });
  const fuelled = new Set(asm.parts.filter((p) => p.def.fuel > 0).map((p) => p.group));
  const dry = new Set(asm.parts.filter((p) => p.def.kind === 'engine' && !fuelled.has(p.group)).map((p) => p.stage));
  for (const n of [...dry].sort((a, b) => a - b)) out.push(`Stage ${n}: an engine has no fuel tank to burn from`);
  const twr = readouts(design, gravity).twr;
  if (twr < 1) out.push(`Too heavy to lift off from Earth (thrust-to-weight ${twr.toFixed(2)})`);
  return [...new Set(out)];
}
