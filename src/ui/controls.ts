import { KEY_THROTTLE_RATE, RUN_DOUBLE_TAP, SKIP_PRESETS, STAGE_HOLD_TIME } from '../config';
import { clamp } from '../math/util';
import { formatDuration } from '../sim/clock';

export interface ControlActions {
  toggleMap(): void;
  reset(): void;
  /** Multiply the zoom by this factor. */
  zoom(factor: number): void;
  /** One finger dragged across the game by (dx, dy) CSS pixels (pans the map). */
  pan(dx: number, dy: number): void;
  /** The map's SWITCH TO button: fly the vessel (or walk the astronaut) picked on the map. */
  switchPicked(): void;
  /** Switch to the next (+1) or previous (−1) vessel in the vessel list ([ and ]). */
  cycleVessel(dir: 1 | -1): void;
  togglePause(): void;
  warpFaster(): void;
  warpSlower(): void;
  /** Back to normal speed. */
  stopWarp(): void;
  /** Open or close the row of skip presets. */
  toggleSkipMenu(): void;
  /** Jump this many seconds ahead. */
  skip(seconds: number): void;
  /** Fire the next stage (after holding the STAGE button, or Space). */
  stage(): void;
  /** Open or close the vessel list. */
  toggleVessels(): void;
  /** Open or close the ☰ menu. */
  toggleMenu(): void;
  /** Open the rocket editor (BUILD). */
  openEditor(): void;
  /** Next SAS mode (off, hold, prograde, retrograde). */
  cycleSas(): void;
  /** Open the parachutes. */
  openChutes(): void;
  /** Jump (on foot: the JUMP button, J, or Space). */
  jump(): void;
  /** The context button: ENTER VAB, BOARD, GET OUT (E). */
  act(): void;
  /**
   * A finger (or the mouse) goes down on the game at this point: return true to take it as a drag
   * (a maneuver node or one of its handles), so it is neither a tap nor part of a pinch.
   */
  press(x: number, y: number): boolean;
  /** The drag taken by `press` moves to this point, or ends. */
  drag(x: number, y: number): void;
  release(): void;
  /** Delete the selected maneuver node (Delete or Backspace). */
  deleteNode(): void;
  /** A quick tap on the game, at this point (CSS pixels from the top left of the game). */
  tap(x: number, y: number): void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

/**
 * Touch, mouse and keyboard input.
 *
 * Touch / mouse: drag the throttle bar, hold the rotate buttons, pinch or scroll to zoom.
 * Keyboard: W/S or ↑/↓ or Shift throttle up/down, Z full, X cut, A/D or ←/→ rotate,
 * Maneuver nodes: on the map, tap the path to place one, drag it or its handles; Delete removes the selected one.
 * On foot: A/D or ←/→ walk, hold Shift to run, J or Space jump, E the context button (enter, board, get out).
 * M map, R reset, +/− zoom, Space stage, V vessel list, [ / ] previous / next vessel, B the rocket editor, Esc the ☰ menu, T SAS mode; creative time tools: P pause, comma / full stop warp slower /
 * faster (as in KSP), slash back to normal speed. (Ctrl is avoided on purpose: Ctrl+W would
 * close the window.)
 */
export class Controls {
  /** 0..1 */
  throttle = 0;
  /** False while another screen (the editor) has the keyboard. */
  enabled = true;
  /** How long the STAGE button has been held (s), or −1 when it isn't (or has already fired). */
  private stageHeld = -1;
  private readonly stagePointers = new Set<number>();
  private readonly held = new Set<string>();
  private readonly leftPointers = new Set<number>();
  private readonly rightPointers = new Set<number>();
  /** Fingers on the walk buttons, and whether each is running (it tapped twice and held). */
  private readonly walkLeft = new Map<number, boolean>();
  private readonly walkRight = new Map<number, boolean>();
  private readonly canvasPointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  /** Where and when the current touch on the game started, if it could still be a tap. */
  private tapStart: { id: number; x: number; y: number; time: number } | null = null;
  /** The pointer dragging a maneuver node or a handle, if any. */
  private dragId: number | null = null;
  private readonly actions: ControlActions;
  private readonly throttleEl: HTMLElement;
  private readonly leftEl: HTMLElement;
  private readonly rightEl: HTMLElement;
  private readonly walkLeftEl: HTMLElement;
  private readonly walkRightEl: HTMLElement;

