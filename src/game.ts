import { CIRCUMFERENCE, MAX_PATCHES, PAD_S, PHYSICS_DT, RESET_DELAY, WORLD_SEED } from './config';
import { clamp, mix, smoothstep, wrapAngle, wrapDelta } from './math/util';
import { orbitFromState, type StateVec } from './physics/orbit';
import { Rocket } from './physics/rocket';
import { moonTransfer } from './physics/transfer';
import { formatDuration, formatUniverseTime, UniverseClock } from './sim/clock';
import { findGhosts } from './physics/ghosts';
import { placePatch, predictPath, type Patch } from './physics/trajectory';
import type { PlacedBody } from './render/bodies';
import type { PlacedGhost } from './render/mapView';
import { Particles } from './render/particles';
import { Renderer } from './render/renderer';
import { RocketView } from './render/rocketView';
import { Controls } from './ui/controls';
import { Hud } from './ui/hud';
import { Viewport } from './ui/viewport';
import { arcOf, fromSurface, groundVelocity, toSurface } from './world/arc';
import { CloudField } from './world/clouds';
import { buildHomeSystem, type HomeSystem } from './world/home';
import type { Planet } from './world/planet';
import type { Body } from './world/system';
import { Vegetation } from './world/vegetation';
import { PROTOTYPE } from './vessel/design';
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
export class Game {
  /** The Sun, Earth and the Moon on their rails. */
  readonly home: HomeSystem;
  /** Earth's terrain. */
  readonly planet: Planet;
  readonly vegetation: Vegetation;
  readonly clouds: CloudField;
  /** The rocket in the space frame of the body whose sphere of influence it is in (physics). */
  readonly rocket: Rocket;
  /** The same rocket in the surface frame, which turns with the ground (drawing and camera). */
  readonly view = new RocketView();
  readonly particles = new Particles();
  readonly renderer: Renderer;
  readonly controls: Controls;
  readonly hud: Hud;
  readonly viewport: Viewport;
  /** Universe time, warp, pause and skip. */
  readonly clock = new UniverseClock();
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
    this.rocket = new Rocket(this.home.earth);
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
    });
    this.viewport = new Viewport(phone, (size) => this.renderer.resize(size.width, size.height, size.dpr));
    this.viewport.update();

    this.rocket.placeOnPad(this.home.earth, this.time);
    this.syncView();
    this.snapCamera();
    this.hud.setStamp(`build ${__BUILD_HASH__} · ${new Date(__BUILD_TIME__).toLocaleString()}`);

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
   * Creative-mode time skip: jump ahead. Allowed when the rocket is coasting on rails or
   * landed (the same rule as on-rails warp). A path that dips into the air stops the skip there.
   * In milestone 1 step 14 this becomes the same catch-up that runs after time away.
   */
  skip(seconds: number): void {
    const r = this.rocket;
    this.hud.showSkipMenu(false);
    if (!r.canJump) {
      this.hud.showMessage('CAN\'T SKIP NOW\ncoast in space or land first', 'bad', 2.5);
      return;
    }
    const done = r.jump(seconds, this.time);
    this.clock.skip(done);
    this.clouds.update(this.time);
    this.accumulator = 0;
    this.syncView();
    if (done < seconds - 1e-6) {
      this.hud.showMessage(`SKIPPED ${formatDuration(done)}\nstopped ${this.body.air ? 'at the edge of the air' : 'near the ground'}`, 'good', 3);
    } else {
      this.hud.showMessage(`SKIPPED ${formatDuration(done)}`, 'good', 2);
    }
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

  /** Copy the rocket into the surface frame for drawing. */
  private syncView(): void {
    this.view.update(this.rocket, this.turn);
  }

  reset(): void {
    // A fresh build of the design, tanks full (the editor comes in step 15).
    this.rocket.rebuild(PROTOTYPE);
    this.rocket.placeOnPad(this.home.earth, this.time);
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
    this.update(dt);
    this.draw();
  }

  /**
   * Advance the game by dt seconds of real time. `paintClouds` = false skips painting new
   * cloud pictures. Universe time moves on by dt × the warp speed (none while paused).
   */
  update(dt: number, paintClouds = true): void {
    const r = this.rocket;
    const clock = this.clock;
    this.controls.update(dt);
    if (!r.crashed) {
      r.throttle = this.controls.throttle;
      r.turn = this.controls.turn;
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
    } else {
      // Fixed time step: the physics always advances in 1/120 s slices, whatever the frame
      // rate. Physics warp just means more slices per frame.
      this.accumulator += udt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_DT && steps < MAX_STEPS) {
        this.accumulator -= PHYSICS_DT;
        r.step(PHYSICS_DT, clock.time - this.accumulator);
        steps++;
      }
      if (steps === MAX_STEPS) {
        // Too far behind: the universe waits for the simulation (see UniverseClock).
        clock.giveBack(this.accumulator);
        this.accumulator = 0;
      }
    }
    this.syncView();
    this.handleEvents();

    if (!r.crashed) this.particles.emitExhaust(this.view, udt);
    this.particles.update(udt, this.body);
    this.clouds.update(this.time);
    const cam = this.renderer.cam;
    if (paintClouds && this.body === this.home.earth) this.renderer.weather.pump(4, arcOf(cam.x, cam.y), this.time);

    if (this.resetTimer >= 0) {
      this.resetTimer -= udt;
      if (this.resetTimer < 0) this.reset();
    }

    const flying = !r.landed && !r.crashed;
    const turn = this.turn;
    const now = this.physicsTime;
    this.patches = flying ? predictPath(r.body, r, now, MAX_PATCHES) : [];
    // Near the ground the path is drawn over the ground the rocket will fly over; on the map,
    // as the orbit is in space.
    this.viewPaths = this.patches.map((p) => placePatch(p, r.body, now, turn, this.mapBlend < 0.5));
    this.placed = this.placeBodies(now, turn);
    this.ghosts = findGhosts(this.patches, now).map((g) => {
      const at = g.body.relativeTo(r.body, now + g.time);
      const [x, y] = toSurface(at.x, at.y, turn);
      return { ...g, x, y };
    });
    this.updateCamera(dt);
    this.updateHud(dt);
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
      } else {
        this.particles.explode(this.view);
        this.controls.throttle = 0;
        this.resetTimer = RESET_DELAY;
        this.hud.showMessage(`CRASHED\nhit the ground at ${e.speed.toFixed(0)} m/s`, 'bad', RESET_DELAY);
      }
    }
    r.events.length = 0;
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
    this.hud.setThrottle(r.crashed ? 0 : this.controls.throttle);
    const parts = r.parts;
    const capacity = parts.fuelCapacity;
    this.hud.setFuel({
      share: capacity > 0 ? parts.reachableFuel / capacity : 0,
      deltaV: r.infiniteFuel ? Infinity : r.crashed ? 0 : parts.deltaV(v.air),
    });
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
    const r = this.rocket;
    this.reset();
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
      const r = this.rocket;
      this.coastFrom(body, (turn) => {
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
      // By default, the flat mare nearest the middle of the near side (facing Earth).
      this.rocket.standAt(this.home.moon, s ?? this.home.moonTerrain.flatMareSpot(0), this.time);
      this.launched = true;
      this.syncView();
      this.snapCamera();
    },
    /** Drop the rocket onto the grass from 120 m. */
    crash: (): void => {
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
     * Set universe time to t (s) and put the rocket back on the pad, for screenshots of a time
     * of day: about 0 is sunrise at the launch site, 1,000 noon, 1,990 sunset, 3,000 midnight.
     */
    at: (t: number): void => {
      this.clock.time = t;
      this.clouds.rainEverywhere = false;
      this.reset();
      this.snapCamera();
    },
    map: (on = true): void => this.setMap(on),
    /** Creative mode's infinite fuel and power switch (off by default). */
    infiniteFuel: (on = true): void => {
      this.rocket.infiniteFuel = on;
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
      zoom: this.renderer.cam.zoom,
      body: this.body.id,
      time: this.clock.time,
      warp: this.clock.rate,
      inner: [window.innerWidth, window.innerHeight],
    }),
  };
}
