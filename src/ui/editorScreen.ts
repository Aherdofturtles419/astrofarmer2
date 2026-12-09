// The rocket editor's screen (design/systems/vehicle-assembly.md, "The rocket editor"): top bar,
// readouts, the rocket on its own canvas (drag to pan, pinch to zoom), the part tray and the
// staging panel. All the rules live in the browser-free model (src/vessel/editor.ts); this file
// draws it and turns touches into calls on it.
//
// Touches: drag a tray card onto the rocket to add a part (it snaps when close; valid places
// glow). Long-press a part to pick it up with everything hanging off it; drop it on another place,
// or back on the tray to remove it. Tap a part for its info card.

import { SURFACE_GRAVITY } from '../config';
import { drawDesignParts } from '../render/rocketDraw';
import { Assembly } from '../vessel/assembly';
import { ACCENT_PAINTS, BODY_PAINTS, layout, type PlacedPart, type RocketDesign } from '../vessel/design';
import { DesignEditor, TRAY_TABS, trayParts, type Glow, type Held, type Snap } from '../vessel/editor';
import { part, type PartDef } from '../vessel/parts';

export interface EditorScreenActions {
  /** Roll the design out to the pad. */
  launch(design: RocketDesign): void;
  /** The back button: the design library. */
  library(): void;
}

