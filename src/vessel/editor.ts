// The rocket editor's model (design/systems/vehicle-assembly.md, "The rocket editor"): a design
// being built, where parts can attach, adding, moving and removing parts (with their mirror
// twins), swapping sizes, staging by hand, and undo / redo. Browser-free (decision 0007): the
// screen (src/ui/editorScreen.ts) only draws it and turns touches into calls here, so all of
// this is tested in Node.
//
// Parts have ids that stay the same while the design is edited (their place in the list changes
// as the tree is re-rooted). Python comparison: `EditorPart` is like a small dataclass, and the
// undo stack holds JSON snapshots, like `copy.deepcopy` of the state.

import { SURFACE_GRAVITY } from '../config';
import { DEFAULT_PAINT, layout, type AttachAt, type DesignPart, type Paint, type PlacedPart, type RocketDesign } from './design';
import { part, PARTS, type PartDef } from './parts';
import { autoStage, compactStages, isStaged, readouts, stageSummaries, stagingWarnings, type DesignReadouts, type StageSummary } from './staging';

export interface EditorPart {
  id: number;
  part: string;
  /** Id of the part it attaches to; null for the first part. */
  parent: number | null;
  at: AttachAt | null;
  along: number;
  stage: number;
  /** Id of its mirror twin, if it was placed with symmetry. */
  twin: number | null;
}

/** Where a part (and what hangs off it) would attach. */
export interface Placement {
  parent: number;
  at: AttachAt;
  along: number;
}

/** A placement and where it would put the part, for drawing the ghost while dragging. */
export interface Snap extends Placement {
  /** The attach point, design coordinates (m). */
  a: number;
  b: number;
  /** The mirror twin's placement too, if symmetry is on and there is room. */
  twin: Placement | null;
}

/** A place a dragged part could go, for the screen to light up: a point (b0 = b1) or a stretch of a part's side. */
export interface Glow {
  a: number;
  b0: number;
  b1: number;
}

/** A part picked up off the rocket (with everything hanging off it), while it is dragged. */
export interface Held {
  parts: EditorPart[];
  /** Id of the part the rest hang off. */
  root: number;
}

interface Snapshot {
  name: string;
  paint: Paint;
  manual: boolean;
  parts: EditorPart[];
  nextId: number;
}

const flip = (at: AttachAt): AttachAt => ({ below: 'above', above: 'below', left: 'right', right: 'left' })[at] as AttachAt;
/** Side parts snap to positions this far apart along their parent (m). */
const ALONG_GRID = 0.25;
const MAX_UNDO = 100;

export class DesignEditor {
  name: string;
  paint: Paint;
  /** True once the player changes the staging by hand: then new parts don't reorder it. */
  manual: boolean;
  /** Symmetry: side parts (and what hangs off them) are placed in pairs. */
  mirror = true;
  parts: EditorPart[] = [];
  private nextId = 1;
  private readonly undoStack: string[] = [];
  private readonly redoStack: string[] = [];
  /** Called after every change (the screen redraws, the library saves). */
  onChange: () => void = () => undefined;

  constructor(design?: RocketDesign) {
    this.name = design?.name ?? 'New rocket';
    this.paint = { ...(design?.paint ?? DEFAULT_PAINT) };
    this.manual = design?.manualStaging ?? false;
    if (design) {
      this.parts = design.parts.map((d, i) => ({
        id: i + 1,
        part: d.part,
        parent: d.parent === undefined ? null : d.parent + 1,
        at: d.parent === undefined ? null : (d.at ?? 'below'),
        along: d.along ?? 0,
        stage: d.stage ?? 0,
        twin: d.twin === undefined ? null : d.twin + 1,
      }));
      this.nextId = this.parts.length + 1;
    }
  }

  /** A copy with the same ids (for previews while dragging): changes to it don't touch this one. */
  clone(): DesignEditor {
    const c = new DesignEditor();
    c.name = this.name;
    c.paint = { ...this.paint };
    c.manual = this.manual;
    c.mirror = this.mirror;
    c.parts = this.parts.map((p) => ({ ...p }));
    c.nextId = this.nextId;
    return c;
  }

  // ---- Reading the design ----