  constructor(canvas: HTMLCanvasElement, actions: ControlActions) {
    this.actions = actions;
    this.throttleEl = byId('throttle');
    this.leftEl = byId('b-left');
    this.rightEl = byId('b-right');
    this.walkLeftEl = byId('b-walk-left');
    this.walkRightEl = byId('b-walk-right');
    this.setupThrottle();
    this.setupTurnButton(this.leftEl, this.leftPointers);
    this.setupTurnButton(this.rightEl, this.rightPointers);
    this.setupStageButton(byId('b-stage'));
    this.setupWalkButton(byId('b-walk-left'), this.walkLeft);
    this.setupWalkButton(byId('b-walk-right'), this.walkRight);
    const jump = byId('b-jump');
    jump.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      actions.jump();
    });
    byId('b-act').addEventListener('click', () => actions.act());
    byId('b-node-delete').addEventListener('click', () => actions.deleteNode());
    byId('b-map-switch').addEventListener('click', () => actions.switchPicked());
    this.setupCanvas(canvas);
    this.setupKeys();
    byId('b-map').addEventListener('click', () => actions.toggleMap());
    byId('b-reset').addEventListener('click', () => actions.reset());
    byId('b-vessels').addEventListener('click', () => actions.toggleVessels());
    byId('b-menu').addEventListener('click', () => actions.toggleMenu());
    byId('b-build').addEventListener('click', () => actions.openEditor());
    byId('b-sas').addEventListener('click', () => actions.cycleSas());
    byId('b-chute').addEventListener('click', () => actions.openChutes());
    byId('b-pause').addEventListener('click', () => actions.togglePause());
    byId('b-faster').addEventListener('click', () => actions.warpFaster());
    byId('b-slower').addEventListener('click', () => actions.warpSlower());
    byId('b-skip').addEventListener('click', () => actions.toggleSkipMenu());
    const menu = byId('skip-menu');
    for (const seconds of SKIP_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'small';
      b.textContent = `+${formatDuration(seconds)}`;
      b.addEventListener('click', () => actions.skip(seconds));
      menu.append(b);
    }
    // Stop long-presses from opening menus on phones.
    document.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** +1 = rotate left (anticlockwise), −1 = rotate right, 0 = hold attitude. */
  get turn(): number {
    const left = this.leftPointers.size > 0 || this.held.has('left');
    const right = this.rightPointers.size > 0 || this.held.has('right');
    return (left ? 1 : 0) - (right ? 1 : 0);
  }