/** How long a finger must stay on a part to pick it up (s). */
const LONG_PRESS = 0.4;
/** A part snaps to a place this close to its joint (CSS pixels). */
const SNAP_PX = 44;
/** The part being dragged is drawn this far above the finger, so the thumb doesn't hide it (CSS px). */
const LIFT_PX = 46;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** "1,736 m/s", "116.5 t", "31 s". */
const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');
const tonnes = (kg: number): string => `${(kg / 1000).toFixed(kg < 10000 ? 2 : 1)} t`;
const seconds = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)} m ${Math.round(s % 60)} s` : `${Math.round(s)} s`);

/** A part laid out on its own, as the tray card and the floating ghost draw it. */
function alone(def: PartDef): PlacedPart[] {
  if (def.stack) return layout({ name: '', parts: [{ part: def.id }] });
  // A side part on its own, sticking out to the right of a = 0.
  return [{ index: 0, def, parent: -1, at: 'right', side: 1, a: 0, b0: 0, b1: def.length, a0: 0, a1: def.reach, stage: 0 }];
}

/** Draw parts into a small canvas, fitted (tray cards and the library's pictures). */
export function drawThumbnail(canvas: HTMLCanvasElement, parts: readonly PlacedPart[], paint: RocketDesign['paint'], pad = 4): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || canvas.width;
  const h = canvas.clientHeight || canvas.height;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!parts.length) return;
  const a0 = Math.min(...parts.map((p) => p.a0));
  const a1 = Math.max(...parts.map((p) => p.a1));
  const b0 = Math.min(...parts.map((p) => p.b0));
  const b1 = Math.max(...parts.map((p) => p.b1));
  const z = Math.min((w - 2 * pad) / Math.max(a1 - a0, 0.5), (h - 2 * pad) / Math.max(b1 - b0, 0.5));
  ctx.setTransform(z * dpr, 0, 0, -z * dpr, (w / 2 - ((a0 + a1) / 2) * z) * dpr, (h / 2 + ((b0 + b1) / 2) * z) * dpr);
  drawDesignParts(ctx, parts, paint ?? { body: '#ececE9', accent: '#d64e2a' });
}

type Drag =
  | { kind: 'new'; def: PartDef; pointer: number; x: number; y: number; snap: Snap | null; glows: Glow[] }
  | { kind: 'held'; def: PartDef; held: Held; pointer: number; x: number; y: number; snap: Snap | null; glows: Glow[] };

export class EditorScreen {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly actions: EditorScreenActions;
  private ed: DesignEditor = new DesignEditor();
  private readonly nameEl: HTMLButtonElement;
  private readonly readEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly infoEl: HTMLElement;
  private readonly paintEl: HTMLElement;
  private readonly askEl: HTMLElement;
  private readonly stagingEl: HTMLElement;
  private readonly trayEl: HTMLElement;
  private readonly cardsEl: HTMLElement;
  private readonly undoEl: HTMLButtonElement;
  private readonly redoEl: HTMLButtonElement;
  private readonly mirrorEl: HTMLButtonElement;
  private readonly overlayEl: HTMLButtonElement;
  private readonly paintBtn: HTMLButtonElement;
  private tab = 'control';
  private stagingOpen = false;
  /** The staging panel's picked part (tap a part, then a stage to move it there). */
  private picked: number | null = null;
  /** The part whose info card is showing. */
  private selected: number | null = null;
  private overlay = false;
  /** View: the design point at the canvas's middle, and pixels per metre. */
  private camA = 0;
  private camB = 10;
  private zoom = 12;
  private width = 360;
  private height = 400;
  private drag: Drag | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pan: { id: number; x: number; y: number; moved: boolean; time: number; part: number | null } | null = null;
  private pinch = 0;
  private pressTimer = 0;
  private dirty = true;
  /** The player has panned or zoomed: stop re-fitting the view to the rocket after each change. */
  private userView = false;

  constructor(actions: EditorScreenActions) {
    this.actions = actions;
    const root = document.getElementById('editor');
    if (!root) throw new Error('Missing element #editor');
    this.root = root;

    const top = el('div', 'ed-top');
    this.nameEl = button('', () => this.rename(), 'ed-name');
    this.paintBtn = button('', () => this.togglePaint(), 'ed-paint-btn');
    this.paintBtn.setAttribute('aria-label', 'Paint');
    this.mirrorEl = button('⇋', () => {
      this.ed.mirror = !this.ed.mirror;
      this.refresh();
    });
    this.mirrorEl.setAttribute('aria-label', 'Mirror symmetry');
    this.undoEl = button('↶', () => this.ed.undo());
    this.undoEl.setAttribute('aria-label', 'Undo');
    this.redoEl = button('↷', () => this.ed.redo());
    this.redoEl.setAttribute('aria-label', 'Redo');
    this.overlayEl = button('⊕', () => {
      this.overlay = !this.overlay;
      this.refresh();
    });
    this.overlayEl.setAttribute('aria-label', 'Centre of mass and thrust');
    const back = button('◀', () => this.actions.library(), 'ed-back');
    back.setAttribute('aria-label', 'Design library');
    top.append(back, this.paintBtn, this.mirrorEl, this.undoEl, this.redoEl, this.overlayEl, el('span', 'gap'), button('LAUNCH', () => this.launch(), 'ed-launch'));
    // The name has a line of its own (tap to rename), with the readouts under it.
    this.readEl = el('div', 'ed-read');

    const wrap = el('div', 'ed-canvas');
    this.canvas = el('canvas');
    this.ctx = this.canvas.getContext('2d')!;
    this.hintEl = el('div', 'ed-hint');
    this.infoEl = el('div', 'ed-info hidden');
    this.paintEl = el('div', 'ed-paint hidden');
    this.askEl = el('div', 'ed-ask hidden');
    wrap.append(this.canvas, this.hintEl, this.infoEl, this.paintEl, this.askEl);

    this.stagingEl = el('div', 'ed-staging');
    this.trayEl = el('div', 'ed-tray');
    const tabs = el('div', 'ed-tabs');
    for (const t of TRAY_TABS) {
      const b = button(t.label, () => {
        this.tab = t.category;
        this.buildTray();
      });
      b.dataset.category = t.category;
      tabs.append(b);
    }
    this.cardsEl = el('div', 'ed-cards');
    this.trayEl.append(tabs, this.cardsEl);
    root.replaceChildren(top, this.nameEl, this.readEl, wrap, this.stagingEl, this.trayEl);

    this.setupCanvas();
    window.addEventListener('resize', () => this.refresh());
    const loop = (): void => {
      requestAnimationFrame(loop);
      if (this.open) this.tick();
    };
    requestAnimationFrame(loop);
  }

  get open(): boolean {
    return !this.root.classList.contains('hidden');
  }

  get editor(): DesignEditor {
    return this.ed;
  }

  /** Show the editor with a design. */
  show(ed: DesignEditor): void {
    this.ed = ed;
    const was = ed.onChange;
    ed.onChange = () => {
      was();
      this.refresh();
    };
    this.selected = null;
    this.picked = null;
    this.userView = false;
    this.root.classList.remove('hidden');
    this.askEl.classList.add('hidden');
    this.paintEl.classList.add('hidden');
    this.buildTray();
    this.refresh();
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.drag = null;
  }

  /** Ask a question over the editor (e.g. the pad is taken): `yes` runs if the player agrees. */
  ask(text: string, yesLabel: string, yes: () => void): void {
    const p = el('p', '', text);
    const row = el('div', 'row');
    row.append(
      button(yesLabel, () => {
        this.askEl.classList.add('hidden');
        yes();
      }),
      button('CANCEL', () => this.askEl.classList.add('hidden')),
    );
    this.askEl.replaceChildren(p, row);
    this.askEl.classList.remove('hidden');
  }

  /** Debug and screenshots: where design point (a, b) is on the page (client pixels). */
  screenOf(a: number, b: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const k = (r.width || 1) / (this.canvas.clientWidth || 1);
    return [r.left + (this.width / 2 + (a - this.camA) * this.zoom) * k, r.top + (this.height / 2 - (b - this.camB) * this.zoom) * k];
  }

  /** Debug and screenshots: open or close the staging panel, and the centre-of-mass overlay. */
  debugPanels(staging: boolean, overlay: boolean): void {
    this.stagingOpen = staging;
    this.overlay = overlay;
    this.refresh();
  }

  private launch(): void {
    if (this.ed.empty) return;
    this.actions.launch(this.ed.toDesign());
  }

  private rename(): void {
    const name = window.prompt('Name this design', this.ed.name);
    if (name) this.ed.rename(name);
  }

  private togglePaint(): void {
    const open = this.paintEl.classList.contains('hidden');
    this.paintEl.classList.toggle('hidden', !open);
    if (!open) return;
    const row = (label: string, colours: readonly string[], key: 'body' | 'accent'): HTMLElement => {
      const r = el('div', 'row');
      r.append(el('span', 'k', label));
      for (const c of colours) {
        const b = button('', () => {
          this.ed.setPaint({ [key]: c });
          this.togglePaint();
          this.togglePaint();
        }, this.ed.paint[key] === c ? 'swatch on' : 'swatch');
        b.style.background = c;
        b.setAttribute('aria-label', `${label} ${c}`);
        r.append(b);
      }
      return r;
    };
    this.paintEl.replaceChildren(row('BODY', BODY_PAINTS, 'body'), row('ACCENT', ACCENT_PAINTS, 'accent'));
  }

  // ---- The tray ----

  private buildTray(): void {
    for (const b of this.trayEl.querySelectorAll<HTMLButtonElement>('.ed-tabs button')) b.classList.toggle('on', b.dataset.category === this.tab);
    const cards = trayParts(this.tab).map((def) => {
      const card = el('div', 'ed-card');
      const c = el('canvas');
      card.append(c, el('div', 'label', def.name.replace(/^(Fuel tank|Launch engine|Vacuum engine|Stack decoupler|Nose cone|Adapter), /, '$1\n')));
      card.addEventListener('pointerdown', (e) => this.startNew(def, e));
      return { card, c, def };
    });
    this.cardsEl.replaceChildren(...cards.map((x) => x.card));
    // Draw once they have their size on the page.
    requestAnimationFrame(() => {
      for (const { c, def } of cards) drawThumbnail(c, alone(def), this.ed.paint);
    });
  }

  // ---- Touches ----

  /** CSS pixels from the canvas's top left. */
  private local(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const k = this.canvas.clientWidth / (r.width || 1);
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  }

  private toDesign(x: number, y: number): [number, number] {
    return [this.camA + (x - this.width / 2) / this.zoom, this.camB - (y - this.height / 2) / this.zoom];
  }

  private overTray(e: PointerEvent): boolean {
    const r = this.trayEl.getBoundingClientRect();
    return e.clientY >= r.top && e.clientX >= r.left && e.clientX <= r.right;
  }

  private startNew(def: PartDef, e: PointerEvent): void {
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const [x, y] = this.local(e);
    this.drag = { kind: 'new', def, pointer: e.pointerId, x, y, snap: null, glows: [] };
    this.infoEl.classList.add('hidden');
    const move = (ev: PointerEvent): void => this.moveDrag(ev);
    const up = (ev: PointerEvent): void => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      this.endDrag(ev);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  }

  private moveDrag(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    [d.x, d.y] = this.local(e);
    const [a, b] = this.toDesign(d.x, d.y - LIFT_PX);
    d.glows = [];
    d.snap = this.overTray(e) ? null : this.ed.snap(d.def, a, b, SNAP_PX / this.zoom, d.kind === 'held' ? d.held : undefined, d.glows);
    this.dirty = true;
  }

  private endDrag(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.moveDrag(e);
    this.drag = null;
    const onCanvas = !this.overTray(e) && d.y > 0 && d.y < this.height;
    if (d.kind === 'new') {
      if (this.ed.empty && onCanvas) this.ed.start(d.def.id);
      else if (d.snap) this.ed.add(d.def.id, d.snap);
    } else if (d.snap) {
      this.ed.drop(d.held, d.snap);
    } else if (this.overTray(e)) {
      // Dropped on the tray: removed.
      this.ed.discard();
      if (this.selected !== null && !this.ed.parts.some((p) => p.id === this.selected)) this.selected = null;
    } else {
      // Dropped nowhere: back where it was.
      this.ed.undo();
    }
    this.refresh();
  }

  private setupCanvas(): void {
    const c = this.canvas;
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      c.setPointerCapture(e.pointerId);
      const [x, y] = this.local(e);
      this.pointers.set(e.pointerId, { x, y });
      this.paintEl.classList.add('hidden');
      if (this.pointers.size === 2) {
        const [p, q] = [...this.pointers.values()];
        this.pinch = Math.hypot(p.x - q.x, p.y - q.y);
        this.pan = null;
        clearTimeout(this.pressTimer);
        return;
      }
      const [a, b] = this.toDesign(x, y);
      const hit = this.ed.partAt(a, b, 6 / this.zoom);
      this.pan = { id: e.pointerId, x, y, moved: false, time: performance.now(), part: hit };
      clearTimeout(this.pressTimer);
      if (hit !== null) this.pressTimer = window.setTimeout(() => this.longPress(e.pointerId), LONG_PRESS * 1000);
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const [x, y] = this.local(e);
      if (this.drag) {
        this.moveDrag(e);
        p.x = x;
        p.y = y;
        return;
      }
      if (this.pointers.size === 2 && this.pinch > 0) {
        p.x = x;
        p.y = y;
        const [m, n] = [...this.pointers.values()];
        const d = Math.hypot(m.x - n.x, m.y - n.y);
        if (d > 0) this.zoomBy(d / this.pinch);
        this.pinch = d;
        return;
      }
      const pan = this.pan;
      if (pan && pan.id === e.pointerId) {
        if (!pan.moved && Math.hypot(x - pan.x, y - pan.y) > 8) {
          pan.moved = true;
          clearTimeout(this.pressTimer);
        }
        if (pan.moved) {
          this.userView = true;
          this.camA -= (x - p.x) / this.zoom;
          this.camB += (y - p.y) / this.zoom;
          this.dirty = true;
        }
      }
      p.x = x;
      p.y = y;
    });
    const end = (e: PointerEvent): void => {
      clearTimeout(this.pressTimer);
      if (this.drag && this.drag.pointer === e.pointerId) {
        this.pointers.delete(e.pointerId);
        this.endDrag(e);
        return;
      }
      const pan = this.pan;
      if (pan && pan.id === e.pointerId && !pan.moved && performance.now() - pan.time < LONG_PRESS * 1000) this.tap(pan.part);
      this.pointers.delete(e.pointerId);
      this.pan = null;
      if (this.pointers.size < 2) this.pinch = 0;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  private zoomBy(f: number): void {
    this.userView = true;
    this.zoom = Math.min(80, Math.max(2, this.zoom * f));
    this.dirty = true;
  }

  private longPress(pointer: number): void {
    const pan = this.pan;
    if (!pan || pan.id !== pointer || pan.moved || pan.part === null) return;
    const id = pan.part;
    const p = this.ed.parts.find((q) => q.id === id);
    const held = this.ed.pickUp(id);
    if (!held || !p) return;
    this.pan = null;
    this.selected = null;
    this.infoEl.classList.add('hidden');
    const pt = this.pointers.get(pointer)!;
    this.drag = { kind: 'held', def: part(p.part), held, pointer, x: pt.x, y: pt.y, snap: null, glows: [] };
    navigator.vibrate?.(15);
    this.dirty = true;
  }

  private tap(id: number | null): void {
    this.selected = id;
    this.showInfo();
    this.dirty = true;
  }

  private showInfo(): void {
    const id = this.selected;
    const p = id === null ? undefined : this.ed.parts.find((q) => q.id === id);
    this.infoEl.classList.toggle('hidden', !p);
    if (!p) return;
    const def = part(p.part);
    const lines: [string, string][] = [['Mass', def.fuel > 0 ? `${tonnes(def.massEmpty + def.fuel)} (empty ${tonnes(def.massEmpty)})` : tonnes(def.massEmpty)]];
    if (def.fuel > 0) lines.push(['Fuel', tonnes(def.fuel)]);
    if (def.thrust > 0) lines.push(['Thrust', `${fmt(def.thrust / 1000)} kN · exhaust ${def.veSeaLevel}–${def.veVacuum} m/s`]);
    if (def.batteryEc > 0) lines.push(['Battery', `${def.batteryEc} EC`]);
    if (def.solarEc > 0) lines.push(['Solar', `${def.solarEc} EC/s in sunlight`]);
    if (def.seats > 0) lines.push(['Crew', `${def.seats}`]);
    lines.push(['Crash speed', `${def.crashSpeed} m/s`]);
    const title = el('div', 'title', def.name);
    const close = button('✕', () => this.tap(null), 'close');
    const table = el('div', 'lines');
    for (const [k, v] of lines) {
      const row = el('div', 'line');
      row.append(el('span', 'k', k), el('span', 'v', v));
      table.append(row);
    }
    const variants = this.ed.variants(p.id);
    const swaps = el('div', 'row');
    if (variants.length > 1) {
      for (const v of variants) {
        const b = button(v.name.replace(/^.*, /, '').toUpperCase(), () => {
          this.ed.swap(p.id, v.id);
          this.showInfo();
        }, v.id === p.part ? 'on' : '');
        swaps.append(b);
      }
    }
    this.infoEl.replaceChildren(close, title, table, swaps, el('div', 'note', 'Long-press to move · drag to the tray to remove'));
  }

  // ---- Drawing ----

  /** Anything changed: redraw, update the readouts, the staging panel and the buttons. */
  private refresh(): void {
    const ed = this.ed;
    this.nameEl.textContent = `${ed.name} ✎`;
    this.paintBtn.style.background = `linear-gradient(135deg, ${ed.paint.body} 50%, ${ed.paint.accent} 50%)`;
    this.undoEl.disabled = !ed.canUndo;
    this.redoEl.disabled = !ed.canRedo;
    this.mirrorEl.classList.toggle('on', ed.mirror);
    this.overlayEl.classList.toggle('on', this.overlay);
    const r = ed.readouts();
    this.readEl.replaceChildren(
      ...([
        ['ΔV', `${fmt(r.deltaVVacuum)} m/s`, `${fmt(r.deltaVLaunch)} at launch`],
        ['TWR', r.twr.toFixed(2), 'on Earth'],
        ['MASS', tonnes(r.mass), `${ed.parts.length} parts`],
      ] as const).map(([k, v, sub]) => {
        const c = el('div', 'cell');
        c.append(el('span', 'k', k), el('span', 'v', ed.empty ? '—' : v), el('span', 's', ed.empty ? '' : sub));
        if (k === 'TWR' && !ed.empty && r.twr < 1) c.classList.add('bad');
        return c;
      }),
    );
    this.hintEl.textContent = ed.empty ? 'Drag a part up here to start.\nA crew capsule is a good first part.' : '';
    if (!this.userView && !ed.empty) this.fit();
    if (this.selected !== null) this.showInfo();
    this.buildStaging();
    this.dirty = true;
  }

  /** Zoom and centre so the whole rocket fits, with room around it. */
  private fit(): void {
    const placed = [...this.ed.placedById().values()];
    if (!placed.length) return;
    this.measure();
    const a0 = Math.min(...placed.map((p) => p.a0));
    const a1 = Math.max(...placed.map((p) => p.a1));
    const b0 = Math.min(...placed.map((p) => p.b0));
    const b1 = Math.max(...placed.map((p) => p.b1));
    this.zoom = Math.min(40, Math.max(2, Math.min((this.width * 0.6) / Math.max(a1 - a0, 4), (this.height * 0.72) / Math.max(b1 - b0, 6))));
    this.camA = (a0 + a1) / 2;
    this.camB = (b0 + b1) / 2;
  }

  private measure(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w > 0 && h > 0) {
      this.width = w;
      this.height = h;
    }
  }

  private tick(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
  }

  /** Set the canvas transform so drawing is in design coordinates. */
  private designTransform(dpr: number): void {
    const z = this.zoom;
    this.ctx.setTransform(z * dpr, 0, 0, -z * dpr, (this.width / 2 - this.camA * z) * dpr, (this.height / 2 + this.camB * z) * dpr);
  }

  private draw(): void {
    this.measure();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const c = this.canvas;
    if (c.width !== Math.round(this.width * dpr) || c.height !== Math.round(this.height * dpr)) {
      c.width = Math.round(this.width * dpr);
      c.height = Math.round(this.height * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The VAB's floor and a blueprint grid every metre (stronger every 5 m).
    ctx.fillStyle = '#16202e';
    ctx.fillRect(0, 0, c.width, c.height);
    this.designTransform(dpr);
    const [ga0, gb1] = this.toDesign(0, 0);
    const [ga1, gb0] = this.toDesign(this.width, this.height);
    const step = this.zoom < 6 ? 5 : 1;
    for (let a = Math.floor(ga0 / step) * step; a <= ga1; a += step) {
      ctx.fillStyle = a % 5 === 0 ? 'rgba(120,170,230,0.16)' : 'rgba(120,170,230,0.07)';
      ctx.fillRect(a - 0.5 / this.zoom, gb0, 1 / this.zoom, gb1 - gb0);
    }
    for (let b = Math.floor(gb0 / step) * step; b <= gb1; b += step) {
      ctx.fillStyle = b % 5 === 0 ? 'rgba(120,170,230,0.16)' : 'rgba(120,170,230,0.07)';
      ctx.fillRect(ga0, b - 0.5 / this.zoom, ga1 - ga0, 1 / this.zoom);
    }

    const ed = this.ed;
    const placed = ed.placedById();
    const drag = this.drag;
    // Faded while a dragged part is over it, so the ghost stands out.
    ctx.globalAlpha = drag ? 0.8 : 1;
    drawDesignParts(ctx, [...placed.values()], ed.paint);
    ctx.globalAlpha = 1;

    const sel = this.selected === null ? undefined : placed.get(this.selected);
    if (sel) this.outline([sel], '#ffd166');

    if (drag) this.drawDrag(drag, placed);
    if (this.overlay && !ed.empty) this.drawOverlay();
  }

  /** A highlight round parts. */
  private outline(parts: PlacedPart[], colour: string): void {
    const ctx = this.ctx;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2 / this.zoom;
    for (const p of parts) ctx.strokeRect(p.a0 - 0.1, p.b0 - 0.1, p.a1 - p.a0 + 0.2, p.b1 - p.b0 + 0.2);
  }

  private drawDrag(d: Drag, placed: Map<number, PlacedPart>): void {
    const ctx = this.ctx;
    // Valid places glow.
    ctx.fillStyle = 'rgba(110,220,255,0.55)';
    ctx.strokeStyle = 'rgba(110,220,255,0.55)';
    ctx.lineWidth = 4 / this.zoom;
    for (const g of d.glows) {
      if (g.b1 - g.b0 < 1e-6) {
        ctx.beginPath();
        ctx.arc(g.a, g.b0, 6 / this.zoom, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(g.a, g.b0);
        ctx.lineTo(g.a, g.b1);
        ctx.stroke();
      }
    }
    if (d.snap) {
      // Snapped: the design as it would be, the new parts drawn on top and outlined.
      const preview = this.ed.clone();
      preview.onChange = () => undefined;
      if (d.kind === 'new') preview.add(d.def.id, d.snap);
      else preview.drop(d.held, d.snap);
      const after = preview.placedById();
      const fresh = [...after.entries()].filter(([id]) => !placed.has(id)).map(([, p]) => p);
      drawDesignParts(ctx, fresh, this.ed.paint);
      this.outline(fresh, '#6edcff');
      return;
    }
    // Floating under the finger.
    const parts = d.kind === 'new' ? alone(d.def) : [...this.ed.placedById(d.held.parts).values()];
    if (!parts.length) return;
    const a0 = Math.min(...parts.map((p) => p.a0));
    const a1 = Math.max(...parts.map((p) => p.a1));
    const rootPl = d.kind === 'held' ? this.ed.placedById(d.held.parts).get(d.held.root) : parts[0];
    const [a, b] = this.toDesign(d.x, d.y - LIFT_PX);
    const ox = a - (rootPl ? (rootPl.a0 + rootPl.a1) / 2 : (a0 + a1) / 2);
    const oy = b - (rootPl ? (rootPl.b0 + rootPl.b1) / 2 : 0);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.globalAlpha = 0.75;
    drawDesignParts(ctx, parts, this.ed.paint);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** The centre of mass (tanks full), and each launch engine's thrust line. */
  private drawOverlay(): void {
    const ctx = this.ctx;
    const asm = Assembly.fromDesign(this.ed.toDesign());
    const z = this.zoom;
    ctx.lineWidth = 2 / z;
    let thrust = 0;
    let at = 0;
    for (const e of asm.parts) {
      if (!e.lit) continue;
      thrust += e.def.thrust;
      at += e.def.thrust * e.a;
      ctx.strokeStyle = 'rgba(255,140,60,0.9)';
      ctx.setLineDash([6 / z, 4 / z]);
      ctx.beginPath();
      ctx.moveTo(e.a, e.b0);
      ctx.lineTo(e.a, asm.top + 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // The centre of mass: the black and yellow ball.
    const r = 9 / z;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(asm.comA, asm.comB, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1b1b';
    for (const q of [0, 2]) {
      ctx.beginPath();
      ctx.moveTo(asm.comA, asm.comB);
      ctx.arc(asm.comA, asm.comB, r, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
      ctx.fill();
    }
    if (thrust > 0) {
      // The centre of thrust: off the centre of mass means the rocket turns by itself.
      const ta = at / thrust;
      ctx.strokeStyle = Math.abs(ta - asm.comA) > 0.05 ? '#ff7b6b' : '#7dffb0';
      ctx.beginPath();
      ctx.arc(ta, asm.bottom - 1, 7 / z, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Labels in screen space.
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [sx, sy] = [this.width / 2 + (asm.comA - this.camA) * z, this.height / 2 - (asm.comB - this.camB) * z];
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('CENTRE OF MASS', sx + 12, sy + 4);
  }

  // ---- The staging panel ----

  private buildStaging(): void {
    const ed = this.ed;
    const stages = ed.stages();
    const warnings = ed.warnings();
    const head = el('button', 'ed-stage-head');
    head.type = 'button';
    head.append(
      el('span', '', `STAGING · ${stages.length} ${stages.length === 1 ? 'STAGE' : 'STAGES'}${ed.manual ? ' · BY HAND' : ''}`),
      el('span', warnings.length ? 'warn' : '', warnings.length ? `⚠ ${warnings.length}` : ''),
      el('span', '', this.stagingOpen ? '▼' : '▲'),
    );
    head.addEventListener('click', () => {
      this.stagingOpen = !this.stagingOpen;
      this.picked = null;
      this.buildStaging();
    });
    if (!this.stagingOpen) {
      this.stagingEl.classList.remove('open');
      this.stagingEl.replaceChildren(head);
      return;
    }
    this.stagingEl.classList.add('open');
    const body = el('div', 'ed-stage-body');
    const tools = el('div', 'row');
    tools.append(el('span', 'k', this.picked === null ? 'Tap a part, then a stage to move it' : 'Now tap the stage to move it to'));
    if (ed.manual) tools.append(button('AUTO ORDER', () => ed.autoStaging()));
    body.append(tools);
    if (this.picked !== null) {
      const last = Math.max(0, ...stages.map((s) => s.stage));
      body.append(button('+ NEW STAGE (fires last)', () => this.moveTo(last + 1), 'ed-new-stage'));
    }
    // Bottom-up in firing order: the last stage at the top, stage 0 (launch) at the bottom.
    for (const s of [...stages].reverse()) {
      const row = el('div', 'ed-stage');
      if (this.picked !== null) {
        row.classList.add('target');
        row.addEventListener('click', () => this.moveTo(s.stage));
      }
      const title = el('div', 'title');
      title.append(el('span', 'n', s.stage === 0 ? 'LAUNCH (0)' : `STAGE ${s.stage}`));
      title.append(el('span', 'nums', s.deltaV > 0 ? `${fmt(s.deltaV)} m/s · TWR ${s.twr.toFixed(2)} · ${seconds(s.burnTime)}` : ''));
      const order = el('span', 'order');
      if (s.stage < stages.length - 1) order.append(button('▲', () => ed.swapStages(s.stage, s.stage + 1)));
      if (s.stage > 0) order.append(button('▼', () => ed.swapStages(s.stage, s.stage - 1)));
      title.append(order);
      const chips = el('div', 'chips');
      // Twins share a chip.
      const shown = s.ids.filter((id) => {
        const p = ed.parts.find((q) => q.id === id);
        return p && (p.twin === null || p.twin > id || !s.ids.includes(p.twin));
      });
      for (const id of shown) {
        const p = ed.parts.find((q) => q.id === id)!;
        const def = part(p.part);
        const twin = p.twin !== null && s.ids.includes(p.twin);
        const label = { engine: 'ENGINE', decoupler: 'DECOUPLER', sideDecoupler: 'SIDE DEC.', parachute: 'CHUTE' }[def.kind as string] ?? def.name;
        const chip = button(`${label}${twin ? ' ×2' : ''}`, () => {
          this.picked = this.picked === id ? null : id;
          this.buildStaging();
        }, `chip ${def.kind}${this.picked === id ? ' on' : ''}`);
        chip.addEventListener('click', (e) => e.stopPropagation());
        chips.append(chip);
      }
      if (!shown.length) chips.append(el('span', 'k', '(empty)'));
      row.append(title, chips);
      body.append(row);
    }
    for (const w of warnings) body.append(el('div', 'warn', `⚠ ${w}`));
    this.stagingEl.replaceChildren(head, body);
  }

  private moveTo(stage: number): void {
    const id = this.picked;
    this.picked = null;
    if (id !== null) this.ed.setStage(id, stage);
    else this.buildStaging();
  }
}

/** Surface gravity the readouts use (Earth's), re-exported for the library's Δv line. */
export const EDITOR_GRAVITY = SURFACE_GRAVITY;