  get empty(): boolean {
    return this.parts.length === 0;
  }

  private byId(id: number): EditorPart | undefined {
    return this.parts.find((p) => p.id === id);
  }

  private childrenOf(id: number, list = this.parts): EditorPart[] {
    return list.filter((p) => p.parent === id);
  }

  /** The part and everything hanging off it (ids). */
  subtree(id: number, list = this.parts): number[] {
    const out = [id];
    for (let i = 0; i < out.length; i++) for (const c of this.childrenOf(out[i], list)) out.push(c.id);
    return out;
  }

  /**
   * The design as the game uses it. The tree is re-rooted at the command part (the topmost
   * capsule or probe core) when the path to it is all stack joins, because staging drops what
   * hangs off a decoupler: the crew must be on the side that stays. Parts come parents first.
   */
  toDesign(): RocketDesign {
    const parts = this.rooted();
    const order: EditorPart[] = [];
    const root = parts.find((p) => p.parent === null);
    if (root) {
      const todo = [root];
      while (todo.length) {
        const p = todo.shift()!;
        order.push(p);
        todo.push(...parts.filter((c) => c.parent === p.id));
      }
    }
    const index = new Map(order.map((p, i) => [p.id, i]));
    const out: DesignPart[] = order.map((p) => {
      const d: DesignPart = { part: p.part };
      if (p.parent !== null) {
        d.parent = index.get(p.parent);
        d.at = p.at ?? 'below';
        if (p.along) d.along = p.along;
      }
      if (isStaged(part(p.part).kind)) d.stage = p.stage;
      if (p.twin !== null && index.has(p.twin)) d.twin = index.get(p.twin);
      return d;
    });
    const design: RocketDesign = { name: this.name, parts: out, paint: { ...this.paint } };
    if (this.manual) design.manualStaging = true;
    return design;
  }

  /** Ids in the order toDesign() lists them, so a laid-out part's index finds its id. */
  idsInOrder(): number[] {
    const parts = this.rooted();
    const order: number[] = [];
    const root = parts.find((p) => p.parent === null);
    if (!root) return order;
    const todo = [root];
    while (todo.length) {
      const p = todo.shift()!;
      order.push(p.id);
      todo.push(...parts.filter((c) => c.parent === p.id));
    }
    return order;
  }

  /** A copy of the parts with the command part as the root, where that can be done. */
  private rooted(): EditorPart[] {
    const parts = this.parts.map((p) => ({ ...p }));
    const byId = new Map(parts.map((p) => [p.id, p]));
    const commands = parts.filter((p) => ['capsule', 'probe'].includes(part(p.part).kind));
    if (!commands.length) return parts;
    // The topmost command part (by layout), so a capsule above a probe core flies it.
    const placed = this.placedById();
    commands.sort((p, q) => (placed.get(q.id)?.b1 ?? 0) - (placed.get(p.id)?.b1 ?? 0));
    const c = commands[0];
    const path: EditorPart[] = [];
    for (let p: EditorPart | undefined = c; p; p = p.parent === null ? undefined : byId.get(p.parent)) path.push(p);
    if (path.slice(0, -1).some((p) => p.at === 'left' || p.at === 'right')) return parts;
    // Reverse each join on the path: the child becomes the parent.
    for (let i = path.length - 1; i > 0; i--) {
      const child = path[i - 1];
      const parent = path[i];
      parent.parent = child.id;
      parent.at = flip(child.at!);
      parent.along = 0;
    }
    c.parent = null;
    c.at = null;
    c.along = 0;
    return parts;
  }

  /** Every part laid out (design coordinates), by id. */
  placedById(list = this.parts): Map<number, PlacedPart> {
    const out = new Map<number, PlacedPart>();
    if (!list.length) return out;
    const order: EditorPart[] = [];
    const root = list.find((p) => p.parent === null);
    if (!root) return out;
    const todo = [root];
    while (todo.length) {
      const p = todo.shift()!;
      order.push(p);
      todo.push(...list.filter((c) => c.parent === p.id));
    }
    const index = new Map(order.map((p, i) => [p.id, i]));
    const design: RocketDesign = {
      name: '',
      parts: order.map((p) => ({ part: p.part, parent: p.parent === null ? undefined : index.get(p.parent), at: p.at ?? undefined, along: p.along })),
    };
    layout(design).forEach((pl, i) => out.set(order[i].id, pl));
    return out;
  }

