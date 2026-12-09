import { ASTRONAUT, AUTOSAVE_INTERVAL, CAMERA_INTRO_EASE, CAMERA_INTRO_HOLD, CAMERA_SPEED_VIEW, AWAY_GAP, CIRCUMFERENCE, INFINITE_FUEL_AND_POWER, MAX_PATCHES, NODE_DONE, NODE_DV_RATE, PAD_RANGE, PAD_S, PHYSICS_DT, RESET_DELAY, VAB_S, WALK_VIEW, WORLD_SEED } from './config';
import { clamp, mix, smoothstep, wrapAngle, wrapDelta } from './math/util';
import { orbitFromState, type StateVec } from './physics/orbit';
import { Rocket, SAS_MODES } from './physics/rocket';
import { moonTransfer } from './physics/transfer';
import type { CreativeSettings, World } from './save/format';
import { formatDuration, formatUniverseTime, now, UniverseClock } from './sim/clock';
import { Fleet, type CatchUpSummary } from './sim/fleet';
import { Astronaut, astronautName, STAND, type Crew, type WalkInput } from './sim/astronaut';
import type { AstronautView } from './render/astronautDraw';
import { findGhosts } from './physics/ghosts';
import { placePatch, type Patch } from './physics/trajectory';
import { burnLeft, nodeBasis, nodeDeltaV, planPath, stateOnPath, type ManeuverNode } from './physics/nodes';
import { NODE_HANDLE_PX, nodeHandles, type NodeHandle, type NodeMark } from './render/overlay';
import type { PlacedBody } from './render/bodies';
import type { MapMark, PlacedGhost } from './render/mapView';
import { Particles } from './render/particles';
import { Renderer } from './render/renderer';
import { RocketView } from './render/rocketView';
import { Controls } from './ui/controls';
import { formatDistance, Hud } from './ui/hud';
import { VesselList, type VesselRow } from './ui/vesselList';
import { Menu } from './ui/menu';
import { loadDeviceSettings, saveDeviceSettings, type DeviceSettings } from './platform/deviceSettings';
import { Viewport } from './ui/viewport';
import { arcOf, fromSurface, groundVelocity, toSurface } from './world/arc';
import { CloudField } from './world/clouds';
import { buildHomeSystem, type HomeSystem } from './world/home';
import type { Planet } from './world/planet';
import type { Body } from './world/system';
import { Vegetation } from './world/vegetation';
import { Assembly } from './vessel/assembly';
import { BUILT_IN_DESIGNS, DEFAULT_PAINT, PROTOTYPE, type RocketDesign } from './vessel/design';
/**
 * On the pad the view slides this fraction of the screen width (negative: towards the VAB, to
 * the west), so the rocket stands a little right of the middle, clear of the fuel panel.
 */
const PAD_VIEW_SHIFT = -0.06;
/**
 * Near the ground the screen shows this many times the vessel's height top to bottom (before the
 * player zooms), so any vessel is drawn about the same size at launch; but never less than
 * GROUND_VIEW_MIN metres.
 */
const GROUND_VIEW_PER_HEIGHT = 11;
const GROUND_VIEW_MIN = 120;
/**
 * At most this many physics steps per frame (enough for 4× physics warp at 15 frames per
 * second); if the computer falls further behind, the game slows down instead.
 */
const MAX_STEPS = 64;
/** Closest the camera gets (CSS pixels per metre): the astronaut about 100 px tall (ui-mobile.md, "Camera"). */
const MAX_ZOOM = 60;

type StatusKind = '' | 'good' | 'warn' | 'bad';

/** The vessel list's id for the astronaut's row (vessels are numbered from 1). */
const ASTRONAUT_ROW = 0;

/** Widest a vessel reaches out from its centre line, at its feet (m): for boarding and getting out. */
function halfWidth(v: Rocket): number {
  const p = v.parts;
  return Math.max(p.stackRadius, ...p.contacts.map((c) => Math.abs(c.a - p.comA)));
}

/** The whole prototype: world, rocket, camera, controls and the per-frame loop. */
/** "LANDING LEGS", "ENGINE AND FUEL TANK": what broke, for the message. */
function brokeName(names: string[]): string {
  const unique = [...new Set(names)];
  const say = unique.map((n) => (names.filter((m) => m === n).length > 1 ? `${n}s` : n).toUpperCase());
  return say.length > 2 ? `${say.length} PARTS` : say.join(' AND ');
}

/** What the vessel's next stage does, for the STAGE button: "ENGINE · DECOUPLER", "PARACHUTE ×2". */
function nextStageWhat(r: Rocket): string {
  const words: Partial<Record<string, string>> = { engine: 'ENGINE', decoupler: 'DECOUPLER', parachute: 'PARACHUTE' };
  const counts = new Map<string, number>();
  for (const p of r.parts.parts) {
    const w = p.stage === r.nextStage ? words[p.def.kind] : undefined;
    if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts].map(([w, n]) => (n > 1 ? `${w} ×${n}` : w)).join(' · ');
}

/** "\n2 vessels destroyed", for the skip and time-away messages (nothing if none were). */
function lostLine(s: CatchUpSummary): string {
  const n = s.destroyed.length;
  return n ? `\n${n} ${n > 1 ? 'vessels' : 'vessel'} destroyed` : '';
}

export class Game {
  /** The Sun, Earth and the Moon on their rails. */
  readonly home: HomeSystem;
  /** Earth's terrain. */
  readonly planet: Planet;
  readonly vegetation: Vegetation;
  readonly clouds: CloudField;
  /** Every vessel in the world; the one the player flies is `fleet.active`. Replaced when a save slot loads. */
  fleet: Fleet;
  /** Each visible vessel in the surface frame, which turns with the ground (drawing and camera). */
  private readonly views = new Map<Rocket, RocketView>();
  /** A number per vessel for the vessel list's buttons (a Python dict keyed by object would do the same). */
  private readonly ids = new Map<Rocket, number>();
  private nextId = 1;
  /** The design RESET rolls out (chosen in the vessel list). */
  private design: RocketDesign = PROTOTYPE;
  /** Size of the vessel rolled out last: the launch tower is built to fit it. */
  private padVessel = { height: 20, radius: 1.5 };
  /** Creative mode's settings (☰ menu): infinite fuel and power is given to every vessel. */
  private creative: CreativeSettings = { infiniteFuel: INFINITE_FUEL_AND_POWER, autoDeleteDebris: false };
  readonly vessels: VesselList;
  /** The ☰ menu, and this device's own settings (frame time). */
  readonly menu: Menu;
  private device: DeviceSettings = loadDeviceSettings();
  /** Frame timing for the frame-time readout: work time (ms) and frames since it was last shown. */
  private perf = { frames: 0, work: 0, worst: 0, since: 0, lastStart: 0 };
  private vesselsTimer = 0;
  readonly particles = new Particles();
  readonly renderer: Renderer;
  readonly controls: Controls;
  readonly hud: Hud;
  readonly viewport: Viewport;
  /** The astronaut: aboard a vessel or on foot (astronaut.md). Replaced when a save slot loads. */
  crew: Crew;
  /** JUMP was pressed since the last frame. */
  private jumpQueued = false;
  /** Walk controls set by the debug helper walkFor, in place of the buttons. */
  private debugWalk: WalkInput | null = null;
  /** The astronaut as drawn this frame (on foot on the camera's body), or null. */
  private astronautView: AstronautView | null = null;
  /** Universe time, warp, pause and skip. Replaced when a save slot loads. */
  clock = new UniverseClock();
  /**
   * Set by the save slots (src/slots.ts) and the design library: the save-picker, and save the slot now. Until
   * then (while loading) they do nothing.
   */
  readonly hooks = {
    save: (): void => undefined,
    /** Open the save-picker; whether it is open; close it (src/slots.ts). */
    openSaves: (): void => undefined,
    savesOpen: (): boolean => false,
    closeSaves: (): void => undefined,
    /** The name of the slot being played. */
    slotName: (): string => '',
    /** Open the rocket editor (src/designs.ts). */
    openEditor: (): void => undefined,
    /** True while the editor or the design library covers the game. */
    editorOpen: (): boolean => false,
  };
  /** Real seconds until the next autosave (persistence.md, "When it saves"). */
  private autosaveTimer = AUTOSAVE_INTERVAL;
  /** A key moment happened (liftoff, staging, touchdown, a vessel lost): save at the end of the frame. */
  private saveSoon = false;
  /** Real time (now()) at the last frame, to notice time away; 0 = don't check at the next frame. */
  private lastReal = 0;
  /** Physics time not yet stepped (less than one physics step, except while catching up). */
  private accumulator = 0;
  private mapMode = false;
  private mapBlend = 0;
  /**
   * The world view's zoom on top of the automatic one. Once the player pinches, the automatic zoom
   * stops (`zoomPinned`) and this alone changes it, until they switch vessel (ui-mobile.md, "Camera").
   */
  private userZoom = 1;
  private zoomPinned = false;
  /** Seconds into a new game's opening shot of the launch site (CAMERA_INTRO_HOLD), or −1 when there is none. */
  private intro = -1;
  /** The world view's automatic zoom this frame, and the zoom actually used (CSS px per metre). */
  private autoZoomNow = 1;
  private followZoomNow = 1;
  /** What the map is centred on: a body the player tapped, or null for the rocket's own body and path. */
  private mapFocus: Body | null = null;
  /** The player's pinch zoom on the map, on top of the zoom that fits the focus. */
  private mapUserZoom = 1;
  /** Where the map centre was when the focus last changed, and how far it has moved to the new one (0..1). */
  private focusFrom: [number, number] = [0, 0];
  private focusBlend = 1;
  /** How far the player has dragged the map from its centre (m, in the camera body's space frame, which the map keeps still). */
  private mapPan: [number, number] = [0, 0];
  /** The vessel (or the astronaut) tapped on the map: its name shows, with a SWITCH TO button. */
  private mapPick: Rocket | 'astronaut' | null = null;
  /** Other vessels and the astronaut as map icons, and what each one is. */
  private mapMarks: (MapMark & { target: Rocket | 'astronaut' })[] = [];
  private followZoomLog = 0;
  private mapZoomLog = 0;
  private resetTimer = -1;
  private liftoffTime = -1;
  /** True once the rocket has left the pad since the last reset. */
  private launched = false;
  private orbitAnnounced = false;
  /**
   * The predicted path as legs (src/physics/nodes.ts): the ship's own path up to its first
   * maneuver node, then the path planned after each node; each leg one patch per sphere of influence.
   */
  private legs: Patch[][] = [];
  /** The same patches in one list, each in its body's space frame... */
  private patches: Patch[] = [];
  /** The maneuver node selected on the map (its handles show), if any. */
  private selectedNode: ManeuverNode | null = null;
  /** Nodes from this index on need their plan worked out again (placed, edited or deleted); Infinity = none. */
  private retargetFrom = Infinity;
  /** A node being dragged along the path (handle null), or one of its handles being pulled. */
  private nodeDrag: { node: ManeuverNode; handle: NodeHandle | null; x: number; y: number; pull: number } | null = null;
  /** The least Δv left seen for the first node, to notice the burn going past it. */
  private nodeBest = Infinity;
  /** The nodes as drawn, and which way the next burn points on the dial (camera surface frame). */
  private nodeMarks: NodeMark[] = [];
  private nodeDialAngle: number | null = null;
  /** ...and as drawn, in the camera body's surface frame. */
  private viewPaths: Patch[] = [];
  /** Where bodies will be when the path gets near them, placed in the camera's frame. */
  private ghosts: PlacedGhost[] = [];
  /** The other bodies, placed in the camera body's surface frame. */
  private placed: PlacedBody[] = [];

