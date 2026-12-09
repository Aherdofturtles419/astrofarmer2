import { AUTOSAVE_INTERVAL, AWAY_GAP, CIRCUMFERENCE, INFINITE_FUEL_AND_POWER, MAX_PATCHES, PAD_RANGE, PAD_S, PHYSICS_DT, RESET_DELAY, WORLD_SEED } from './config';
import { clamp, mix, smoothstep, wrapAngle, wrapDelta } from './math/util';
import { orbitFromState, type StateVec } from './physics/orbit';
import { Rocket, SAS_MODES } from './physics/rocket';
import { moonTransfer } from './physics/transfer';
import type { World } from './save/format';
import { formatDuration, formatUniverseTime, now, UniverseClock } from './sim/clock';
import { Fleet, type CatchUpSummary } from './sim/fleet';
import { findGhosts } from './physics/ghosts';
import { placePatch, predictPath, type Patch } from './physics/trajectory';
import type { PlacedBody } from './render/bodies';
import type { PlacedGhost } from './render/mapView';
import { Particles } from './render/particles';
import { Renderer } from './render/renderer';
import { RocketView } from './render/rocketView';
import { Controls } from './ui/controls';
import { formatDistance, Hud } from './ui/hud';
import { VesselList, type VesselRow } from './ui/vesselList';
import { Viewport } from './ui/viewport';
import { arcOf, fromSurface, groundVelocity, toSurface } from './world/arc';
import { CloudField } from './world/clouds';
import { buildHomeSystem, type HomeSystem } from './world/home';
import type { Planet } from './world/planet';
import type { Body } from './world/system';
import { Vegetation } from './world/vegetation';
import { Assembly } from './vessel/assembly';
import { BUILT_IN_DESIGNS, PROTOTYPE, type RocketDesign } from './vessel/design';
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

type StatusKind = '' | 'good' | 'warn' | 'bad';