  readouts(): DesignReadouts {
    return readouts(this.toDesign(), SURFACE_GRAVITY);
  }

  /** The stages in firing order, with the ids of the parts in each. */
  stages(): (StageSummary & { ids: number[] })[] {
    const ids = this.idsInOrder();
    return stageSummaries(this.toDesign(), SURFACE_GRAVITY).map((s) => ({ ...s, ids: s.parts.map((i) => ids[i]) }));
  }

  warnings(): string[] {
    return stagingWarnings(this.toDesign(), SURFACE_GRAVITY);
  }

  // ---- Where parts can attach ----

  /** True if the part's top (or bottom) already has something on it. */
  private used(p: EditorPart, end: 'top' | 'bottom', list: EditorPart[]): boolean {
    const own = end === 'top' ? 'below' : 'above';
    if (p.at === own) return true;
    const child = end === 'top' ? 'above' : 'below';
    return list.some((c) => c.parent === p.id && c.at === child);
  }

  /**
   * The closest place for a part `def` whose middle is dragged to point (a, b) (design
   * coordinates, m), within `reach` metres of the joint it would use; null if none. `held` is a
   * group being moved: its own parts aren't places, and the joint it attaches by must be free on
   * it. Every place that fits is added to `glows` if given (a point, or a stretch of a part's side),
   * for the screen to light up.
   */
  snap(def: PartDef, a: number, b: number, reach: number, held?: Held, glows?: Glow[]): Snap | null {
    const list = this.parts;
    const placed = this.placedById();
    const heldRoot = held?.parts.find((p) => p.id === held.root);
    const half = def.length / 2;
    let best: Snap | null = null;
    let bestD = reach;
    const consider = (s: Omit<Snap, 'twin'>, d: number, glow: Glow): void => {
      if (!this.fits(def, s, held)) return;
      glows?.push(glow);
      if (d >= bestD) return;
      bestD = d;
      best = { ...s, twin: null };
    };
    for (const p of list) {
      const pl = placed.get(p.id);
      if (!pl) continue;
      const pd = part(p.part);
      if (pd.stack && def.stack) {
        // Stack joints: on top (by the new part's bottom) and underneath (by its top).
        const freeOnHeld = (end: 'top' | 'bottom'): boolean => !heldRoot || !this.used({ ...heldRoot, at: null }, end, held!.parts);
        if (pd.attachTop && def.attachBottom && !this.used(p, 'top', list) && freeOnHeld('bottom')) {
          const at = { a: pl.a, b0: pl.b1, b1: pl.b1 };
          consider({ parent: p.id, at: 'above', along: 0, a: pl.a, b: pl.b1 }, Math.hypot(a - pl.a, b - half - pl.b1), at);
        }
        if (pd.attachBottom && def.attachTop && !this.used(p, 'bottom', list) && freeOnHeld('top')) {
          const at = { a: pl.a, b0: pl.b0, b1: pl.b0 };
          consider({ parent: p.id, at: 'below', along: 0, a: pl.a, b: pl.b0 }, Math.hypot(a - pl.a, b + half - pl.b0), at);
        }
      }
      if (pd.stack && !def.stack && def.attachSide) {
        // Anywhere along either side of a stack part, in steps of ALONG_GRID.
        const len = pl.b1 - pl.b0;
        for (const s of [-1, 1] as const) {
          const edge = pl.a + s * Math.max(pl.a1 - pl.a, pl.a - pl.a0);
          const mid = Math.min(pl.b1, Math.max(pl.b0, b));
          const b0 = Math.round((mid - half - pl.b0) / ALONG_GRID) * ALONG_GRID + pl.b0;
          const along = len > 0 ? (b0 - pl.b0) / len : 0;
          const d = Math.hypot(a - (edge + s * def.reach * 0.5), b - mid);
          consider({ parent: p.id, at: s < 0 ? 'left' : 'right', along, a: edge, b: b0 + half }, d, { a: edge, b0: pl.b0, b1: pl.b1 });
        }
      }
      if (pd.kind === 'sideDecoupler' && def.stack && pl.side !== 0) {
        // A booster: a stack part centred on a side decoupler's outer face.
        const at: AttachAt = pl.side < 0 ? 'left' : 'right';
        const edge = pl.side < 0 ? pl.a0 : pl.a1;
        const r = Math.max(def.diameterBottom, def.diameterTop) / 2;
        const mid = (pl.b0 + pl.b1) / 2;
        consider({ parent: p.id, at, along: 0, a: edge, b: mid }, Math.hypot(a - (edge + pl.side * r), b - mid), { a: edge, b0: mid, b1: mid });
      }
    }
    if (!best) return null;
    const found: Snap = best;
    if (this.mirror) found.twin = this.mirrorOf(def, found, held);
    return found;
  }