  constructor(canvas: HTMLCanvasElement, phone: HTMLElement) {
    this.home = buildHomeSystem();
    this.planet = this.home.planet;
    this.fleet = new Fleet(new Rocket(this.home.earth, this.design));
    // Until a save slot loads: the first astronaut, aboard the rocket on the pad.
    this.crew = { astronaut: this.spawnAstronaut(1), inside: this.fleet.active, walking: false, accent: DEFAULT_PAINT.accent };
    this.vegetation = new Vegetation(this.planet, WORLD_SEED);
    this.clouds = new CloudField(WORLD_SEED);
    this.renderer = new Renderer(canvas, this.planet, this.vegetation, this.clouds);
    this.hud = new Hud();
    this.controls = new Controls(canvas, {
      toggleMap: () => this.setMap(!this.mapMode),
      // While walking, RESET leaves the vessel the astronaut got out of where it is.
      reset: () => this.reset(this.design, this.crew.walking),
      zoom: (f) => this.pinch(f),
      pan: (dx, dy) => this.panMap(dx, dy),
      switchPicked: () => this.switchToPicked(),
      cycleVessel: (dir) => this.cycleVessel(dir),
      tap: (x, y) => this.tap(x, y),
      togglePause: () => this.clock.setPaused(!this.clock.paused),
      warpFaster: () => this.clock.warpUp(this.canWarp),
      warpSlower: () => this.clock.warpDown(),
      stopWarp: () => this.clock.stopWarp(),
      toggleSkipMenu: () => this.hud.showSkipMenu(),
      skip: (seconds) => this.skip(seconds),
      stage: () => this.stage(),
      toggleVessels: () => this.vessels.setOpen(!this.vessels.open),
      toggleMenu: () => this.toggleMenu(),
      openEditor: () => this.hooks.openEditor(),
      cycleSas: () => this.cycleSas(),
      openChutes: () => this.openChutes(),
      jump: () => {
        this.jumpQueued = true;
      },
      act: () => this.contextAction()?.run(),
      press: (x, y) => this.pressNode(x, y),
      drag: (x, y) => this.dragNode(x, y),
      release: () => {
        this.nodeDrag = null;
      },
      deleteNode: () => this.deleteNode(),
    });
    this.vessels = new VesselList({
      switchTo: (id) => this.switchTo(id),
      recover: (id) => this.recover(id),
      deleteDebris: () => {
        for (const v of [...this.fleet.vessels]) if (this.fleet.isDebris(v) && v !== this.rocket) this.fleet.remove(v);
      },
      close: () => this.vessels.setOpen(false),
    });
    this.menu = new Menu({
      openSaves: () => {
        this.menu.setOpen(false);
        this.hooks.openSaves();
      },
      setCreative: (change) => {
        this.setCreative(change);
        this.refreshMenu();
      },
      setDevice: (change) => {
        Object.assign(this.device, change);
        saveDeviceSettings(this.device);
        if (!this.device.showFrameTime) this.hud.setPerf(null);
        this.refreshMenu();
      },
      close: () => this.menu.setOpen(false),
    });
    this.viewport = new Viewport(phone, (size) => this.renderer.resize(size.width, size.height, size.dpr));
    this.viewport.update();

    this.rocket.placeOnPad(this.home.earth, this.time);
    this.padVessel = { height: this.rocket.parts.height, radius: this.rocket.parts.stackRadius };
    this.syncView();
    this.snapCamera();
    this.hud.setStamp(`build ${__BUILD_HASH__} · ${new Date(__BUILD_TIME__).toLocaleString()}`);
    // A debug helper can keep the browser busy for seconds (the screenshot script calls them):
    // that isn't time away, so the next frame doesn't check for it.
    const debug = this.debug as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const [name, f] of Object.entries(debug)) {
      debug[name] = (...args: unknown[]): unknown => {
        try {
          return f(...args);
        } finally {
          this.lastReal = 0;
        }
      };
    }

