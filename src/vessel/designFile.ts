// The design library's format (design/foundations/persistence.md, "The design library"): rocket
// designs kept outside the save slots, shared by all of them, with a format version of their own.
// Browser-free: checking and upgrading a design runs in Node for the tests. Where the library is
// stored is src/platform/saveStore.ts.

import { layout, type DesignPart, type RocketDesign } from './design';
import { PARTS } from './parts';

/** The design format this version of the game writes. Bump it with an upgrade in DESIGN_UPGRADES. */
export const DESIGN_VERSION = 1;

/** One design in the library. */
export interface DesignRecord {
  id: string;
  /** Real time (ms since 1970) it was last changed: the library lists the newest first. */
  saved: number;
  version: number;
  design: RocketDesign;
}

/** A design exported as a file. */
export interface DesignFile {
  kind: 'astrofarmer-design';
  version: number;
  design: RocketDesign;
}

/** Upgrades from each old design format to the next (none yet: version 1 is the only one). */
export const DESIGN_UPGRADES: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};

/**
 * Check a design read from storage or a file, upgrading it first: every part must exist, and the
 * parts must lay out (each attached to one before it). Throws with a plain message if not.
 */
export function readDesign(raw: unknown, version: number): RocketDesign {
  if (version > DESIGN_VERSION) throw new Error(`This design is from a newer version of the game (format ${version})`);
  let d = raw as Record<string, unknown>;
  for (let v = version; v < DESIGN_VERSION; v++) {
    const up = DESIGN_UPGRADES[v];
    if (!up) throw new Error(`No upgrade from design format ${v}`);
    d = up(d);
  }
  if (typeof d !== 'object' || d === null || typeof d.name !== 'string' || !Array.isArray(d.parts)) throw new Error('Not a rocket design');
  const design = d as unknown as RocketDesign;
  for (const p of design.parts as DesignPart[]) if (!PARTS[p.part]) throw new Error(`Unknown part "${String(p.part)}"`);
  if (!design.parts.length) throw new Error('The design has no parts');
  layout(design);
  return design;
}

/** A design as a file for Export. */
export function designFile(design: RocketDesign): DesignFile {
  return { kind: 'astrofarmer-design', version: DESIGN_VERSION, design };
}

/** A design from an imported file. Throws if it isn't one. */
export function readDesignFile(raw: unknown): RocketDesign {
  const f = raw as Partial<DesignFile> | null;
  if (!f || f.kind !== 'astrofarmer-design' || typeof f.version !== 'number') throw new Error('Not a rocket design file');
  return readDesign(f.design, f.version);
}

/** "Moon rocket 2": a name not in `taken`, from `base`. */
export function freeDesignName(base: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(base)) return base;
  const stem = base.replace(/ \d+$/, '');
  for (let n = 2; ; n++) if (!names.has(`${stem} ${n}`)) return `${stem} ${n}`;
}