  /** The mirror image of a placement, if there is one and it fits; null on the main axis. */
  private mirrorOf(def: PartDef, s: Placement, held?: Held): Placement | null {
    const p = this.byId(s.parent);
    if (!p) return null;
    const pl = this.placedById().get(p.id);
    if (!pl) return null;
    let m: Placement | null = null;
    if (s.at === 'left' || s.at === 'right') {
      // Beside a part on the main axis: the other side of the same part. Beside a part with a
      // twin: the same side of that twin, mirrored.
      if (Math.abs(pl.a) < 1e-6 && pl.side === 0 && part(p.part).kind !== 'sideDecoupler') m = { parent: p.id, at: flip(s.at), along: s.along };
      else if (p.twin !== null) m = { parent: p.twin, at: flip(s.at), along: s.along };
    } else if (p.twin !== null) {
      m = { parent: p.twin, at: s.at, along: 0 };
    }
    if (!m) return null;
    const twinHeld = held ? this.mirrored(held) : undefined;
    return this.fits(def, m, twinHeld) ? m : null;
  }

  /** True if a part placed there wouldn't overlap another part beside the same parent, or take a used joint. */
  private fits(def: PartDef, s: Placement, held?: Held): boolean {
    const p = this.byId(s.parent);
    if (!p) return false;
    if (held?.parts.some((h) => h.id === p.id)) return false;
    if (s.at === 'above' && this.used(p, 'top', this.parts)) return false;
    if (s.at === 'below' && this.used(p, 'bottom', this.parts)) return false;
    if (s.at === 'left' || s.at === 'right') {
      if (def.stack && this.parts.some((c) => c.parent === p.id)) return false;
      // The box it would take must not overlap any part but its parent's (by more than a hair).
      const placed = this.placedById();
      const pl = placed.get(p.id)!;
      const side = s.at === 'left' ? -1 : 1;
      let a0: number;
      let a1: number;
      let b0: number;
      if (def.stack) {
        const edge = side < 0 ? pl.a0 : pl.a1;
        const w = Math.max(def.diameterBottom, def.diameterTop);
        [a0, a1] = side < 0 ? [edge - w, edge] : [edge, edge + w];
        b0 = (pl.b0 + pl.b1) / 2 - def.length / 2;
      } else {
        const edge = pl.a + side * Math.max(pl.a1 - pl.a, pl.a - pl.a0);
        [a0, a1] = side < 0 ? [edge - def.reach, edge] : [edge, edge + def.reach];
        b0 = pl.b0 + s.along * (pl.b1 - pl.b0);
      }
      const b1 = b0 + def.length;
      const gap = 0.05;
      for (const [id, q] of placed) {
        if (id === p.id) continue;
        if (a0 < q.a1 - gap && q.a0 < a1 - gap && b0 < q.b1 - gap && q.b0 < b1 - gap) return false;
      }
    }
    return true;
  }

  // ---- Changing the design ----

  private snapshot(): string {
    const s: Snapshot = { name: this.name, paint: this.paint, manual: this.manual, parts: this.parts, nextId: this.nextId };
    return JSON.stringify(s);
  }

  private restore(json: string): void {
    const s = JSON.parse(json) as Snapshot;
    this.name = s.name;
    this.paint = s.paint;
    this.manual = s.manual;
    this.parts = s.parts;
    this.nextId = s.nextId;
  }