    if (this.viewport.fill) {
      // On a phone, the first touch switches to full screen (hides the browser's address bar).
      document.addEventListener(
        'pointerdown',
        (e) => {
          if (e.pointerType !== 'touch' || document.fullscreenElement) return;
          document.documentElement
            .requestFullscreen?.()
            .then(() => (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> }).lock?.('portrait'))
            .catch(() => undefined);
        },
        { once: true },
      );
    }
  }

  /** Universe time in seconds since the save began. */
  get time(): number {
    return this.clock.time;
  }

  /**
   * Creative-mode time skip: jump ahead. Allowed when the rocket is coasting on rails or landed
   * (the same rule as on-rails warp). It runs the same catch-up as coming back after time away
   * (time-and-simulation.md), so a path that dips into the air carries on as a flight.
   */
  skip(seconds: number): void {
    this.hud.showSkipMenu(false);
    if (!this.canWarp) {
      this.hud.showMessage('CAN\'T SKIP NOW\ncoast in space or land first', 'bad', 2.5);
      return;
    }
    const s = this.catchUpBy(seconds);
    if (!this.rocket.crashed) this.hud.showMessage(`SKIPPED ${formatDuration(s.seconds)}${lostLine(s)}`, 'good', 2.5);
  }

  /**
   * Catch-up (time-and-simulation.md, "The catch-up step"): run the whole world `seconds` ahead
   * at once, for time skip and for time away. The active vessel carries on with its controls as
   * they are (its throttle; the rotate buttons count as let go).
   */
  private catchUpBy(seconds: number): CatchUpSummary {
    const clock = this.clock;
    clock.stopWarp();
    this.accumulator = 0;
    const r = this.rocket;
    if (!r.crashed && r.commandable) r.throttle = this.controls.throttle;
    r.turn = 0;
    const from = clock.time;
    const s = this.fleet.catchUp(from + seconds);
    clock.skip(seconds);
    // On foot, the astronaut stands still while time jumps (astronaut.md, "Offline behavior").
    if (!this.crew.inside) this.crew.astronaut.settle();
    // The engines may have been shut down on the way (background_flight_limit).
    this.controls.throttle = r.throttle;
    // A liftoff during the catch-up happened out of sight: no LIFTOFF message for it.
    const k = r.events.findIndex((e) => e.type === 'liftoff');
    if (k >= 0) {
      r.events.splice(k, 1);
      if (!this.launched) this.liftoffTime = from;
      this.launched = true;
    }
    this.particles.clear();
    this.handleEvents();
    this.orbitAnnounced = true;
    this.patches = [];
    this.viewPaths = [];
    this.clouds.update(this.time);
    this.syncView();
    this.checkCrew();
    this.saveSoon = true;
    return s;
  }

  /** Back after `seconds` of real time away (a hidden tab, a sleeping computer, a closed game). */
  private returnAfter(seconds: number): void {
    if (this.clock.paused || seconds <= 0) return;
    const s = this.catchUpBy(seconds);
    if (!this.rocket.crashed) this.hud.showMessage(`AWAY ${formatDuration(s.seconds)}${lostLine(s)}`, 'good', 4);
  }

  /** The simulation's side of the game, for saving (src/save/format.ts). */
  get world(): World {
    return {
      seed: WORLD_SEED,
      clock: this.clock,
      fleet: this.fleet,
      creative: { ...this.creative },
      crew: this.crew,
      game: { design: this.design, launched: this.launched, liftoffTime: this.liftoffTime, zoom: this.zoomPinned ? this.followZoomNow : null },
    };
  }

  /**
   * Play a world loaded from a save slot, then catch it up by `awaySeconds` (the real time since
   * it was saved). Returns what the catch-up did, if it ran.
   */
  loadWorld(w: World, awaySeconds: number): CatchUpSummary | null {
    this.clock = w.clock;
    this.fleet = w.fleet;
    this.creative = { ...w.creative };
    this.crew = w.crew;
    this.design = w.game.design;
    const pad = Assembly.fromDesign(this.design);
    this.padVessel = { height: pad.height, radius: pad.stackRadius };
    this.views.clear();
    this.ids.clear();
    this.particles.clear();
    this.vessels.setOpen(false);
    this.setMap(false);
    this.hud.showSkipMenu(false);
    this.hud.clearMessage(true);
    this.autoZoom();
    if (w.game.zoom !== null) {
      // The player had pinched: keep their zoom (the automatic zoom stays off).
      this.zoomPinned = true;
      this.followZoomLog = Math.log(clamp(w.game.zoom, 1e-4, MAX_ZOOM));
    }
    this.launched = w.game.launched;
    this.liftoffTime = w.game.liftoffTime;
    this.accumulator = 0;
    this.controls.throttle = this.rocket.throttle;
    this.orbitAnnounced = true;
    this.patches = [];
    this.viewPaths = [];
    // Saved in the moments after a crash: carry on to the reset.
    this.resetTimer = this.rocket.crashed ? RESET_DELAY : -1;
    let s: CatchUpSummary | null = null;
    if (awaySeconds > 0 && !this.clock.paused) {
      s = this.catchUpBy(awaySeconds);
      if (!this.rocket.crashed) this.hud.showMessage(`AWAY ${formatDuration(s.seconds)}${lostLine(s)}`, 'good', 4);
    }
    this.clouds.update(this.time);
    this.syncView();
    this.snapCamera();
    this.autosaveTimer = AUTOSAVE_INTERVAL;
    this.lastReal = 0;
    return s;
  }

  /** A new game: universe time 0 (the epoch), a fresh prototype on the pad, nothing else. */
  newWorld(): void {
    this.clock = new UniverseClock(0);
    this.fleet = new Fleet(new Rocket(this.home.earth, PROTOTYPE));
    this.creative = { infiniteFuel: INFINITE_FUEL_AND_POWER, autoDeleteDebris: false };
    this.views.clear();
    this.ids.clear();
    this.vessels.setOpen(false);
    this.reset(PROTOTYPE);
    // The first astronaut, next to the VAB at sunrise with the pad in view (astronaut.md).
    this.crew = { astronaut: this.spawnAstronaut(1), inside: null, walking: true, accent: DEFAULT_PAINT.accent };
    this.syncView();
    this.autoZoom();
    this.intro = 0;
    this.clouds.update(this.time);
    this.snapCamera();
    this.autosaveTimer = AUTOSAVE_INTERVAL;
    this.lastReal = 0;
  }

  /** Paint the clouds near the launch site before the first frame, so the opening view is complete. */
  prepareFirstScreen(): void {
    this.renderer.weather.pump(5000, PAD_S, 0, 1400);
    this.snapCamera();
  }

  /**
   * The first time the browser draws a new kind of effect (a glow, a blend mode, text, a
   * picture at a new size) it prepares it for the graphics card, which can freeze the game
   * for a moment: on a fresh browser profile the first liftoff froze for 0.2 s and the first
   * map view for 0.1 s. These scenes are drawn behind the loading screen so that happens
   * before the player sees anything. Each needs a frame of its own, because the browser
   * skips drawing work that a later full-screen fill in the same frame would cover.
   */
  warmUpScenes(): (() => void)[] {
    const d = this.debug;
    // Simulate without painting new cloud pictures (that would only make loading longer).
    const run = (seconds: number, until = (): boolean => false): void => {
      for (let i = 0; i < Math.round(seconds * 60) && !until(); i++) this.update(1 / 60, false);
    };
    return [
      () => this.renderer.warmTextures(),
      () => {
        // Liftoff: flame, smoke, the predicted path and its labels.
        d.setThrottle(1);
        run(1.5);
        this.draw();
      },
      () => {
        // Higher up: the vacuum flame and a whole orbit.
        d.orbit();
        d.setThrottle(1);
        run(0.1);
        this.draw();
      },
      () => {
        this.setMap(true);
        this.mapBlend = 1;
        run(0.1);
        this.draw();
      },
      () => {
        // Explosion: flash, fire, smoke and debris.
        this.reset();
        d.crash();
        run(6, () => this.rocket.crashed);
        run(0.3);
        this.draw();
      },
      () => {
        this.reset();
        this.snapCamera();
        this.clouds.rainEverywhere = true;
        run(0.1);
        this.draw();
      },
      () => {
        this.userZoom = 4;
        this.zoomPinned = false;
        run(0.1);
        this.draw();
        this.clouds.rainEverywhere = false;
      },
    ];
  }

  /** After the warm-up scenes: back on the pad as if nothing had happened. */
  endWarmUp(): void {
    // The warm-up scenes ran the clock; a new game starts at universe time 0 (the epoch).
    this.clock.time = 0;
    this.clock.setPaused(false);
    this.reset();
    this.hud.clearMessage(true);
    this.snapCamera();
  }

  /** Jump straight to the view the camera is heading for, skipping the smooth zoom. */
  snapCamera(): void {
    // A long time step lets every smoothed camera value reach its target.
    this.updateCamera(1000);
  }

  setMap(on: boolean): void {
    if (on) this.intro = -1;
    this.mapMode = on;
    this.mapUserZoom = 1;
    this.mapPan = [0, 0];
    this.mapPick = null;
    this.mapFocus = null;
    this.focusBlend = 1;
    this.hud.setMapActive(on);
  }

  /** The vessel the player is flying, in the space frame of the body whose sphere of influence it is in (physics). */
  get rocket(): Rocket {
    return this.fleet.active;
  }

  /** The active vessel in the surface frame (drawing and camera). */
  get view(): RocketView {
    return this.viewOf(this.rocket);
  }

  private viewOf(v: Rocket): RocketView {
    let w = this.views.get(v);
    if (!w) {
      w = new RocketView();
      this.views.set(v, w);
    }
    return w;
  }

  private idOf(v: Rocket): number {
    let id = this.ids.get(v);
    if (id === undefined) {
      id = this.nextId++;
      this.ids.set(v, id);
    }
    return id;
  }

  private byId(id: number): Rocket | undefined {
    return this.fleet.vessels.find((v) => this.ids.get(v) === id);
  }

  /**
   * Vessels drawn besides the one being flown: on the camera's body, and not still finishing a
   * flight. While walking, nothing is being flown, so the active vessel is one of these too.
   */
  private get visibleOthers(): Rocket[] {
    return this.fleet.visibleOn(this.body).filter((v) => this.crew.walking || v !== this.rocket);
  }

  /** The body the camera is on: the astronaut's while walking, else the one whose sphere of influence the rocket is in. */
  get body(): Body {
    return this.crew.walking ? this.crew.astronaut.body : this.rocket.body;
  }

  /** True while the player walks the astronaut (instead of flying a vessel). */
  get walking(): boolean {
    return this.crew.walking;
  }

  /**
   * Warp on rails and time skip need the active vessel on rails or landed (as before), and an
   * astronaut on foot standing still.
   */
  private get canWarp(): boolean {
    return this.rocket.canJump && (this.crew.inside !== null || this.crew.astronaut.still);
  }

  /** A new astronaut (number `serial`), standing next to the VAB on Earth. */
  private spawnAstronaut(serial: number): Astronaut {
    const a = new Astronaut(astronautName(serial), serial, this.home.earth);
    a.standAt(this.home.earth, VAB_S + ASTRONAUT.spawnFromVab);
    return a;
  }

  /** True if `v` stands on Earth's launch pad. */
  private atPad(v: Rocket): boolean {
    const earth = this.home.earth;
    if (v.body !== earth || !v.landed) return false;
    const [sx, sy] = toSurface(v.x, v.y, earth.turnAt(this.time));
    return Math.abs(wrapDelta(arcOf(sx, sy), PAD_S, CIRCUMFERENCE)) < PAD_RANGE;
  }

  /** Arc position of a vessel's centre on its body's ground, now (m, surface frame). */
  private arcOfVessel(v: Rocket): number {
    const [sx, sy] = toSurface(v.x, v.y, v.body.turnAt(this.physicsTime));
    return Math.atan2(sx, sy) * v.body.radius;
  }

  /** Universe time the physics has reached (a fraction of a step behind the clock). */
  private get physicsTime(): number {
    return this.time - this.accumulator;
  }

  /** How far the camera body's ground has turned at the moment the physics has reached. */
  private get turn(): number {
    return this.body.turnAt(this.physicsTime);
  }

  /** Copy the visible vessels into the surface frame for drawing. */
  private syncView(): void {
    const turn = this.turn;
    this.view.update(this.rocket, turn);
    for (const v of this.visibleOthers) this.viewOf(v).update(v, turn);
    // The astronaut, when on foot on the camera's body.
    const c = this.crew;
    const a = c.astronaut;
    if (!c.inside && a.body === this.body) {
      const R = a.body.radius;
      const phi = a.s / R;
      const r = R + a.h;
      this.astronautView = {
        x: r * Math.sin(phi),
        y: r * Math.cos(phi),
        facing: a.facing,
        stride: a.stride,
        pace: Math.min(1, Math.abs(a.vs) / ASTRONAUT.runSpeed),
        grounded: a.grounded,
        vh: a.vh,
        accent: c.accent,
      };
    } else {
      this.astronautView = null;
    }
    // Forget views and ids of vessels that are gone.
    for (const v of this.views.keys()) if (!this.fleet.vessels.includes(v)) this.views.delete(v);
    for (const v of this.ids.keys()) if (!this.fleet.vessels.includes(v)) this.ids.delete(v);
  }

  /** The name of the vessel standing on the pad, or null if it is free (only one vessel fits there). */
  padOccupant(): string | null {
    for (const v of this.fleet.vessels) {
      if (!v.crashed && !this.fleet.isPending(v) && this.atPad(v)) return v.name;
    }
    return null;
  }

  /**
   * Launch from the editor (vehicle-assembly.md, "Rollout, the pad and recovering"): the design
   * rolls out to the pad as a new vessel, which the player then flies. Whatever stood on the pad
   * is recovered (the editor has asked first); every other vessel stays where it is.
   */
  launch(design: RocketDesign): void {
    this.reset(structuredClone(design), true);
    // An astronaut on foot on Earth (who walked into the VAB) goes aboard, if it has a crew
    // capsule (vehicle-assembly.md, "Rollout").
    const c = this.crew;
    const aboard = !c.inside && c.astronaut.body === this.home.earth && this.rocket.parts.crewed;
    if (aboard) this.boardActive();
    this.saveSoon = true;
    this.snapCamera();
    this.hud.showMessage(`${design.name.toUpperCase()}
on the pad${aboard ? `\n${c.astronaut.name} aboard` : ''}`, 'good', 2);
  }

  /** Put the astronaut aboard the active vessel and fly it (debug helpers and LAUNCH). */
  private boardActive(): void {
    const c = this.crew;
    c.inside = this.rocket;
    c.walking = false;
    c.accent = this.rocket.parts.paint.accent;
    this.syncView();
  }

  /**
   * RESET: recover the vessel being flown and roll out a fresh build of a design (tanks full) on
   * the pad. With `keep`, the vessel being flown stays in the world instead (a new launch from the
   * vessel list). Whatever stands on the pad is recovered (only one vessel fits there) and a wreck
   * is cleared away; every other vessel stays. The editor comes in step 15.
   */
  reset(design: RocketDesign = this.design, keep = false): void {
    this.design = design;
    this.accumulator = 0;
    const earth = this.home.earth;
    const old = this.rocket;
    const aboard = this.crew.inside === old && !old.crashed;
    const fresh = new Rocket(earth, design);
    fresh.placeOnPad(earth, this.time);
    fresh.time = this.time;
    fresh.infiniteFuel = this.creative.infiniteFuel;
    for (const v of [...this.fleet.vessels]) {
      if (!this.fleet.isPending(v) && this.atPad(v)) this.fleet.remove(v);
    }
    this.fleet.setActive(fresh);
    // The old one, if recovered (or if it was standing on the pad: it can't be removed while active, so check again).
    if (!keep || old.crashed || this.fleet.isPending(old) || this.atPad(old)) this.fleet.remove(old);
    // The astronaut aboard the recovered vessel goes aboard the fresh one (RESET is "recover and roll out again").
    if (aboard && !this.fleet.vessels.includes(old)) {
      this.crew.inside = fresh;
      this.crew.accent = fresh.parts.paint.accent;
    }
    this.checkCrew();
    this.padVessel = { height: fresh.parts.height, radius: fresh.parts.stackRadius };
    this.forgetNodeUi();
    this.autoZoom();
    this.particles.clear();
    this.controls.throttle = 0;
    this.resetTimer = -1;
    this.liftoffTime = -1;
    this.launched = false;
    this.orbitAnnounced = false;
    this.accumulator = 0;
    this.patches = [];
    this.viewPaths = [];
    this.clock.stopWarp();
    this.hud.showSkipMenu(false);
    this.syncView();
    this.hud.clearMessage();
    this.setMap(false);
  }

  /** Open or close the ☰ menu (☰ or Esc); from the save-picker, close that instead. */
  toggleMenu(): void {
    if (this.hooks.savesOpen()) {
      this.hooks.closeSaves();
      return;
    }
    this.vessels.setOpen(false);
    this.refreshMenu();
    this.menu.setOpen(!this.menu.open);
  }

  private refreshMenu(): void {
    this.menu.update({ creative: this.creative, device: this.device, slot: this.hooks.slotName() });
  }

  /** Advance the game by dt seconds and draw it. */
  frame(dt: number): void {
    const start = performance.now();
    // Time away that the frame loop never saw (the tab was hidden, the computer slept): the
    // world carried on, so catch it up.
    const real = now();
    if (this.lastReal > 0 && real - this.lastReal > AWAY_GAP) this.returnAfter(real - this.lastReal - dt);
    this.lastReal = real;
    // The editor covers the game: the world runs on, but the keys belong to the editor and
    // there is nothing to draw.
    const editing = this.hooks.editorOpen();
    this.controls.enabled = !editing;
    this.update(dt);
    if (!editing) this.draw();
    this.measure(start);
  }

  /**
   * The frame-time readout (☰ › THIS DEVICE › Show frame time), for the S23 pass: frames per
   * second, and the average and worst time the game spent on a frame (simulation and drawing;
   * the browser's own compositing comes on top), every half second.
   */
  private measure(start: number): void {
    if (!this.device.showFrameTime) return;
    const p = this.perf;
    const end = performance.now();
    const work = end - start;
    p.frames++;
    p.work += work;
    p.worst = Math.max(p.worst, work);
    if (p.since === 0) p.since = start;
    if (end - p.since >= 500) {
      const fps = (p.frames * 1000) / (end - p.since);
      this.hud.setPerf(`${fps.toFixed(0)} fps · ${(p.work / p.frames).toFixed(1)} ms (worst ${p.worst.toFixed(0)})`);
      Object.assign(p, { frames: 0, work: 0, worst: 0, since: end });
    }
  }

  /**
   * Advance the game by dt seconds of real time. `paintClouds` = false skips painting new
   * cloud pictures. Universe time moves on by dt × the warp speed (none while paused).
   */
  update(dt: number, paintClouds = true): void {
    const clock = this.clock;
    this.controls.update(dt);
    // (Read after the controls: the STAGE button may have just fired.)
    const r = this.rocket;
    const walking = this.crew.walking;
    if (!r.crashed && r.commandable && !walking) {
      r.throttle = this.controls.throttle;
      r.turn = this.controls.turn;
    } else {
      // Debris, a probe without power, or nobody at the controls (the player is walking).
      r.turn = 0;
    }

    // On-rails warp needs the engine off and the rocket on rails or landed (and an astronaut on
    // foot standing still); drop to 1× if not.
    if (clock.enforce(this.canWarp) && !r.crashed) this.hud.showMessage('WARP STOPPED', 'good', 1.5);
    const udt = clock.tick(dt);

    if (clock.warping && clock.warpKind === 'rails') {
      // On rails, jump straight to the new time instead of stepping the physics.
      const done = r.jump(udt, clock.time - udt);
      if (done < udt - 1e-9) {
        clock.giveBack(udt - done);
        clock.stopWarp();
        this.hud.showMessage(`WARP STOPPED\n${this.body.air ? 'entering the air' : 'near the ground'}`, 'good', 2);
      }
      this.accumulator = 0;
      r.time = clock.time;
    } else {
      // Fixed time step: the physics always advances in 1/120 s slices, whatever the frame
      // rate. Physics warp just means more slices per frame.
      this.accumulator += udt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_DT && steps < MAX_STEPS) {
        this.accumulator -= PHYSICS_DT;
        // The active vessel and every vessel in its physics bubble.
        this.fleet.step(PHYSICS_DT, clock.time - this.accumulator);
        steps++;
      }
      if (steps === MAX_STEPS) {
        // Too far behind: the universe waits for the simulation (see UniverseClock).
        clock.giveBack(this.accumulator);
        this.accumulator = 0;
      }
    }
    // The astronaut on foot: walking under the player's control, or standing where they are.
    const crew = this.crew;
    if (!crew.inside) {
      const a = crew.astronaut;
      const input = walking ? (this.debugWalk ?? { dir: this.controls.walk, run: this.controls.running, jump: this.jumpQueued }) : STAND;
      if (udt > 0 && !(a.still && input.dir === 0 && !input.jump)) a.step(udt, input);
    }
    this.jumpQueued = false;
    // Vessels outside the bubble: brought up to time, or their flight finished at once.
    this.fleet.update(this.physicsTime);
    this.autoDeleteDebris();
    this.syncView();
    this.handleEvents();
    this.checkCrew();

    const active = this.rocket;
    if (!active.crashed && !this.crew.walking) this.particles.emitExhaust(this.view, udt);
    for (const v of this.visibleOthers) if (!v.crashed && v.thrust > 0) this.particles.emitExhaust(this.viewOf(v), udt);
    this.particles.update(udt, this.body);
    this.clouds.update(this.time);
    const cam = this.renderer.cam;
    if (paintClouds && this.body === this.home.earth) this.renderer.weather.pump(4, arcOf(cam.x, cam.y), this.time);

    if (this.resetTimer >= 0) {
      this.resetTimer -= udt;
      if (this.resetTimer < 0) {
        // The astronaut died in the crash: a new one appears next to the VAB (astronaut.md, "Danger").
        const lost = this.crew.inside === active && active.crashed;
        if (lost) this.crew.inside = null;
        this.reset();
        if (lost) this.newAstronaut(true);
      }
    }

    const flying = !this.crew.walking && !active.landed && !active.crashed;
    const turn = this.turn;
    const now = this.physicsTime;
    this.pullHandle(dt);
    if (flying) {
      this.legs = planPath(active.body, active, now, active.nodes, MAX_PATCHES, this.retargetFrom);
      if (this.retargetFrom < Infinity) this.nodeBest = Infinity;
      this.retargetFrom = Infinity;
    } else {
      this.legs = [];
    }
    this.patches = this.legs.flat();
    // Near the ground the path is drawn over the ground the rocket will fly over; on the map,
    // as the orbit is in space.
    this.viewPaths = this.patches.map((p) => placePatch(p, active.body, now, turn, this.mapBlend < 0.5));
    this.updateNodes(flying, now, turn);
    this.placed = this.placeBodies(now, turn);
    this.mapMarks = this.mapBlend > 0.05 || this.mapMode ? this.buildMarks(now, turn) : [];
    this.hud.setMapPick(this.mapMode && this.mapPick ? (this.mapPick === 'astronaut' ? this.crew.astronaut.name : this.mapPick.name) : null);
    this.ghosts = findGhosts(this.patches, now).map((g) => {
      const at = g.body.relativeTo(active.body, now + g.time);
      const [x, y] = toSurface(at.x, at.y, turn);
      return { ...g, x, y };
    });
    this.updateCamera(dt);
    this.updateHud(dt);
    this.vesselsTimer -= dt;
    if (this.vessels.open && this.vesselsTimer <= 0) {
      this.vesselsTimer = 0.5;
      this.vessels.update(this.vesselRows());
    }
    // Autosave every AUTOSAVE_INTERVAL real seconds, and at key moments.
    this.autosaveTimer -= dt;
    if (this.autosaveTimer <= 0 || this.saveSoon) {
      this.autosaveTimer = AUTOSAVE_INTERVAL;
      this.saveSoon = false;
      this.hooks.save();
    }
  }

  /** Next SAS mode for the active vessel (off, hold, prograde, retrograde). */
  private cycleSas(): void {
    const r = this.rocket;
    if (!r.parts.hasSas || r.crashed) return;
    // NODE only while there is a maneuver node to point at.
    const modes = SAS_MODES.filter((m) => m !== 'node' || r.nodes.length > 0);
    r.setSas(modes[(modes.indexOf(r.sas) + 1) % modes.length]);
  }

  /** Open the active vessel's packed parachutes (anyone aboard, or a powered probe core, can). */
  private openChutes(): void {
    const r = this.rocket;
    if (!r.commandable || r.crashed) return;
    r.openChutes();
  }

  /** Fire the active vessel's next stage; what drops away becomes vessels of its own. On foot, Space jumps instead. */
  stage(): void {
    if (this.crew.walking) {
      this.jumpQueued = true;
      return;
    }
    const r = this.rocket;
    if (!r.commandable || r.crashed) return;
    if (this.fleet.stage()) {
      this.saveSoon = true;
      this.hud.showMessage(r.stagesLeft > 0 ? `STAGE ${r.nextStage - 1}` : 'LAST STAGE', 'good', 1.2);
      this.syncView();
    }
  }

  /** Fly another vessel (from the vessel list). */
  private switchTo(id: number): void {
    if (id === ASTRONAUT_ROW) {
      this.walkTo();
      return;
    }
    const v = this.byId(id);
    if (!v) return;
    const from = this.body;
    // While walking, the active vessel is not being flown: switching to it just takes its controls.
    if (!(this.crew.walking && v === this.rocket) && !this.fleet.switchTo(v, this.physicsTime)) return;
    // The astronaut stays where they are (standing still, if on foot).
    this.crew.walking = false;
    this.forgetNodeUi();
    this.autoZoom();
    this.vessels.setOpen(false);
    if (v.body !== from) this.particles.clear();
    this.controls.throttle = v.throttle;
    this.clock.stopWarp();
    this.launched = true;
    this.resetTimer = -1;
    this.patches = [];
    this.viewPaths = [];
    this.mapFocus = null;
    // Don't announce an orbit the vessel was already in.
    this.orbitAnnounced = true;
    this.syncView();
    this.snapCamera();
    this.hud.showMessage(`${v.name.toUpperCase()}`, 'good', 1.5);
  }

  /** The next (+1) or previous (−1) vessel in the vessel list's order that can be switched to (the [ and ] keys). */
  private cycleVessel(dir: 1 | -1): void {
    const rows = this.vesselRows();
    const here = Math.max(0, rows.findIndex((r) => r.active));
    for (let k = 1; k < rows.length; k++) {
      const row = rows[(here + dir * k + rows.length * k) % rows.length];
      if (row.canSwitch) {
        this.switchTo(row.id);
        return;
      }
    }
  }

  /** Remove a vessel from the game (creative mode: any vessel, anywhere). Recovering the active one rolls out a new one. */
  private recover(id: number): void {
    if (id === ASTRONAUT_ROW) {
      // Creative mode: bring the astronaut on foot back to the VAB (the rescue for a stranded one).
      const old = this.crew.astronaut;
      this.crew.astronaut = this.spawnAstronaut(old.serial);
      this.crew.astronaut.name = old.name;
      this.particles.clear();
      this.syncView();
      this.snapCamera();
      this.vessels.update(this.vesselRows());
      return;
    }
    const v = this.byId(id);
    if (!v) return;
    if (v === this.rocket) {
      // Recovering the vessel being flown: a fresh one goes on the pad.
      this.reset();
      this.vessels.setOpen(false);
    } else {
      this.fleet.remove(v);
    }
    this.vessels.update(this.vesselRows());
  }

  /** The vessel list's rows: the active vessel first, then the rest as they were added. */
  private vesselRows(): VesselRow[] {
    const a = this.rocket;
    const list = [a, ...this.fleet.vessels.filter((v) => v !== a)];
    const c = this.crew;
    const rows: VesselRow[] = [];
    if (!c.inside) {
      // The astronaut on foot has a row of their own (switch to: walk them).
      rows.push({
        id: ASTRONAUT_ROW,
        name: c.astronaut.name,
        where: `${c.walking ? 'walking' : 'standing'} · ${c.astronaut.body.name}`,
        active: c.walking,
        activeLabel: 'WALKING',
        canSwitch: !c.walking,
        debris: false,
      });
    }
    return rows.concat(list.map((v) => {
      const state = this.fleet.stateOf(v);
      const what = { landed: 'landed', rails: 'coasting', flying: 'flying', pending: 'finishing its flight', destroyed: 'destroyed' }[state];
      let where = v.body.name;
      if (v !== a && v.body === a.body && state !== 'pending') where = `${formatDistance(Math.hypot(v.x - a.x, v.y - a.y))} away`;
      return {
        id: this.idOf(v),
        name: v.name,
        where: `${what} · ${v === a ? v.body.name : where}${c.inside === v ? ` · ${c.astronaut.name} aboard` : ''}`,
        active: v === a && !c.walking,
        canSwitch: state !== 'pending' && state !== 'destroyed' && (v !== a || c.walking),
        debris: this.fleet.isDebris(v),
      };
    }));
  }

  /**
   * Keep the astronaut in step with the vessels: if the vessel they are in was destroyed while
   * nobody watched it, they died with it; if it was recovered, they are back by the VAB. (A crash
   * of the vessel being flown is handled at its reset, a few seconds later.)
   */
  private checkCrew(): void {
    const c = this.crew;
    const v = c.inside;
    if (!v) return;
    if (v.crashed && v !== this.rocket) {
      const name = c.astronaut.name;
      this.newAstronaut(false);
      this.hud.showMessage(`${name.toUpperCase()} WAS LOST\n${this.crew.astronaut.name} is at the VAB`, 'bad', 3);
    } else if (!v.crashed && !this.fleet.vessels.includes(v)) {
      // Recovered: home to the VAB.
      const old = c.astronaut;
      c.astronaut = this.spawnAstronaut(old.serial);
      c.astronaut.name = old.name;
      c.inside = null;
    }
  }

  /** The astronaut died: a new astronaut (a new person) appears next to the VAB; `walk` = the player takes them over. */
  private newAstronaut(walk: boolean): void {
    const c = this.crew;
    const a = this.spawnAstronaut(c.astronaut.serial + 1);
    this.crew = { astronaut: a, inside: null, walking: walk, accent: c.accent };
    this.saveSoon = true;
    this.syncView();
    if (walk) {
      this.setMap(false);
      this.snapCamera();
      this.hud.showMessage(`NEW ASTRONAUT\n${a.name}`, 'good', 3);
    }
  }

  /**
   * What the context button does here, if anything (astronaut.md, "Getting in and out"): on foot,
   * BOARD a landed crewed vessel close by, or ENTER VAB in front of it; aboard a landed vessel,
   * GET OUT.
   */
  private contextAction(): { label: string; run: () => void } | null {
    const c = this.crew;
    if (c.walking) {
      const a = c.astronaut;
      if (!a.grounded) return null;
      const v = this.boardable();
      if (v) return { label: `BOARD ${v.name.toUpperCase()}`, run: () => this.board(v) };
      if (a.body === this.home.earth && Math.abs(wrapDelta(a.s, VAB_S, CIRCUMFERENCE)) <= ASTRONAUT.vabReach) {
        return { label: 'ENTER VAB', run: () => this.hooks.openEditor() };
      }
      return null;
    }
    const r = this.rocket;
    if (c.inside === r && r.landed && !r.crashed) return { label: 'GET OUT', run: () => this.getOut() };
    return null;
  }

  /** The nearest landed, crewed vessel the walking astronaut is standing at the base of, if any. */
  private boardable(): Rocket | null {
    const a = this.crew.astronaut;
    const body = a.body;
    let best: Rocket | null = null;
    let bestGap = Infinity;
    for (const v of this.fleet.visibleOn(body)) {
      if (!v.landed || v.crashed || !v.parts.crewed) continue;
      const d = Math.abs(wrapDelta(a.s, this.arcOfVessel(v), 2 * Math.PI * body.radius));
      const gap = d - halfWidth(v);
      if (gap <= ASTRONAUT.boardReach && gap < bestGap) {
        best = v;
        bestGap = gap;
      }
    }
    return best;
  }

  /** The walking astronaut gets into vessel `v` (landed, close by), and the player flies it. */
  private board(v: Rocket): void {
    const c = this.crew;
    if (v !== this.rocket && !this.fleet.switchTo(v, this.physicsTime)) return;
    c.inside = v;
    c.walking = false;
    c.accent = v.parts.paint.accent;
    this.autoZoom();
    this.controls.throttle = v.throttle;
    this.clock.stopWarp();
    this.resetTimer = -1;
    // Standing on the pad, it hasn't been launched yet (READY); anywhere else it has (LANDED).
    this.launched = !this.atPad(v);
    this.patches = [];
    this.viewPaths = [];
    this.mapFocus = null;
    this.orbitAnnounced = true;
    this.saveSoon = true;
    this.syncView();
    this.hud.showMessage(`${c.astronaut.name.toUpperCase()}\naboard ${v.name}`, 'good', 1.6);
  }

  /** The astronaut gets out of the landed vessel being flown, onto the ground beside it, and the player walks them. */
  private getOut(): void {
    const r = this.rocket;
    const c = this.crew;
    const a = c.astronaut;
    const body = r.body;
    const s0 = this.arcOfVessel(r);
    const off = halfWidth(r) + 1.2;
    // Beside the vessel, on the left (towards the VAB on the pad); the right if that is water or too steep.
    a.body = body;
    const ok = (s: number): boolean => !a.deepWaterAt(s) && Math.abs(a.slopeAt(s)) < Math.tan(ASTRONAUT.maxSlope);
    const s = [s0 - off, s0 + off].find(ok);
    if (s === undefined) {
      this.hud.showMessage("CAN'T GET OUT\nno ground to stand on", 'bad', 2);
      return;
    }
    a.standAt(body, s);
    a.facing = s < s0 ? -1 : 1;
    c.inside = null;
    c.walking = true;
    c.accent = r.parts.paint.accent;
    this.autoZoom();
    r.throttle = 0;
    this.controls.throttle = 0;
    this.clock.stopWarp();
    this.patches = [];
    this.viewPaths = [];
    this.saveSoon = true;
    this.syncView();
    this.hud.showMessage(`${a.name.toUpperCase()}\non foot`, 'good', 1.6);
  }

  /** Walk the astronaut on foot again (their row in the vessel list); the vessel being flown is left as it is. */
  private walkTo(): void {
    const c = this.crew;
    if (c.inside || c.walking) return;
    const from = this.body;
    c.walking = true;
    this.autoZoom();
    this.vessels.setOpen(false);
    this.clock.stopWarp();
    if (c.astronaut.body !== from) this.particles.clear();
    this.patches = [];
    this.viewPaths = [];
    this.mapFocus = null;
    this.syncView();
    this.snapCamera();
    this.hud.showMessage(c.astronaut.name.toUpperCase(), 'good', 1.5);
  }

  /** Every body except the camera's, placed in the camera body's surface frame at universe time t. */
  private placeBodies(t: number, turn: number): PlacedBody[] {
    const ref = this.body;
    const out: PlacedBody[] = [];
    const s: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const body of this.home.system.bodies) {
      if (body === ref) continue;
      body.relativeTo(ref, t, s);
      const [x, y] = toSurface(s.x, s.y, turn);
      out.push({ body, x, y });
    }
    return out;
  }

  draw(): void {
    const r = this.rocket;
    this.renderer.draw({
      time: this.time,
      system: this.home.system,
      body: this.body,
      others: this.placed,
      rocket: this.crew.walking ? null : this.view,
      astronaut: this.astronautView,
      vessels: this.visibleOthers.map((v) => this.viewOf(v)),
      pad: this.padVessel,
      particles: this.particles,
      paths: this.viewPaths,
      ghosts: this.ghosts,
      map: this.mapBlend,
      marks: this.mapMarks,
      turn: this.turn,
      liftoffAge: this.liftoffTime < 0 ? -1 : this.time - this.liftoffTime,
      safeBottom: this.viewport.safeBottom,
      flying: !this.crew.walking && !r.landed && !r.crashed,
      nodes: this.crew.walking ? [] : this.nodeMarks,
      nodeAngle: this.crew.walking ? null : this.nodeDialAngle,
    });
  }

  private handleEvents(): void {
    const r = this.rocket;
    for (const e of r.events) {
      if (e.type === 'liftoff' || e.type === 'touchdown' || e.type === 'broke' || e.type === 'crash') this.saveSoon = true;
      if (e.type === 'liftoff') {
        if (!this.launched) {
          this.liftoffTime = this.time;
          this.hud.showMessage('LIFTOFF', 'good', 1.6);
        }
        this.launched = true;
      } else if (e.type === 'touchdown') {
        this.orbitAnnounced = false;
        this.hud.showMessage(`TOUCHDOWN\n${e.speed.toFixed(1)} m/s`, 'good', 2.5);
      } else if (e.type === 'flameout') {
        this.hud.showMessage('OUT OF FUEL', 'bad', 2.5);
      } else if (e.type === 'soi') {
        // The drawing frame moves to the new body: the smoke left behind would jump with it.
        this.particles.clear();
        this.orbitAnnounced = false;
        const into = e.to === e.from.parent ? `left the ${e.from.name}'s sphere of influence` : 'entered its sphere of influence';
        this.hud.showMessage(`${e.to.name.toUpperCase()}\n${into}`, 'good', 3);
      } else if (e.type === 'powerOut') {
        this.hud.showMessage(r.parts.crewed ? 'OUT OF POWER\nno SAS or reaction wheels' : 'OUT OF POWER\nno control until the panels charge it', 'bad', 3);
      } else if (e.type === 'broke') {
        for (const [x, y] of e.points) {
          const [sx, sy] = toSurface(x, y, this.turn);
          this.particles.burst(sx, sy, this.view.vx, this.view.vy);
        }
        this.hud.showMessage(`${brokeName(e.parts)} BROKE\nhit at ${e.speed.toFixed(0)} m/s`, 'bad', 2.5);
      } else if (e.type === 'chuteOpen') {
        this.hud.showMessage(e.count > 1 ? 'PARACHUTES OPEN' : 'PARACHUTE OPEN', 'good', 1.6);
      } else if (e.type === 'chuteTorn') {
        this.hud.showMessage(`PARACHUTE TORN\nopened at ${e.speed.toFixed(0)} m/s`, 'bad', 2.5);
      } else if (this.crew.walking) {
        // The vessel left flying when the player went back to the astronaut: it stays a wreck
        // until the player flies something else (nobody aboard, so nobody is lost).
        this.hud.showMessage(`${r.name.toUpperCase()} DESTROYED\n${e.speed.toFixed(0)} m/s`, 'bad', 2.5);
      } else {
        this.particles.explode(this.view);
        this.controls.throttle = 0;
        this.resetTimer = RESET_DELAY;
        const lost = this.crew.inside === r ? `\n${this.crew.astronaut.name} was lost` : '';
        this.hud.showMessage(`CRASHED\nhit the ground at ${e.speed.toFixed(0)} m/s${lost}`, 'bad', RESET_DELAY);
      }
    }
    r.events.length = 0;
    // Other vessels' own events aren't announced; their crashes come through the fleet below.
    for (const v of this.fleet.vessels) v.events.length = 0;
    for (const e of this.fleet.events) {
      if (e.type !== 'destroyed') continue;
      this.saveSoon = true;
      const v = e.vessel;
      if (v.body === this.body) {
        // A view just for the explosion (the vessel is already gone from the fleet).
        const w = new RocketView();
        w.update(v, this.turn);
        this.particles.explode(w);
      }
      if (!this.fleet.isDebris(v)) this.hud.showMessage(`${v.name.toUpperCase()} DESTROYED\n${e.speed.toFixed(0)} m/s`, 'bad', 2.5);
    }
    this.fleet.events.length = 0;
  }

  private status(): [string, StatusKind] {
    if (this.crew.walking) {
      const b = this.crew.astronaut.body;
      return [b === this.home.earth ? 'ON FOOT' : `ON FOOT · ${b.name.toUpperCase()}`, ''];
    }
    const r = this.rocket;
    if (r.crashed) return ['CRASHED', 'bad'];
    if (r.landed) return this.launched ? ['LANDED', 'good'] : ['READY', ''];
    const b = r.body;
    const o = this.patches[0]?.orbit ?? orbitFromState(r, b.mu);
    const safe = b.railsHeight;
    // Away from Earth, say which body the orbit is round.
    const at = b === this.home.earth ? '' : ` · ${b.name.toUpperCase()}`;
    if (!o.bound || o.apoapsis > b.soi) return [`ESCAPE${at}`, 'warn'];
    if (o.periapsis - b.radius > safe) return [`ORBIT${at}`, 'good'];
    if (r.altitude > safe) return [`SUBORBITAL${at}`, 'warn'];
    return [`FLYING${at}`, ''];
  }

  private updateHud(dt: number): void {
    const act = this.contextAction();
    this.hud.setAction(act ? act.label : null);
    this.hud.setWalking(this.crew.walking);
    if (this.crew.walking) {
      // On foot: height of the feet, speed along the ground and up; the flight panels are hidden.
      const a = this.crew.astronaut;
      this.hud.update({
        altitude: a.h,
        speed: Math.hypot(a.vs, a.vh),
        orbital: false,
        vertical: a.vh,
        horizontal: Math.abs(a.vs),
        apoapsis: null,
        periapsis: null,
      });
      const [text, kind] = this.status();
      this.hud.setStatus(text, kind);
      this.hud.setTime({
        clock: formatUniverseTime(this.clock.time),
        rate: this.clock.rate,
        physics: this.clock.warpKind === 'physics',
        paused: this.clock.paused,
        canSkip: this.canWarp,
      });
      this.hud.tick(dt);
      return;
    }
    const r = this.rocket;
    const v = this.view;
    const radius = v.radius;
    // A wrecked rocket isn't going anywhere.
    const k = r.crashed ? 0 : 1;
    // Speeds as the dial shows them: relative to the ground in the air, to the stars above it.
    const vertical = (k * (v.x * v.navVx + v.y * v.navVy)) / radius;
    const horizontal = (k * Math.abs(v.x * v.navVy - v.y * v.navVx)) / radius;
    const o = this.patches[0]?.orbit;
    const R = r.body.radius;
    this.hud.update({
      altitude: r.altitude,
      speed: k * Math.hypot(v.navVx, v.navVy),
      orbital: v.navOrbital,
      vertical,
      horizontal,
      apoapsis: o ? (o.bound ? o.apoapsis - R : Infinity) : null,
      periapsis: o ? o.periapsis - R : null,
    });
    const [text, kind] = this.status();
    this.hud.setStatus(text, kind);
    if (text.startsWith('ORBIT') && !this.orbitAnnounced) {
      this.orbitAnnounced = true;
      this.hud.showMessage('ORBIT ACHIEVED', 'good', 3);
    }
    this.hud.setThrottle(r.crashed || !r.commandable ? 0 : this.controls.throttle);
    const parts = r.parts;
    const capacity = parts.fuelCapacity;
    // Δv: every stage left, each burnt in turn with the air where the vessel is now.
    const deltaV = r.infiniteFuel ? Infinity : r.crashed ? 0 : parts.stageDeltaV(v.air, r.nextStage).reduce((s, d) => s + d, 0);
    this.hud.setFuel({ share: capacity > 0 ? parts.reachableFuel / capacity : 0, deltaV });
    this.hud.setStage(r.commandable && !r.crashed ? r.stagesLeft : 0, this.controls.stageProgress, nextStageWhat(r));
    const store = parts.chargeCapacity;
    this.hud.setPower({ share: store > 0 ? parts.charge / store : null, left: r.powerLeft, infinite: r.infiniteFuel });
    this.hud.setSas({ mode: r.sas.toUpperCase(), shown: parts.hasSas && !r.crashed, works: r.sasWorks });
    this.hud.setChutes(r.commandable && !r.crashed ? parts.packedChutes.length : 0);
    const clock = this.clock;
    this.hud.setTime({
      clock: formatUniverseTime(clock.time),
      rate: clock.rate,
      physics: clock.warpKind === 'physics',
      paused: clock.paused,
      canSkip: this.canWarp,
    });
    this.hud.tick(dt);
  }

  private updateCamera(dt: number): void {
    const cam = this.renderer.cam;
    const body = this.body;
    const R = body.radius;
    const onEarth = body === this.home.earth;
    // What the camera follows: the astronaut while walking (their middle), else the vessel being flown.
    const walker = this.crew.walking ? this.astronautView : null;
    const [px, py] = this.focusPoint();
    const s = Math.atan2(px, py) * R;
    let clearance: number;
    let ground: number;
    if (walker) {
      clearance = this.crew.astronaut.clearance;
      ground = WALK_VIEW;
    } else {
      // Height of the rocket's base above the ground below it.
      const parts = this.view.parts;
      clearance = this.view.radius - (R + body.terrain.groundHeight(s)) - (parts.comB - parts.bottom);
      ground = Math.max(GROUND_VIEW_MIN, GROUND_VIEW_PER_HEIGHT * parts.height);
    }

    // Gentle auto-zoom (ui-mobile.md, "Camera"): out smoothly as the vessel climbs and speeds up,
    // back in as it comes down to land. The smoothing is done on the logarithm, so it feels even.
    // Once the player pinches, the zoom is theirs until they switch vessel.
    const k = 1 - Math.exp(-dt * 2.5);
    let speed = 0;
    if (!walker && !this.rocket.landed) {
      const r = this.rocket;
      const [gx, gy] = groundVelocity(r.x, r.y, r.body.turnRate);
      speed = Math.hypot(r.vx - gx, r.vy - gy);
    }
    const autoZoom = cam.height / (ground + 2.2 * Math.max(0, clearance - 0.8 * ground) + CAMERA_SPEED_VIEW * speed);
    this.autoZoomNow = autoZoom;
    if (!this.zoomPinned) this.followZoomLog += (Math.log(autoZoom) - this.followZoomLog) * k;
    const followZoom = clamp(Math.exp(this.followZoomLog) * this.userZoom, 1e-7, MAX_ZOOM);
    this.followZoomNow = followZoom;

    // On the pad, slide the view towards the VAB; centre on the rocket once it climbs, moves
    // away, or the player zooms in close (then the VAB wouldn't fit anyway).
    const nearPad = onEarth && !walker ? 1 - smoothstep(60, 260, Math.abs(wrapDelta(s, PAD_S, CIRCUMFERENCE))) : 0;
    const shift = nearPad * (1 - smoothstep(10, 240, clearance)) * (1 - smoothstep(1.2, 2.5, followZoom / autoZoom));
    const offset = ((PAD_VIEW_SHIFT * cam.width) / followZoom) * shift;
    const up = Math.atan2(py, px);
    let tx = px + offset * Math.sin(up);
    let ty = py - offset * Math.cos(up);
    let worldZoom = followZoom;

    // A new game's opening shot: the VAB and the pad together, then in to the astronaut. Walking,
    // pinching or anything that changes what the camera follows ends it.
    if (this.intro >= 0) {
      if (dt < 1) this.intro += dt;
      if (walker && this.controls.walk !== 0) this.intro = -1;
      const w = this.intro < 0 ? 0 : 1 - smoothstep(CAMERA_INTRO_HOLD, CAMERA_INTRO_HOLD + CAMERA_INTRO_EASE, this.intro);
      if (w <= 0) this.intro = -1;
      else {
        const sMid = (PAD_S + VAB_S) / 2;
        const ER = this.home.earth.radius;
        const rMid = ER + this.home.earth.terrain.groundHeight(sMid) + 25;
        const wide = cam.width / (Math.abs(PAD_S - VAB_S) + 140);
        const e = smoothstep(0, 1, w);
        tx = mix(tx, rMid * Math.sin(sMid / ER), e);
        ty = mix(ty, rMid * Math.cos(sMid / ER), e);
        worldZoom = Math.exp(mix(Math.log(followZoom), Math.log(wide), e));
      }
    }

    // The map: centred on the focused body (or on the rocket's body, fitting its whole path),
    // zoomed to fit, then the player's pinch on top, from one orbit out to the whole system.
    const [fx, fy, extent] = this.mapTarget();
    const half = Math.min(cam.width, cam.height) * 0.47;
    const mapZoom = half / extent;
    this.mapZoomLog += (Math.log(mapZoom) - this.mapZoomLog) * k;
    const systemSize = Math.max(...this.home.system.bodies.map((x) => x.farthest + (Number.isFinite(x.soi) ? x.soi : 0)));
    const mapZoomNow = clamp(Math.exp(this.mapZoomLog) * this.mapUserZoom, (0.4 * half) / systemSize, 0.25);
    // Keep the pinch within those limits, so zooming back the other way responds at once.
    this.mapUserZoom = mapZoomNow / Math.exp(this.mapZoomLog);
    this.focusBlend = Math.min(1, this.focusBlend + dt * 2.5);
    const fb = smoothstep(0, 1, this.focusBlend);
    // The player's drag, kept in space so it stays put while the planet turns under the map.
    const [panX, panY] = toSurface(this.mapPan[0], this.mapPan[1], this.turn);
    const mx = mix(this.focusFrom[0], fx, fb) + panX;
    const my = mix(this.focusFrom[1], fy, fb) + panY;

    // Map view: blend to the map, north up in space: the map turns with the stars, so orbits
    // stay still on screen and the planet turns under them.
    this.mapBlend += ((this.mapMode ? 1 : 0) - this.mapBlend) * (1 - Math.exp(-dt * 4));
    const b = smoothstep(0, 1, this.mapBlend);
    const turn = this.turn;
    cam.x = mix(tx, mx, b);
    cam.y = mix(ty, my, b);
    cam.zoom = clamp(Math.exp(mix(Math.log(worldZoom), Math.log(mapZoomNow), b)), 1e-7, MAX_ZOOM);
    const followUp = Math.atan2(ty, tx);
    cam.up = followUp + wrapAngle(Math.PI / 2 + turn - followUp) * b;
    cam.skyTurn = turn;
    cam.anchor = mix(mix(0.6, 0.5, smoothstep(50, 500, clearance)), 0.5, b);
    const shake = this.particles.shake;
    cam.shakeX = (Math.random() - 0.5) * 2 * shake;
    cam.shakeY = (Math.random() - 0.5) * 2 * shake;
    cam.refresh();
  }

  /** What the camera follows, in its surface frame: the walking astronaut's middle, or the vessel being flown. */
  private focusPoint(): [number, number] {
    const a = this.crew.walking ? this.astronautView : null;
    if (!a) return [this.view.x, this.view.y];
    const r = Math.hypot(a.x, a.y);
    const mid = ASTRONAUT.height / 2;
    return [a.x + (a.x / r) * mid, a.y + (a.y / r) * mid];
  }

  /** Where the map looks (camera frame) and how far from there it must show (m). */
  private mapTarget(): [number, number, number] {
    const focus = this.mapFocus;
    const ref = this.body;
    if (!focus) {
      // The rocket's body, with the whole predicted path in view.
      const [px, py] = this.focusPoint();
      let far = Math.max(Math.hypot(px, py) * 1.15, ref.radius + ref.railsHeight + 150);
      for (const p of this.viewPaths) {
        for (let i = 0; i < p.points.length; i += 2) far = Math.max(far, Math.hypot(p.points[i], p.points[i + 1]));
      }
      return [0, 0, far * 1.02];
    }
    const placed = this.placed.find((p) => p.body === focus);
    const [x, y] = placed ? [placed.x, placed.y] : [0, 0];
    const extent = Number.isFinite(focus.soi)
      ? Math.max(focus.soi, 3 * focus.radius)
      : 1.1 * Math.max(...focus.children.map((c) => c.farthest));
    return [x, y, extent];
  }

  /**
   * A tap on the game (CSS pixels from the top left). On the map, tapping a body centres the
   * map on it; tapping the rocket goes back to following the rocket's own body and path.
   */
  tap(sx: number, sy: number): void {
    if (!this.mapMode) return;
    // A tap on the predicted path places a maneuver node there (a tap on a node or a handle was
    // taken by pressNode); anywhere else lets go of the selected node.
    if (this.placeNodeAt(sx, sy)) return;
    this.selectedNode = null;
    const cam = this.renderer.cam;
    // A vessel or the astronaut: pick it (its name and SWITCH TO show) and centre on its body.
    let mark: (typeof this.mapMarks)[number] | null = null;
    let markDist = 22;
    for (const m of this.mapMarks) {
      const [px, py] = cam.toScreen(m.x, m.y);
      const d = Math.hypot(px - sx, py - sy);
      if (d < markDist) {
        markDist = d;
        mark = m;
      }
    }
    if (mark) {
      this.mapPick = mark.target;
      const body = mark.target === 'astronaut' ? this.crew.astronaut.body : mark.target.body;
      const focus = body === this.body ? null : body;
      if (focus !== this.mapFocus) {
        this.focusFrom = [cam.x, cam.y];
        this.focusBlend = 0;
        this.mapFocus = focus;
        this.mapUserZoom = 1;
        this.mapPan = [0, 0];
      }
      return;
    }
    this.mapPick = null;
    const candidates: { focus: Body | null; x: number; y: number; r: number }[] = [
      { focus: null, x: this.focusPoint()[0], y: this.focusPoint()[1], r: 0 },
      { focus: this.body, x: 0, y: 0, r: this.body.radius },
      ...this.placed.map((p) => ({ focus: p.body, x: p.x, y: p.y, r: p.body.radius })),
    ];
    let best: (typeof candidates)[number] | null = null;
    let bestDist = 26; // a thumb's reach, in CSS pixels outside the disc
    for (const c of candidates) {
      const [px, py] = cam.toScreen(c.x, c.y);
      const d = Math.hypot(px - sx, py - sy) - c.r * cam.zoom;
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (!best || best.focus === this.mapFocus) return;
    this.focusFrom = [cam.x, cam.y];
    this.focusBlend = 0;
    this.mapFocus = best.focus;
    this.mapUserZoom = 1;
    this.mapPan = [0, 0];
  }

  /** Fly (or walk) the vessel or astronaut picked on the map. */
  private switchToPicked(): void {
    const pick = this.mapPick;
    if (!pick) return;
    this.mapPick = null;
    if (pick === 'astronaut') this.switchTo(ASTRONAUT_ROW);
    else if (this.fleet.vessels.includes(pick)) this.switchTo(this.idOf(pick));
  }

  /** The map's icons: every vessel but the one being flown (none still finishing its flight), and the astronaut on foot. */
  private buildMarks(t: number, turn: number): (MapMark & { target: Rocket | 'astronaut' })[] {
    const ref = this.body;
    const out: (MapMark & { target: Rocket | 'astronaut' })[] = [];
    const s: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    const pick = this.mapPick;
    const add = (target: Rocket | 'astronaut', body: Body, x: number, y: number, mark: Omit<MapMark, 'x' | 'y' | 'picked'>): void => {
      body.relativeTo(ref, t, s);
      const [px, py] = toSurface(s.x + x, s.y + y, turn);
      out.push({ ...mark, x: px, y: py, picked: pick === target, target });
    };
    for (const v of this.fleet.vessels) {
      if ((v === this.rocket && !this.crew.walking) || v.crashed || this.fleet.isPending(v)) continue;
      add(v, v.body, v.x, v.y, { name: v.name, kind: this.fleet.isDebris(v) ? 'debris' : 'vessel', accent: v.parts.paint.accent });
    }
    const c = this.crew;
    if (!c.inside && !c.walking) {
      const a = c.astronaut;
      const r = a.body.radius + a.h;
      const phi = a.s / a.body.radius;
      const [x, y] = fromSurface(r * Math.sin(phi), r * Math.cos(phi), a.body.turnAt(t));
      add('astronaut', a.body, x, y, { name: a.name, kind: 'astronaut', accent: c.accent });
    }
    // Forget a pick that is gone (recovered, destroyed, or now the one being flown).
    if (pick && !out.some((m) => m.target === pick)) this.mapPick = null;
    return out;
  }

  /** A one-finger drag on the map (CSS pixels): the map moves with the finger. */
  private panMap(dx: number, dy: number): void {
    if (!this.mapMode) return;
    const cam = this.renderer.cam;
    const sinU = Math.sin(cam.up);
    const cosU = Math.cos(cam.up);
    // The camera point moves the other way to the finger (see Camera.toWorld).
    const wx = (-dx * sinU + dy * cosU) / cam.zoom;
    const wy = (dx * cosU + dy * sinU) / cam.zoom;
    const [qx, qy] = fromSurface(wx, wy, this.turn);
    this.mapPan = [this.mapPan[0] + qx, this.mapPan[1] + qy];
  }

  /** A pinch (or the mouse wheel, + and −): the map's zoom, or the world view's, which then stops zooming by itself. */
  private pinch(f: number): void {
    if (this.mapMode) {
      this.mapUserZoom *= f;
      return;
    }
    this.intro = -1;
    if (!this.zoomPinned) {
      this.zoomPinned = true;
      this.followZoomLog = Math.log(this.followZoomNow);
      this.userZoom = 1;
    }
    // From close up out to the whole body on screen (ui-mobile.md, "Camera").
    const cam = this.renderer.cam;
    const widest = Math.min(cam.width, cam.height) / (2.4 * this.body.radius);
    this.followZoomLog = Math.log(clamp(Math.exp(this.followZoomLog) * f, widest, MAX_ZOOM));
  }

  /** Give the world view's zoom back to the camera (a new vessel, or the astronaut). */
  private autoZoom(): void {
    this.intro = -1;
    this.zoomPinned = false;
    this.userZoom = 1;
  }

  /** Creative settings from the ☰ menu (progression.md). Infinite fuel and power goes to every vessel. */
  setCreative(change: Partial<CreativeSettings>): void {
    Object.assign(this.creative, change);
    if (change.infiniteFuel !== undefined) for (const v of this.fleet.vessels) v.infiniteFuel = this.creative.infiniteFuel;
    this.saveSoon = true;
  }

  get creativeSettings(): Readonly<CreativeSettings> {
    return this.creative;
  }

  /**
   * Auto-delete debris (creative): debris goes as soon as it is outside the physics bubble, so a
   * dropped stage is seen falling away and then is gone. While the game is closed this happens at
   * the next frame after catch-up, which changes nothing else (debris touches nothing).
   */
  private autoDeleteDebris(): void {
    if (!this.creative.autoDeleteDebris) return;
    const f = this.fleet;
    for (const v of [...f.vessels]) if (v !== this.rocket && f.isDebris(v) && !f.inBubble(v)) f.remove(v);
  }

  /** Forget the node selection and any drag (another vessel, or a new one). */
  private forgetNodeUi(): void {
    this.selectedNode = null;
    this.nodeDrag = null;
    this.nodeBest = Infinity;
    this.retargetFrom = Infinity;
  }

  /** Mark nodes from `node`'s place on as needing their plan worked out again. */
  private replan(node: ManeuverNode): void {
    const k = this.rocket.nodes.indexOf(node);
    this.retargetFrom = Math.min(this.retargetFrom, Math.max(0, k));
  }

  /**
   * After the path is predicted: the first node's burn (which way to point, done or not), the node
   * panel, and where each node is drawn with its directions.
   */
  private updateNodes(flying: boolean, now: number, turn: number): void {
    const r = this.rocket;
    const nodes = r.nodes;
    r.nodeAngle = null;
    this.nodeMarks = [];
    this.nodeDialAngle = null;
    if (!flying || nodes.length === 0) {
      this.hud.setNode(null);
      return;
    }
    const first = nodes[0];
    const left = burnLeft(first, this.legs[0], now, r, r.body);
    if (left) {
      r.nodeAngle = left.angle;
      // Done when almost nothing is left, or when a burn goes on past the closest it got.
      const editing = this.nodeDrag?.node === first;
      if (!editing && nodeDeltaV(first) >= NODE_DONE) {
        this.nodeBest = Math.min(this.nodeBest, left.total);
        const overshot = r.thrust > 0 && this.nodeBest < 6 * NODE_DONE && left.total > this.nodeBest + NODE_DONE;
        if (left.total < NODE_DONE || overshot) {
          nodes.shift();
          if (this.selectedNode === first) this.selectedNode = null;
          this.nodeBest = Infinity;
          if (nodes.length === 0 && r.sas === 'node') r.setSas('hold');
          this.saveSoon = true;
          this.hud.showMessage(overshot ? `BURN COMPLETE
over by ${left.total.toFixed(1)} m/s` : 'BURN COMPLETE', 'good', 2);
          this.hud.setNode(null);
          return;
        }
      }
      if (r.body === this.body) this.nodeDialAngle = left.angle + turn;
    }

    // The panel: the selected node, or the next one.
    const shown = this.selectedNode && nodes.includes(this.selectedNode) ? this.selectedNode : first;
    const k = nodes.indexOf(shown);
    const dv = k === 0 && left ? left.total : nodeDeltaV(shown);
    const accel = r.parts.maxThrust / r.parts.mass;
    const burn = accel > 0 ? dv / accel : null;
    this.hud.setNode({ index: k, count: nodes.length, deltaV: dv, burn, startsIn: shown.time - (burn ?? 0) / 2 - now });

    // Each node on its plan's first point, with its prograde and radial directions turned as the path is.
    const followGround = this.mapBlend < 0.5;
    nodes.forEach((n, i) => {
      const plan = this.viewPaths.find((p) => p.leg === i + 1);
      if (!plan || plan.points.length < 2) return;
      const dt = Math.max(0, n.time - now);
      const before = stateOnPath(this.legs[i], dt);
      const b = nodeBasis(before && before.body === n.body ? before.state : n.target);
      const rot = turn + (followGround && n.body === r.body ? n.body.turnRate * dt : 0);
      const [px, py] = toSurface(b.px, b.py, rot);
      const [rx, ry] = toSurface(b.rx, b.ry, rot);
      const d = this.nodeDrag;
      this.nodeMarks.push({
        x: plan.points[0],
        y: plan.points[1],
        px,
        py,
        rx,
        ry,
        selected: n === this.selectedNode,
        pull: d && d.node === n ? d.pull : 0,
        pulled: d && d.node === n ? d.handle : null,
      });
    });
  }

  /** While a node's handle is pulled, its Δv changes at a rate that grows with the pull (real time). */
  private pullHandle(dt: number): void {
    const d = this.nodeDrag;
    if (!d || !d.handle || d.pull === 0) return;
    const rate = NODE_DV_RATE * Math.sign(d.pull) * Math.min(9, (d.pull / 40) ** 2);
    const n = d.node;
    if (d.handle === 'prograde') n.prograde += rate * dt;
    else if (d.handle === 'retrograde') n.prograde -= rate * dt;
    else if (d.handle === 'radialOut') n.radial += rate * dt;
    else n.radial -= rate * dt;
    this.replan(n);
    this.saveSoon = true;
  }

  /** The node marks in the same order as the vessel's nodes (null where one isn't drawn). */
  private markOf(n: ManeuverNode): NodeMark | null {
    const k = this.rocket.nodes.indexOf(n);
    const drawn = this.rocket.nodes.filter((_, i) => this.viewPaths.some((p) => p.leg === i + 1));
    const j = drawn.indexOf(n);
    return k >= 0 && j >= 0 ? (this.nodeMarks[j] ?? null) : null;
  }

  /** A finger goes down: on a handle of the selected node, or on a node. True if it is taken as a drag. */
  private pressNode(x: number, y: number): boolean {
    if (this.crew.walking || this.rocket.nodes.length === 0) return false;
    const cam = this.renderer.cam;
    const sel = this.selectedNode ? this.markOf(this.selectedNode) : null;
    if (sel && this.selectedNode) {
      for (const h of nodeHandles(cam, sel)) {
        if (Math.hypot(h.x - x, h.y - y) < 20) {
          this.nodeDrag = { node: this.selectedNode, handle: h.kind, x, y, pull: 0 };
          return true;
        }
      }
    }
    for (const n of this.rocket.nodes) {
      const m = this.markOf(n);
      if (!m) continue;
      const [nx, ny] = cam.toScreen(m.x, m.y);
      if (Math.hypot(nx - x, ny - y) < 18) {
        this.selectedNode = n;
        this.nodeDrag = { node: n, handle: null, x, y, pull: 0 };
        return true;
      }
    }
    return false;
  }

  /** The drag moves: a handle's pull, or the node slid along the path to the nearest point. */
  private dragNode(x: number, y: number): void {
    const d = this.nodeDrag;
    if (!d) return;
    d.x = x;
    d.y = y;
    const cam = this.renderer.cam;
    const m = this.markOf(d.node);
    if (d.handle) {
      if (!m) return;
      const [nx, ny] = cam.toScreen(m.x, m.y);
      const h = nodeHandles(cam, { ...m, pulled: null, pull: 0 }).find((q) => q.kind === d.handle)!;
      d.pull = Math.max(-NODE_HANDLE_PX + 8, Math.min(120, (x - nx) * h.dx + (y - ny) * h.dy - NODE_HANDLE_PX));
      return;
    }
    // Along the path the node is on, worked out without it (so it can slide later as well as earlier).
    const r = this.rocket;
    const k = r.nodes.indexOf(d.node);
    const now = this.physicsTime;
    const legs = planPath(r.body, r, now, r.nodes.slice(0, k), MAX_PATCHES);
    const hit = this.nearestOnPath(legs[legs.length - 1], x, y, 40);
    if (!hit || hit.time < 2) return;
    d.node.time = now + hit.time;
    r.nodes.sort((p, q) => p.time - q.time);
    this.retargetFrom = 0;
    this.saveSoon = true;
  }

  /** The point of a leg nearest a screen point, within `reach` CSS pixels: its time (s from now). */
  private nearestOnPath(leg: readonly Patch[], sx: number, sy: number, reach: number): { time: number } | null {
    const cam = this.renderer.cam;
    const now = this.physicsTime;
    let best: { time: number } | null = null;
    let bestD = reach;
    for (const patch of leg) {
      const p = placePatch(patch, this.rocket.body, now, this.turn, this.mapBlend < 0.5);
      for (let i = 0; i < p.times.length; i++) {
        const [px, py] = cam.toScreen(p.points[2 * i], p.points[2 * i + 1]);
        const dd = Math.hypot(px - sx, py - sy);
        if (dd < bestD) {
          bestD = dd;
          best = { time: p.times[i] };
        }
      }
    }
    return best;
  }

  /** A tap on the map: on the predicted path (any leg), a new node there. True if one was placed. */
  private placeNodeAt(sx: number, sy: number): boolean {
    const r = this.rocket;
    if (this.crew.walking || r.landed || r.crashed || this.patches.length === 0) return false;
    const hit = this.nearestOnPath(this.patches, sx, sy, 14);
    // Not right on the ship (that tap goes back to following it).
    if (!hit || hit.time < 2) return false;
    const n: ManeuverNode = { time: this.physicsTime + hit.time, prograde: 0, radial: 0, body: r.body, target: { x: r.x, y: r.y, vx: r.vx, vy: r.vy } };
    r.nodes.push(n);
    r.nodes.sort((p, q) => p.time - q.time);
    this.replan(n);
    this.selectedNode = n;
    this.saveSoon = true;
    return true;
  }

  /** Delete the selected node, or else the next one. */
  private deleteNode(): void {
    const r = this.rocket;
    const n = this.selectedNode && r.nodes.includes(this.selectedNode) ? this.selectedNode : r.nodes[0];
    if (!n) return;
    const k = r.nodes.indexOf(n);
    r.nodes.splice(k, 1);
    this.retargetFrom = Math.min(this.retargetFrom, k);
    this.selectedNode = null;
    this.nodeDrag = null;
    this.nodeBest = Infinity;
    if (r.nodes.length === 0 && r.sas === 'node') r.setSas('hold');
    this.saveSoon = true;
  }

  /** Debug helper: put the rocket in flight round `body`, coasting, with `place` setting its position and velocity. */
  private coastFrom(body: Body, place: (turn: number) => void): void {
    this.reset();
    this.fleet.clear();
    this.boardActive();
    const r = this.rocket;
    r.body = body;
    place(body.turnAt(this.time));
    r.angle = Math.atan2(r.vy, r.vx);
    r.spin = 0;
    r.touching = false;
    r.landed = false;
    this.launched = true;
    this.liftoffTime = this.time - 30;
    this.orbitAnnounced = true;
    this.controls.throttle = 0;
    this.syncView();
  }

  /** Helpers for automated tests and screenshots (window.__game.debug in the browser console). */
  readonly debug = {
    setThrottle: (v: number): void => {
      this.controls.throttle = clamp(v, 0, 1);
    },
    /**
     * Put the rocket in a circular orbit at this height (m) round a body ('earth' or 'moon'),
     * moving clockwise, above the launch site (or the Moon's near side).
     */
    orbit: (altitude?: number, bodyId = 'earth'): void => {
      const body = this.home.system.get(bodyId);
      this.coastFrom(body, (turn) => {
        // (Read here, not before: coastFrom rolls out a new vessel.)
        const r = this.rocket;
        const R = body.radius;
        const s = body === this.home.earth ? PAD_S + 150 : 0;
        const radius = R + (altitude ?? body.railsHeight + 600);
        const v = Math.sqrt(body.mu / radius);
        const phi = s / R;
        [r.x, r.y] = fromSurface(radius * Math.sin(phi), radius * Math.cos(phi), turn);
        [r.vx, r.vy] = fromSurface(v * Math.cos(phi), -v * Math.sin(phi), turn);
      });
    },
    /**
     * Put the rocket in a 3,600 m Earth orbit just after the burn for the Moon, aimed to pass
     * `aim` metres outside the Moon's path: 0 hits it; the default swings past about 11 km up.
     */
    moonTransfer: (aim = 25000): void => {
      const { earth, moon } = this.home;
      this.coastFrom(earth, () => {
        Object.assign(this.rocket, moonTransfer(earth, moon, this.time, earth.radius + 3600, aim));
      });
    },
    /** Stand the rocket on the Moon's near side (arc position s), as at the start of a Moon visit. */
    landOnMoon: (s?: number): void => {
      this.reset();
      this.fleet.clear();
      this.boardActive();
      // By default, the flat mare nearest the middle of the near side (facing Earth).
      this.rocket.standAt(this.home.moon, s ?? this.home.moonTerrain.flatMareSpot(0), this.time);
      this.launched = true;
      this.syncView();
      this.snapCamera();
    },
    /**
     * Roll out a built-in design and drop it upright, `height` m up and falling at `speed` m/s,
     * over arc position s of a body: by default Earth's lake nearest the launch site, or the
     * Moon's flat mare nearest the middle of its near side (step 12's try-its).
     */
    drop: (name: string, bodyId = 'earth', height = 300, speed = 20, s?: number): void => {
      const design = BUILT_IN_DESIGNS.find((d) => d.name === name);
      if (!design) throw new Error(`No design called ${name}`);
      const body = this.home.system.get(bodyId);
      this.reset(design);
      this.fleet.clear();
      this.boardActive();
      this.vessels.setOpen(false);
      const near = (lake: { s: number }): number => Math.abs(wrapDelta(lake.s, PAD_S, CIRCUMFERENCE));
      const lake = [...this.planet.lakes].sort((p, q) => near(p) - near(q))[0];
      const at = s ?? (body === this.home.earth ? lake.s : this.home.moonTerrain.flatMareSpot(0));
      const r = this.rocket;
      r.standAt(body, at, this.time);
      const up = r.radius;
      const ux = r.x / up;
      const uy = r.y / up;
      r.x += ux * height;
      r.y += uy * height;
      r.vx -= ux * speed;
      r.vy -= uy * speed;
      r.touching = false;
      r.landed = false;
      this.launched = true;
      this.liftoffTime = this.time - 30;
      this.controls.throttle = 0;
      this.syncView();
      this.snapCamera();
    },
    /** Open the active vessel's parachutes. */
    chutes: (): void => this.openChutes(),
    /** Drop the rocket onto the grass from 120 m. */
    crash: (): void => {
      this.reset();
      this.fleet.clear();
      this.boardActive();
      const r = this.rocket;
      const s = PAD_S + 220;
      const earth = this.home.earth;
      r.placeOnPad(earth, this.time);
      const turn = this.turn;
      const R = earth.radius;
      const radius = R + this.planet.groundHeight(s) + r.parts.comB + 120;
      const phi = s / R;
      [r.x, r.y] = fromSurface(radius * Math.sin(phi), radius * Math.cos(phi), turn);
      // Falling at 30 m/s, and moving along with the turning ground and air.
      const [gx, gy] = groundVelocity(r.x, r.y, earth.turnRate);
      const [fx, fy] = fromSurface(-30 * Math.sin(phi), -30 * Math.cos(phi), turn);
      r.vx = gx + fx;
      r.vy = gy + fy;
      r.angle = Math.PI / 2 - phi - turn;
      r.touching = false;
      r.landed = false;
      this.launched = true;
      this.liftoffTime = this.time - 30;
      this.controls.throttle = 0;
    },
    /**
     * Set universe time to t (s) and put a fresh prototype on the pad, alone, for screenshots of a time
     * of day: about 0 is sunrise at the launch site, 1,000 noon, 1,990 sunset, 3,000 midnight.
     */
    at: (t: number): void => {
      this.clock.time = t;
      this.clouds.rainEverywhere = false;
      this.reset(PROTOTYPE);
      this.fleet.clear();
      this.boardActive();
      this.vessels.setOpen(false);
      this.snapCamera();
    },
    map: (on = true): void => this.setMap(on),
    /** A new game's opening shot of the launch site, `seconds` in (0 = its start). */
    intro: (seconds = 0): void => {
      this.intro = seconds;
    },
    /** Creative mode's infinite fuel and power switch (off by default). */
    infiniteFuel: (on = true): void => this.setCreative({ infiniteFuel: on }),
    /** Creative mode's auto-delete debris setting. */
    autoDeleteDebris: (on = true): void => this.setCreative({ autoDeleteDebris: on }),
    /** Roll out a built-in design ('Prototype', 'Moon rocket') on the pad, alone in the world. */
    rollOut: (name = 'Moon rocket'): void => {
      const design = BUILT_IN_DESIGNS.find((d) => d.name === name);
      if (!design) throw new Error(`No design called ${name}`);
      this.reset(design);
      this.fleet.clear();
      this.boardActive();
      this.snapCamera();
    },
    /** Set the active vessel's SAS mode ('off', 'hold', 'prograde', 'retrograde'). */
    sas: (mode: 'off' | 'hold' | 'prograde' | 'retrograde'): void => this.rocket.setSas(mode),
    /** Set the electricity stored in the active vessel (EC), e.g. to watch a probe run flat. */
    setCharge: (ec: number): void => {
      const p = this.rocket.parts;
      p.useCharge(1e12);
      p.addCharge(ec);
    },
    /** Fire the next stage now (as holding STAGE does). */
    stage: (): void => this.stage(),
    /** Fly the n-th vessel in the vessel list (0 = the active one). */
    switchTo: (n: number): void => {
      const row = this.vesselRows()[n];
      if (row) this.switchTo(row.id);
    },
    /** Open or close the vessel list. */
    vessels: (on = true): void => {
      this.vessels.setOpen(on);
      this.vessels.update(this.vesselRows());
    },
    /** Centre the map on a body ('sun', 'earth', 'moon'), or on the rocket (null). */
    focus: (bodyId: string | null): void => {
      this.mapFocus = bodyId ? this.home.system.get(bodyId) : null;
      this.mapUserZoom = 1;
      this.focusBlend = 1;
    },
    /** Multiply the map zoom (as a pinch does). */
    mapZoom: (f: number): void => {
      this.mapUserZoom *= f;
    },
    /** Zoom the world view to z times the automatic zoom (which carries on, unlike a pinch). */
    zoom: (z: number): void => {
      this.zoomPinned = false;
      this.userZoom = z;
    },
    /** A pinch by factor f, as the player's fingers do (the automatic zoom stops). */
    pinch: (f: number): void => this.pinch(f),
    /** Drag the map by (dx, dy) CSS pixels, as a finger does. */
    pan: (dx: number, dy: number): void => this.panMap(dx, dy),
    /** Tap the game at (x, y) CSS pixels. */
    tap: (x: number, y: number): void => this.tap(x, y),
    /** Where the map shows each vessel and the astronaut (CSS pixels), and which one is picked. */
    marks: (): { name: string; x: number; y: number; picked: boolean }[] =>
      this.mapMarks.map((m) => {
        const [x, y] = this.renderer.cam.toScreen(m.x, m.y);
        return { name: m.name, x, y, picked: m.picked };
      }),
    /** The world view's zoom: automatic or pinned, and the zoom now. */
    camera: (): { pinned: boolean; zoom: number; auto: number } => ({ pinned: this.zoomPinned, zoom: this.followZoomNow, auto: this.autoZoomNow }),
    /** Make every cloud a rain cloud right away (until debug.at or a reload). */
    rainAll: (): void => {
      this.clouds.rainEverywhere = true;
      this.clouds.update(this.time);
    },
    /** Paint every cloud picture now instead of a few per frame. */
    paintAllClouds: (): void => this.renderer.weather.pump(60000, arcOf(this.renderer.cam.x, this.renderer.cam.y), this.time),
    /** Pretend the game was closed for this many seconds: the catch-up that runs on return (step 14). */
    away: (seconds: number): void => this.returnAfter(seconds),
    /** The vessel list's rows as text: "name · what · where". */
    rows: (): string[] => this.vesselRows().map((r) => `${r.name} · ${r.where}`),
    /** Run the simulation for this many seconds without drawing, then draw once. */
    advance: (seconds: number): void => {
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) this.update(1 / 60);
      this.draw();
    },
    /**
     * Get out and walk: by default the astronaut stands next to the VAB at arc position s (Earth),
     * or on another body ('moon') at s.
     */
    walk: (s = VAB_S + ASTRONAUT.spawnFromVab, bodyId = 'earth'): void => {
      const c = this.crew;
      const body = this.home.system.get(bodyId);
      c.inside = null;
      c.walking = true;
      c.astronaut.standAt(body, s);
      this.setMap(false);
      this.syncView();
      this.snapCamera();
    },
    /** Hold the walk controls for `seconds` of game time: dir −1 left, +1 right; `jump` jumps at the start. */
    walkFor: (seconds: number, dir: number, run = false, jump = false): void => {
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) {
        this.debugWalk = { dir, run, jump: jump && i === 0 };
        this.update(1 / 60);
      }
      this.debugWalk = null;
      this.draw();
    },
    /** The context button's label now ('ENTER VAB', 'BOARD ...', 'GET OUT'), or null; `press` presses it. */
    action: (press = false): string | null => {
      const act = this.contextAction();
      if (act && press) act.run();
      return act ? act.label : null;
    },
    /**
     * Place a maneuver node `seconds` from now with this much prograde and radial Δv (m/s), and
     * select it (its handles show).
     */
    node: (seconds: number, prograde = 0, radial = 0): void => {
      const r = this.rocket;
      const n: ManeuverNode = { time: this.physicsTime + seconds, prograde, radial, body: r.body, target: { x: r.x, y: r.y, vx: r.vx, vy: r.vy } };
      r.nodes.push(n);
      r.nodes.sort((p, q) => p.time - q.time);
      this.replan(n);
      this.selectedNode = n;
    },
    /** The active vessel's nodes: time from now, Δv, and what is left to burn of the first. */
    nodes: () => {
      const r = this.rocket;
      const now = this.physicsTime;
      const left = r.nodes[0] && this.legs[0] ? burnLeft(r.nodes[0], this.legs[0], now, r, r.body) : null;
      const plan = this.legs[r.nodes.length]?.[0]?.orbit;
      return {
        nodes: r.nodes.map((n) => ({ in: n.time - now, prograde: n.prograde, radial: n.radial })),
        left: left ? left.total : null,
        planPeriapsis: plan ? plan.periapsis - r.body.radius : null,
        planApoapsis: plan && plan.bound ? plan.apoapsis - r.body.radius : null,
        encounter: this.patches.some((p) => p.end === 'enter'),
        apoapsis: this.legs[0]?.[0]?.orbit.bound ? this.legs[0][0].orbit.apoapsis - r.body.radius : null,
        periapsis: this.legs[0]?.[0] ? this.legs[0][0].orbit.periapsis - r.body.radius : null,
      };
    },
    /** Point the nose straight at the next node's burn (as SAS NODE would, at once). */
    pointAtNode: (): void => {
      const r = this.rocket;
      if (r.nodeAngle !== null) {
        r.angle = r.nodeAngle;
        r.spin = 0;
      }
    },
    /** Who the astronaut is and where. */
    astronaut: () => {
      const c = this.crew;
      const a = c.astronaut;
      return { name: a.name, serial: a.serial, body: a.body.id, s: a.s, h: a.h, grounded: a.grounded, inside: c.inside?.name ?? null, walking: c.walking };
    },
    state: () => ({
      x: this.rocket.x,
      y: this.rocket.y,
      altitude: this.rocket.altitude,
      landed: this.rocket.landed,
      crashed: this.rocket.crashed,
      onRails: this.rocket.onRails,
      status: this.status()[0],
      vessels: this.fleet.vessels.length,
      charge: this.rocket.parts.charge,
      sas: this.rocket.sas,
      name: this.rocket.name,
      walking: this.crew.walking,
      zoom: this.renderer.cam.zoom,
      body: this.body.id,
      time: this.clock.time,
      warp: this.clock.rate,
      inner: [window.innerWidth, window.innerHeight],
    }),
  };
}