  /** On foot: −1 walk left, +1 walk right, 0 stand (the walk buttons, A/D or the arrow keys). */
  get walk(): number {
    const left = this.walkLeft.size > 0 || this.held.has('left');
    const right = this.walkRight.size > 0 || this.held.has('right');
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  /** On foot: run instead of walk (a walk button tapped twice and held, or Shift held). */
  get running(): boolean {
    return [...this.walkLeft.values(), ...this.walkRight.values()].some((r) => r) || this.held.has('up');
  }

  /** How far the STAGE button hold has got, 0..1 (0 when not held). */
  get stageProgress(): number {
    return this.stageHeld < 0 ? 0 : Math.min(1, this.stageHeld / STAGE_HOLD_TIME);
  }

  /** Apply held keys and the STAGE hold. Call once per frame. */
  update(dt: number): void {
    if (this.stageHeld >= 0) {
      this.stageHeld += dt;
      if (this.stageHeld >= STAGE_HOLD_TIME) {
        // Fired: lift the thumb and press again for the next stage.
        this.stageHeld = -1;
        this.actions.stage();
      }
    }
    if (this.held.has('up')) this.throttle = clamp(this.throttle + KEY_THROTTLE_RATE * dt, 0, 1);
    if (this.held.has('down')) this.throttle = clamp(this.throttle - KEY_THROTTLE_RATE * dt, 0, 1);
    this.leftEl.classList.toggle('pressed', this.leftPointers.size > 0 || this.held.has('left'));
    this.rightEl.classList.toggle('pressed', this.rightPointers.size > 0 || this.held.has('right'));
    this.walkLeftEl.classList.toggle('pressed', this.walkLeft.size > 0);
    this.walkRightEl.classList.toggle('pressed', this.walkRight.size > 0);
  }

  /**
   * A walk button: held to walk. Tapped and then held again within RUN_DOUBLE_TAP seconds, it
   * runs (the double-tap-and-hold of astronaut.md, "Mobile UI").
   */
  private setupWalkButton(el: HTMLElement, pointers: Map<number, boolean>): void {
    let lastDown = -Infinity;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const t = performance.now() / 1000;
      pointers.set(e.pointerId, t - lastDown < RUN_DOUBLE_TAP);
      lastDown = t;
      el.setPointerCapture(e.pointerId);
    });
    const end = (e: PointerEvent): void => {
      pointers.delete(e.pointerId);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  private setupThrottle(): void {
    const el = this.throttleEl;
    let active: number | null = null;
    const setFrom = (e: PointerEvent): void => {
      const rect = el.getBoundingClientRect();
      // A little dead zone at each end makes 0% and 100% easy to hit with a thumb.
      const t = (rect.bottom - e.clientY) / rect.height;
      this.throttle = clamp((t - 0.04) / 0.92, 0, 1);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      active = e.pointerId;
      el.setPointerCapture(e.pointerId);
      setFrom(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === active) setFrom(e);
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId === active) active = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  private setupTurnButton(el: HTMLElement, pointers: Set<number>): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pointers.add(e.pointerId);
      el.setPointerCapture(e.pointerId);
    });
    const end = (e: PointerEvent): void => {
      pointers.delete(e.pointerId);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  /** The STAGE button fires only after being held for STAGE_HOLD_TIME, so a brush can't stage by accident. */
  private setupStageButton(el: HTMLElement): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (this.stagePointers.size === 0) this.stageHeld = 0;
      this.stagePointers.add(e.pointerId);
    });
    const end = (e: PointerEvent): void => {
      this.stagePointers.delete(e.pointerId);
      if (this.stagePointers.size === 0) this.stageHeld = -1;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  private setupCanvas(canvas: HTMLCanvasElement): void {
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.actions.zoom(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    const distance = (): number => {
      const [a, b] = [...this.canvasPointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    // The game's own CSS pixels (the canvas may be drawn scaled in the desktop window).
    const local = (e: PointerEvent): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      const k = canvas.clientWidth / (rect.width || 1);
      return [(e.clientX - rect.left) * k, (e.clientY - rect.top) * k];
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (this.canvasPointers.size === 0 && this.dragId === null && this.actions.press(...local(e))) {
        this.dragId = e.pointerId;
        this.tapStart = null;
        return;
      }
      this.canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.canvasPointers.size === 2) this.pinchDistance = distance();
      // A tap is one finger, put down and lifted quickly without moving far (a pinch is not).
      this.tapStart = this.canvasPointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now() } : null;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.dragId) {
        this.actions.drag(...local(e));
        return;
      }
      const p = this.canvasPointers.get(e.pointerId);
      if (!p) return;
      if (this.canvasPointers.size === 1) {
        // One finger: drag (the map pans). In the game's own CSS pixels, like `local`.
        const rect = canvas.getBoundingClientRect();
        const k = canvas.clientWidth / (rect.width || 1);
        this.actions.pan((e.clientX - p.x) * k, (e.clientY - p.y) * k);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.canvasPointers.size === 2 && this.pinchDistance > 0) {
        const d = distance();
        if (d > 0) {
          this.actions.zoom(d / this.pinchDistance);
          this.pinchDistance = d;
        }
      }
    });
    const end = (e: PointerEvent): void => {
      this.canvasPointers.delete(e.pointerId);
      this.pinchDistance = this.canvasPointers.size === 2 ? distance() : 0;
    };
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.dragId) {
        this.dragId = null;
        this.actions.release();
        return;
      }
      const t = this.tapStart;
      if (t && t.id === e.pointerId && performance.now() - t.time < 400 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12) {
        this.actions.tap(...local(e));
      }
      this.tapStart = null;
      end(e);
    });
    canvas.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.dragId) {
        this.dragId = null;
        this.actions.release();
        return;
      }
      this.tapStart = null;
      end(e);
    });
  }

  private setupKeys(): void {
    const holdKeys: Record<string, string> = {
      KeyW: 'up',
      ArrowUp: 'up',
      ShiftLeft: 'up',
      ShiftRight: 'up',
      KeyS: 'down',
      ArrowDown: 'down',
      KeyA: 'left',
      ArrowLeft: 'left',
      KeyD: 'right',
      ArrowRight: 'right',
    };
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !this.enabled) return;
      const hold = holdKeys[e.code];
      if (hold) {
        e.preventDefault();
        this.held.add(hold);
        return;
      }
      if (e.repeat) return;
      switch (e.code) {
        case 'KeyZ':
          this.throttle = 1;
          break;
        case 'KeyX':
          this.throttle = 0;
          break;
        case 'Space':
          this.actions.stage();
          break;
        case 'KeyJ':
          this.actions.jump();
          break;
        case 'KeyE':
          this.actions.act();
          break;
        case 'Delete':
        case 'Backspace':
          this.actions.deleteNode();
          break;
        case 'KeyV':
          this.actions.toggleVessels();
          break;
        case 'BracketLeft':
          this.actions.cycleVessel(-1);
          break;
        case 'BracketRight':
          this.actions.cycleVessel(1);
          break;
        case 'KeyB':
          this.actions.openEditor();
          break;
        case 'Escape':
          this.actions.toggleMenu();
          break;
        case 'KeyT':
          this.actions.cycleSas();
          break;
        case 'KeyC':
          this.actions.openChutes();
          break;
        case 'KeyM':
          this.actions.toggleMap();
          break;
        case 'KeyR':
          this.actions.reset();
          break;
        case 'KeyP':
          this.actions.togglePause();
          break;
        case 'Period':
          this.actions.warpFaster();
          break;
        case 'Comma':
          this.actions.warpSlower();
          break;
        case 'Slash':
          this.actions.stopWarp();
          break;
        case 'Equal':
        case 'NumpadAdd':
          this.actions.zoom(1.25);
          break;
        case 'Minus':
        case 'NumpadSubtract':
          this.actions.zoom(0.8);
          break;
        default:
          return;
      }
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      const hold = holdKeys[e.code];
      if (hold) this.held.delete(hold);
    });
    window.addEventListener('blur', () => this.held.clear());
  }
}