  /** Remember the state before a change, for undo. */
  private begin(): void {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  private changed(): void {
    this.restage();
    this.onChange();
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): void {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
    this.onChange();
  }

  redo(): void {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
    this.onChange();
  }

  /** Staging after a change: the automatic order, or (by hand) new parts in a stage of their own. */
  private restage(): void {
    if (!this.manual) {
      const design = autoStage(this.toDesign());
      const ids = this.idsInOrder();
      design.parts.forEach((d, i) => {
        const p = this.byId(ids[i]);
        if (p) p.stage = d.stage ?? 0;
      });
      return;
    }
    const list = this.parts.map((p) => ({ part: p.part, stage: p.stage }));
    compactStages(list);
    list.forEach((d, i) => (this.parts[i].stage = d.stage ?? 0));
  }

  /** Put the first part down on an empty design. */
  start(partId: string): void {
    if (!this.empty) return;
    this.begin();
    this.parts = [{ id: this.nextId++, part: partId, parent: null, at: null, along: 0, stage: 0, twin: null }];
    this.changed();
  }

  /** The stage a new part acts in when staging is by hand: a new stage, fired last. */
  private newStage(): number {
    return Math.max(0, ...this.parts.map((p) => p.stage)) + 1;
  }

  /** Add a new part where a snap says (and its twin). Returns its id. */
  add(partId: string, s: Snap): number {
    this.begin();
    const stage = this.newStage();
    const id = this.nextId++;
    const p: EditorPart = { id, part: partId, parent: s.parent, at: s.at, along: s.along, stage, twin: null };
    this.parts.push(p);
    if (s.twin) {
      const t: EditorPart = { id: this.nextId++, part: partId, parent: s.twin.parent, at: s.twin.at, along: s.twin.along, stage, twin: id };
      p.twin = t.id;
      this.parts.push(t);
    }
    this.changed();
    return id;
  }

  /**
   * Pick a part up off the rocket, with everything hanging off it (long-press): they leave the
   * design until dropped. Its twin's group is taken away too (and comes back mirrored when the
   * group is dropped with symmetry on). The first part can't be picked up while others hang off it.
   */
  pickUp(id: number): Held | null {
    const p = this.byId(id);
    if (!p || (p.parent === null && this.parts.length > 1)) return null;
    this.begin();
    const own = new Set(this.subtree(id));
    const ids = new Set(own);
    if (p.twin !== null && this.byId(p.twin) && !ids.has(p.twin)) for (const t of this.subtree(p.twin)) ids.add(t);
    const group = this.parts.filter((q) => own.has(q.id)).map((q) => ({ ...q }));
    this.parts = this.parts.filter((q) => !ids.has(q.id));
    // Twins left behind (the group's twins outside it) lose their link.
    for (const q of this.parts) if (q.twin !== null && ids.has(q.twin)) q.twin = null;
    for (const q of group) if (q.twin !== null && !group.some((g) => g.id === q.twin)) q.twin = null;
    const root = group.find((q) => q.id === id)!;
    root.parent = null;
    root.at = null;
    this.changed();
    return { parts: group, root: id };
  }

  /** A held group as its mirror image (sides swapped), with new ids. */
  private mirrored(held: Held): Held {
    const ids = new Map(held.parts.map((p) => [p.id, this.nextId + held.parts.indexOf(p)]));
    const parts = held.parts.map((p) => ({
      ...p,
      id: ids.get(p.id)!,
      parent: p.parent === null ? null : (ids.get(p.parent) ?? null),
      at: p.at === 'left' || p.at === 'right' ? flip(p.at) : p.at,
      twin: null,
    }));
    return { parts, root: ids.get(held.root)! };
  }

  /** Put a held group down where a snap says (and its mirror image at the snap's twin). */
  drop(held: Held, s: Snap): void {
    const group = held.parts.map((p) => ({ ...p }));
    const root = group.find((p) => p.id === held.root)!;
    root.parent = s.parent;
    root.at = s.at;
    root.along = s.along;
    this.parts.push(...group);
    if (s.twin) {
      const m = this.mirrored({ parts: group, root: held.root });
      this.nextId += m.parts.length;
      const mroot = m.parts.find((p) => p.id === m.root)!;
      mroot.parent = s.twin.parent;
      mroot.at = s.twin.at;
      mroot.along = s.twin.along;
      group.forEach((p, i) => {
        p.twin = m.parts[i].id;
        m.parts[i].twin = p.id;
      });
      this.parts.push(...m.parts);
    }
    this.changed();
  }

  /** A held group put back nowhere: it is removed (dropped on the part tray). The pick-up stays undoable. */
  discard(): void {
    this.changed();
  }

  /** Swap a part (and its twin) for another of the same size and kind, e.g. a short tank for a long one. */
  swap(id: number, partId: string): void {
    const p = this.byId(id);
    if (!p || p.part === partId) return;
    this.begin();
    p.part = partId;
    const t = p.twin === null ? undefined : this.byId(p.twin);
    if (t) t.part = partId;
    this.changed();
  }

  /** Parts that can stand in for this one: the same tray tab and size (vehicle-assembly.md, the info card's size swap). */
  variants(id: number): PartDef[] {
    const p = this.byId(id);
    if (!p) return [];
    const def = part(p.part);
    return (PARTS_BY_CATEGORY.get(def.category) ?? []).filter(
      (d) => d.stack === def.stack && d.diameterBottom === def.diameterBottom && d.diameterTop === def.diameterTop && d.kind !== 'capsule' && (def.stack || d.kind === def.kind),
    );
  }

  /** Move a part (and its twin) to another stage; `stage` past the last makes a new one. Staging is by hand from then on. */
  setStage(id: number, stage: number): void {
    const p = this.byId(id);
    if (!p || !isStaged(part(p.part).kind)) return;
    this.begin();
    this.manual = true;
    p.stage = stage;
    const t = p.twin === null ? undefined : this.byId(p.twin);
    if (t) t.stage = stage;
    this.changed();
  }

  /** Swap two stages' places in the firing order. Staging is by hand from then on. */
  swapStages(a: number, b: number): void {
    this.begin();
    this.manual = true;
    for (const p of this.parts) {
      if (!isStaged(part(p.part).kind)) continue;
      if (p.stage === a) p.stage = b;
      else if (p.stage === b) p.stage = a;
    }
    this.changed();
  }

  /** Back to the automatic staging order. */
  autoStaging(): void {
    this.begin();
    this.manual = false;
    this.changed();
  }

  rename(name: string): void {
    const n = name.trim().slice(0, 40);
    if (!n || n === this.name) return;
    this.begin();
    this.name = n;
    this.onChange();
  }

  setPaint(paint: Partial<Paint>): void {
    this.begin();
    this.paint = { ...this.paint, ...paint };
    this.onChange();
  }

  /** The id of the part under a point (design coordinates), the frontmost (stack over side), or null. */
  partAt(a: number, b: number, margin = 0): number | null {
    let hit: number | null = null;
    for (const [id, pl] of this.placedById()) {
      if (a < pl.a0 - margin || a > pl.a1 + margin || b < pl.b0 - margin || b > pl.b1 + margin) continue;
      if (hit === null || pl.def.stack) hit = id;
    }
    return hit;
  }
}

/** Parts by tray tab. */
const PARTS_BY_CATEGORY = new Map<string, PartDef[]>();
for (const d of Object.values(PARTS)) {
  const list = PARTS_BY_CATEGORY.get(d.category) ?? [];
  list.push(d);
  PARTS_BY_CATEGORY.set(d.category, list);
}

/** The tray's tabs, in order, with the parts.csv category each shows. */
export const TRAY_TABS: readonly { label: string; category: string }[] = [
  { label: 'Control', category: 'control' },
  { label: 'Tanks', category: 'tank' },
  { label: 'Engines', category: 'engine' },
  { label: 'Structure', category: 'structure' },
  { label: 'Side', category: 'side' },
];

/** The parts under one tray tab, in parts.csv order. */
export function trayParts(category: string): PartDef[] {
  return PARTS_BY_CATEGORY.get(category) ?? [];
}