/** The whole prototype: world, rocket, camera, controls and the per-frame loop. */
/** "LANDING LEGS", "ENGINE AND FUEL TANK": what broke, for the message. */
function brokeName(names: string[]): string {
  const unique = [...new Set(names)];
  const say = unique.map((n) => (names.filter((m) => m === n).length > 1 ? `${n}s` : n).toUpperCase());
  return say.length > 2 ? `${say.length} PARTS` : say.join(' AND ');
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
  /** Creative mode's infinite fuel and power switch, given to every new vessel. */
  private infiniteFuel = INFINITE_FUEL_AND_POWER;
  readonly vessels: VesselList;
  private vesselsTimer = 0;
  readonly particles = new Particles();
  readonly renderer: Renderer;
  readonly controls: Controls;
  readonly hud: Hud;
  readonly viewport: Viewport;
  /** Universe time, warp, pause and skip. Replaced when a save slot loads. */
  clock = new UniverseClock();
  /**
   * Set by the save slots (src/slots.ts): open or close the ☰ menu, and save the slot now. Until
   * then (while loading) they do nothing.
   */
  readonly hooks = {
    toggleMenu: (): void => undefined,
    save: (): void => undefined,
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
  private userZoom = 1;
  /** What the map is centred on: a body the player tapped, or null for the rocket's own body and path. */
  private mapFocus: Body | null = null;
  /** The player's pinch zoom on the map, on top of the zoom that fits the focus. */
  private mapUserZoom = 1;
  /** Where the map centre was when the focus last changed, and how far it has moved to the new one (0..1). */
  private focusFrom: [number, number] = [0, 0];
  private focusBlend = 1;
  private followZoomLog = 0;
  private mapZoomLog = 0;
  private resetTimer = -1;
  private liftoffTime = -1;
  /** True once the rocket has left the pad since the last reset. */
  private launched = false;
  private orbitAnnounced = false;
  /** The predicted path, one patch per sphere of influence, each in its body's space frame... */
  private patches: Patch[] = [];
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
    this.vegetation = new Vegetation(this.planet, WORLD_SEED);
    this.clouds = new CloudField(WORLD_SEED);
    this.renderer = new Renderer(canvas, this.planet, this.vegetation, this.clouds);
    this.hud = new Hud();
    this.controls = new Controls(canvas, {
      toggleMap: () => this.setMap(!this.mapMode),
      reset: () => this.reset(),
      zoom: (f) => {
        if (this.mapMode) this.mapUserZoom *= f;
        else this.userZoom = clamp(this.userZoom * f, 0.25, 8);
      },
      tap: (x, y) => this.tap(x, y),
      togglePause: () => this.clock.setPaused(!this.clock.paused),
      warpFaster: () => this.clock.warpUp(this.rocket.canJump),
      warpSlower: () => this.clock.warpDown(),
      stopWarp: () => this.clock.stopWarp(),
      toggleSkipMenu: () => this.hud.showSkipMenu(),
      skip: (seconds) => this.skip(seconds),
      stage: () => this.stage(),
      toggleVessels: () => this.vessels.setOpen(!this.vessels.open),
      toggleMenu: () => this.hooks.toggleMenu(),
      openEditor: () => this.hooks.openEditor(),
      cycleSas: () => this.cycleSas(),
      openChutes: () => this.openChutes(),
    });
    this.vessels = new VesselList({
      switchTo: (id) => this.switchTo(id),
      recover: (id) => this.recover(id),
      deleteDebris: () => {
        for (const v of [...this.fleet.vessels]) if (this.fleet.isDebris(v) && v !== this.rocket) this.fleet.remove(v);
      },
      close: () => this.vessels.setOpen(false),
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
    const r = this.rocket;
    this.hud.showSkipMenu(false);
    if (!r.canJump) {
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
      infiniteFuel: this.infiniteFuel,
      game: { design: this.design, launched: this.launched, liftoffTime: this.liftoffTime, zoom: this.userZoom },
    };
  }

  /**
   * Play a world loaded from a save slot, then catch it up by `awaySeconds` (the real time since
   * it was saved). Returns what the catch-up did, if it ran.
   */
  loadWorld(w: World, awaySeconds: number): CatchUpSummary | null {
    this.clock = w.clock;
    this.fleet = w.fleet;
    this.infiniteFuel = w.infiniteFuel;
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
    this.userZoom = clamp(w.game.zoom, 0.25, 8);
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
    this.infiniteFuel = INFINITE_FUEL_AND_POWER;
    this.views.clear();
    this.ids.clear();
    this.vessels.setOpen(false);
    this.reset(PROTOTYPE);
    this.userZoom = 1;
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
    this.mapMode = on;
    this.userZoom = 1;
    this.mapUserZoom = 1;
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

  /** Vessels drawn with the active one: in the same body's sphere, and not still finishing a flight. */
  private get visibleOthers(): Rocket[] {
    return this.fleet.visibleOn(this.body).filter((v) => v !== this.rocket);
  }

  /** The body the camera is on: the one whose sphere of influence the rocket is in. */
  get body(): Body {
    return this.rocket.body;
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
    // Forget views and ids of vessels that are gone.
    for (const v of this.views.keys()) if (!this.fleet.vessels.includes(v)) this.views.delete(v);
    for (const v of this.ids.keys()) if (!this.fleet.vessels.includes(v)) this.ids.delete(v);
  }

  /** The name of the vessel standing on the pad, or null if it is free (only one vessel fits there). */
  padOccupant(): string | null {
    const earth = this.home.earth;
    const turn = earth.turnAt(this.time);
    for (const v of this.fleet.vessels) {
      if (v.body !== earth || !v.landed || v.crashed || this.fleet.isPending(v)) continue;
      const [sx, sy] = toSurface(v.x, v.y, turn);
      if (Math.abs(wrapDelta(arcOf(sx, sy), PAD_S, CIRCUMFERENCE)) < PAD_RANGE) return v.name;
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
    this.saveSoon = true;
    this.snapCamera();
    this.hud.showMessage(`${design.name.toUpperCase()}
on the pad`, 'good', 2);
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
    const fresh = new Rocket(earth, design);
    fresh.placeOnPad(earth, this.time);
    fresh.time = this.time;
    fresh.infiniteFuel = this.infiniteFuel;
    const turn = earth.turnAt(this.time);
    for (const v of [...this.fleet.vessels]) {
      if (v.body !== earth || !v.landed || this.fleet.isPending(v)) continue;
      const [sx, sy] = toSurface(v.x, v.y, turn);
      if (Math.abs(wrapDelta(arcOf(sx, sy), PAD_S, CIRCUMFERENCE)) < PAD_RANGE) this.fleet.remove(v);
    }
    this.fleet.setActive(fresh);
    if (!keep || old.crashed || this.fleet.isPending(old)) this.fleet.remove(old);
    else if (old.landed && old.body === earth) {
      // The old one, if it was standing on the pad (it can't be removed while active, so check again).
      const [sx, sy] = toSurface(old.x, old.y, turn);
      if (Math.abs(wrapDelta(arcOf(sx, sy), PAD_S, CIRCUMFERENCE)) < PAD_RANGE) this.fleet.remove(old);
    }
    this.padVessel = { height: fresh.parts.height, radius: fresh.parts.stackRadius };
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

  /** Advance the game by dt seconds and draw it. */
  frame(dt: number): void {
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
    if (!r.crashed && r.commandable) {
      r.throttle = this.controls.throttle;
      r.turn = this.controls.turn;
    } else {
      // Debris, or a probe without power: nothing aboard can fly it.
      r.turn = 0;
    }

    // On-rails warp needs the engine off and the rocket on rails or landed; drop to 1× if not.
    if (clock.enforce(r.canJump) && !r.crashed) this.hud.showMessage('WARP STOPPED', 'good', 1.5);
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
    // Vessels outside the bubble: brought up to time, or their flight finished at once.
    this.fleet.update(this.physicsTime);
    this.syncView();
    this.handleEvents();

    const active = this.rocket;
    if (!active.crashed) this.particles.emitExhaust(this.view, udt);
    for (const v of this.visibleOthers) if (!v.crashed && v.thrust > 0) this.particles.emitExhaust(this.viewOf(v), udt);
    this.particles.update(udt, this.body);
    this.clouds.update(this.time);
    const cam = this.renderer.cam;
    if (paintClouds && this.body === this.home.earth) this.renderer.weather.pump(4, arcOf(cam.x, cam.y), this.time);

    if (this.resetTimer >= 0) {
      this.resetTimer -= udt;
      if (this.resetTimer < 0) this.reset();
    }

    const flying = !active.landed && !active.crashed;
    const turn = this.turn;
    const now = this.physicsTime;
    this.patches = flying ? predictPath(active.body, active, now, MAX_PATCHES) : [];
    // Near the ground the path is drawn over the ground the rocket will fly over; on the map,
    // as the orbit is in space.
    this.viewPaths = this.patches.map((p) => placePatch(p, active.body, now, turn, this.mapBlend < 0.5));
    this.placed = this.placeBodies(now, turn);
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
    r.setSas(SAS_MODES[(SAS_MODES.indexOf(r.sas) + 1) % SAS_MODES.length]);
  }

  /** Open the active vessel's packed parachutes (anyone aboard, or a powered probe core, can). */
  private openChutes(): void {
    const r = this.rocket;
    if (!r.commandable || r.crashed) return;
    r.openChutes();
  }

  /** Fire the active vessel's next stage; what drops away becomes vessels of its own. */
  stage(): void {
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
    const v = this.byId(id);
    if (!v) return;
    const from = this.rocket.body;
    if (!this.fleet.switchTo(v, this.physicsTime)) return;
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

  /** Remove a vessel from the game (creative mode: any vessel, anywhere). Recovering the active one rolls out a new one. */
  private recover(id: number): void {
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
    return list.map((v) => {
      const state = this.fleet.stateOf(v);
      const what = { landed: 'landed', rails: 'coasting', flying: 'flying', pending: 'finishing its flight', destroyed: 'destroyed' }[state];
      let where = v.body.name;
      if (v !== a && v.body === a.body && state !== 'pending') where = `${formatDistance(Math.hypot(v.x - a.x, v.y - a.y))} away`;
      return {
        id: this.idOf(v),
        name: v.name,
        where: v === a ? `${what} · ${v.body.name}` : `${what} · ${where}`,
        active: v === a,
        canSwitch: state !== 'pending' && state !== 'destroyed',
        debris: this.fleet.isDebris(v),
      };
    });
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
      rocket: this.view,
      vessels: this.visibleOthers.map((v) => this.viewOf(v)),
      pad: this.padVessel,
      particles: this.particles,
      paths: this.viewPaths,
      ghosts: this.ghosts,
      map: this.mapBlend,
      turn: this.turn,
      liftoffAge: this.liftoffTime < 0 ? -1 : this.time - this.liftoffTime,
      safeBottom: this.viewport.safeBottom,
      flying: !r.landed && !r.crashed,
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
      } else {
        this.particles.explode(this.view);
        this.controls.throttle = 0;
        this.resetTimer = RESET_DELAY;
        this.hud.showMessage(`CRASHED\nhit the ground at ${e.speed.toFixed(0)} m/s`, 'bad', RESET_DELAY);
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
    this.hud.setStage(r.commandable && !r.crashed ? r.stagesLeft : 0, this.controls.stageProgress);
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
      canSkip: r.canJump,
    });
    this.hud.tick(dt);
  }

  private updateCamera(dt: number): void {
    const cam = this.renderer.cam;
    const r = this.view;
    const body = this.body;
    const R = body.radius;
    const onEarth = body === this.home.earth;
    const s = Math.atan2(r.x, r.y) * R;
    // Height of the rocket's base above the ground below it.
    const parts = r.parts;
    const clearance = r.radius - (R + body.terrain.groundHeight(s)) - (parts.comB - parts.bottom);

    // Zoom out smoothly as the rocket climbs (the smoothing is done on the logarithm, so it feels even).
    const k = 1 - Math.exp(-dt * 2.5);
    const ground = Math.max(GROUND_VIEW_MIN, GROUND_VIEW_PER_HEIGHT * parts.height);
    const autoZoom = cam.height / (ground + 2.2 * Math.max(0, clearance - 0.8 * ground));
    this.followZoomLog += (Math.log(autoZoom) - this.followZoomLog) * k;
    const followZoom = Math.exp(this.followZoomLog) * this.userZoom;

    // On the pad, slide the view towards the VAB; centre on the rocket once it climbs, moves
    // away, or the player zooms in close (then the VAB wouldn't fit anyway).
    const nearPad = onEarth ? 1 - smoothstep(60, 260, Math.abs(wrapDelta(s, PAD_S, CIRCUMFERENCE))) : 0;
    const shift = nearPad * (1 - smoothstep(10, 240, clearance)) * (1 - smoothstep(1.2, 2.5, this.userZoom));
    const offset = ((PAD_VIEW_SHIFT * cam.width) / followZoom) * shift;
    const up = Math.atan2(r.y, r.x);
    const tx = r.x + offset * Math.sin(up);
    const ty = r.y - offset * Math.cos(up);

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
    const mx = mix(this.focusFrom[0], fx, fb);
    const my = mix(this.focusFrom[1], fy, fb);

    // Map view: blend to the map, north up in space: the map turns with the stars, so orbits
    // stay still on screen and the planet turns under them.
    this.mapBlend += ((this.mapMode ? 1 : 0) - this.mapBlend) * (1 - Math.exp(-dt * 4));
    const b = smoothstep(0, 1, this.mapBlend);
    const turn = this.turn;
    cam.x = mix(tx, mx, b);
    cam.y = mix(ty, my, b);
    cam.zoom = clamp(Math.exp(mix(Math.log(followZoom), Math.log(mapZoomNow), b)), 1e-7, 12);
    const followUp = Math.atan2(ty, tx);
    cam.up = followUp + wrapAngle(Math.PI / 2 + turn - followUp) * b;
    cam.skyTurn = turn;
    cam.anchor = mix(mix(0.6, 0.5, smoothstep(50, 500, clearance)), 0.5, b);
    const shake = this.particles.shake;
    cam.shakeX = (Math.random() - 0.5) * 2 * shake;
    cam.shakeY = (Math.random() - 0.5) * 2 * shake;
    cam.refresh();
  }

  /** Where the map looks (camera frame) and how far from there it must show (m). */
  private mapTarget(): [number, number, number] {
    const focus = this.mapFocus;
    const ref = this.body;
    if (!focus) {
      // The rocket's body, with the whole predicted path in view.
      let far = Math.max(this.view.radius * 1.15, ref.radius + ref.railsHeight + 150);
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
    const cam = this.renderer.cam;
    const candidates: { focus: Body | null; x: number; y: number; r: number }[] = [
      { focus: null, x: this.view.x, y: this.view.y, r: 0 },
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
  }

  /** Debug helper: put the rocket in flight round `body`, coasting, with `place` setting its position and velocity. */
  private coastFrom(body: Body, place: (turn: number) => void): void {
    this.reset();
    this.fleet.clear();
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
      this.vessels.setOpen(false);
      this.snapCamera();
    },
    map: (on = true): void => this.setMap(on),
    /** Creative mode's infinite fuel and power switch (off by default). */
    infiniteFuel: (on = true): void => {
      this.infiniteFuel = on;
      for (const v of this.fleet.vessels) v.infiniteFuel = on;
    },
    /** Roll out a built-in design ('Prototype', 'Moon rocket') on the pad, alone in the world. */
    rollOut: (name = 'Moon rocket'): void => {
      const design = BUILT_IN_DESIGNS.find((d) => d.name === name);
      if (!design) throw new Error(`No design called ${name}`);
      this.reset(design);
      this.fleet.clear();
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
    zoom: (z: number): void => {
      this.userZoom = z;
    },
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
      zoom: this.renderer.cam.zoom,
      body: this.body.id,
      time: this.clock.time,
      warp: this.clock.rate,
      inner: [window.innerWidth, window.innerHeight],
    }),
  };
}
