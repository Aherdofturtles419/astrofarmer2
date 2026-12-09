import {
  ATMOSPHERE_HEIGHT,
  CIRCUMFERENCE,
  MU,
  PAD_S,
  PHYSICS_DT,
  PLANET_RADIUS,
  RESET_DELAY,
  ROCKET_COM,
  WORLD_SEED,
} from './config';
import { clamp, mix, smoothstep, wrapAngle, wrapDelta } from './math/util';
import { orbitFromState } from './physics/orbit';
import { Rocket } from './physics/rocket';
import { formatDuration, formatUniverseTime, UniverseClock } from './sim/clock';
import { pathInSurfaceFrame, predictTrajectory, type Trajectory } from './physics/trajectory';
import { Particles } from './render/particles';
import { Renderer } from './render/renderer';
import { RocketView } from './render/rocketView';
import { Controls } from './ui/controls';
import { Hud } from './ui/hud';
import { Viewport } from './ui/viewport';
import { arcOf, fromSurface, groundVelocity } from './world/arc';
import { CloudField } from './world/clouds';
import { Planet } from './world/planet';
import { Vegetation } from './world/vegetation';

const R = PLANET_RADIUS;
/** On the pad the view slides towards the VAB by this fraction of the screen width, so both buildings are on screen. */
const PAD_VIEW_SHIFT = -0.25;
/** Metres of world shown top to bottom while near the ground (before the player zooms). */
const GROUND_VIEW_HEIGHT = 1200;
/**
 * At most this many physics steps per frame (enough for 4× physics warp at 15 frames per
 * second); if the computer falls further behind, the game slows down instead.
 */
const MAX_STEPS = 64;

type StatusKind = '' | 'good' | 'warn' | 'bad';

/** The whole prototype: world, rocket, camera, controls and the per-frame loop. */
export class Game {
  readonly planet: Planet;
  readonly vegetation: Vegetation;
  readonly clouds: CloudField;
  /** The rocket in the space frame (physics). */
  readonly rocket = new Rocket();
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
  private followZoomLog = 0;
  private mapZoomLog = 0;
  private resetTimer = -1;
  private liftoffTime = -1;
  /** True once the rocket has left the pad since the last reset. */
  private launched = false;
  private orbitAnnounced = false;
  /** The predicted path in the space frame... */
  private trajectory: Trajectory | null = null;
  /** ...and as drawn, in the surface frame. */
  private viewPath: Trajectory | null = null;

  constructor(canvas: HTMLCanvasElement, phone: HTMLElement) {
    this.planet = new Planet(WORLD_SEED);
    this.vegetation = new Vegetation(this.planet, WORLD_SEED);
    this.clouds = new CloudField(WORLD_SEED);
    this.renderer = new Renderer(canvas, this.planet, this.vegetation, this.clouds);
    this.hud = new Hud();
    this.controls = new Controls(canvas, {
      toggleMap: () => this.setMap(!this.mapMode),
      reset: () => this.reset(),
      zoom: (f) => {
        this.userZoom = clamp(this.userZoom * f, 0.25, 8);
      },
      togglePause: () => this.clock.setPaused(!this.clock.paused),
      warpFaster: () => this.clock.warpUp(this.rocket.canJump),
      warpSlower: () => this.clock.warpDown(),
      stopWarp: () => this.clock.stopWarp(),
      toggleSkipMenu: () => this.hud.showSkipMenu(),
      skip: (seconds) => this.skip(seconds),
    });
    this.viewport = new Viewport(phone, (size) => this.renderer.resize(size.width, size.height, size.dpr));
    this.viewport.update();

    this.rocket.placeOnPad(this.planet, this.time);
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
    const done = r.jump(seconds, this.planet);
    this.clock.skip(done);
    this.clouds.update(done);
    this.accumulator = 0;
    this.syncView();
    if (done < seconds - 1e-6) {
      this.hud.showMessage(`SKIPPED ${formatDuration(done)}\nstopped at the edge of the air`, 'good', 3);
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
    const wet = this.clouds.clouds.map((c) => c.wet);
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
        for (const c of this.clouds.clouds) c.wet = 1;
        run(0.1);
        this.draw();
      },
      () => {
        this.userZoom = 4;
        run(0.1);
        this.draw();
        this.clouds.clouds.forEach((c, i) => (c.wet = wet[i]));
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
    this.hud.setMapActive(on);
  }

  /** How far the ground has turned at the moment the physics has reached. */
  private get turn(): number {
    return this.planet.turnAt(this.time - this.accumulator);
  }

  /** Copy the rocket into the surface frame for drawing. */
  private syncView(): void {
    this.view.update(this.rocket, this.planet, this.turn);
  }

  reset(): void {
    this.rocket.placeOnPad(this.planet, this.time);
    this.particles.clear();
    this.controls.throttle = 0;
    this.resetTimer = -1;
    this.liftoffTime = -1;
    this.launched = false;
    this.orbitAnnounced = false;
    this.accumulator = 0;
    this.trajectory = null;
    this.viewPath = null;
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
      const done = r.jump(udt, this.planet);
      if (done < udt - 1e-9) {
        clock.giveBack(udt - done);
        clock.stopWarp();
        this.hud.showMessage('WARP STOPPED\nentering the air', 'good', 2);
      }
      this.accumulator = 0;
    } else {
      // Fixed time step: the physics always advances in 1/120 s slices, whatever the frame
      // rate. Physics warp just means more slices per frame.
      this.accumulator += udt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_DT && steps < MAX_STEPS) {
        this.accumulator -= PHYSICS_DT;
        r.step(PHYSICS_DT, this.planet, clock.time - this.accumulator);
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
    this.particles.update(udt, this.planet);
    this.clouds.update(udt);
    const cam = this.renderer.cam;
    if (paintClouds) this.renderer.weather.pump(4, arcOf(cam.x, cam.y), this.time);

    if (this.resetTimer >= 0) {
      this.resetTimer -= udt;
      if (this.resetTimer < 0) this.reset();
    }

    const flying = !r.landed && !r.crashed;
    const turn = this.turn;
    const rate = this.planet.turnRate;
    this.trajectory = flying ? predictTrajectory(r, (s) => this.planet.groundHeight(s), turn, rate) : null;
    // Near the ground the path is drawn over the ground the rocket will fly over; on the map,
    // as the orbit is in space.
    this.viewPath = this.trajectory && pathInSurfaceFrame(this.trajectory, turn, rate, this.mapBlend < 0.5);
    this.updateCamera(dt);
    this.updateHud(dt);
  }

  draw(): void {
    const r = this.rocket;
    this.renderer.draw({
      time: this.time,
      rocket: this.view,
      particles: this.particles,
      trajectory: this.viewPath,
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
    const o = this.trajectory?.orbit ?? orbitFromState(r, MU);
    if (!o.bound) return ['ESCAPE', 'warn'];
    if (o.periapsis - R > ATMOSPHERE_HEIGHT) return ['ORBIT', 'good'];
    if (r.altitude > ATMOSPHERE_HEIGHT) return ['SUBORBITAL', 'warn'];
    return ['FLYING', ''];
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
    const o = this.trajectory?.orbit;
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
    if (text === 'ORBIT' && !this.orbitAnnounced) {
      this.orbitAnnounced = true;
      this.hud.showMessage('ORBIT ACHIEVED', 'good', 3);
    }
    this.hud.setThrottle(r.crashed ? 0 : this.controls.throttle);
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
    const s = arcOf(r.x, r.y);
    // Height of the rocket's base above the ground below it.
    const clearance = r.radius - (R + this.planet.groundHeight(s)) - ROCKET_COM;

    // Zoom out smoothly as the rocket climbs (the smoothing is done on the logarithm, so it feels even).
    const k = 1 - Math.exp(-dt * 2.5);
    const autoZoom = cam.height / (GROUND_VIEW_HEIGHT + 2.2 * Math.max(0, r.altitude - 150));
    this.followZoomLog += (Math.log(autoZoom) - this.followZoomLog) * k;
    const followZoom = Math.exp(this.followZoomLog) * this.userZoom;

    // On the pad, slide the view towards the VAB; centre on the rocket once it climbs, moves
    // away, or the player zooms in close (then the VAB wouldn't fit anyway).
    const nearPad = 1 - smoothstep(60, 260, Math.abs(wrapDelta(s, PAD_S, CIRCUMFERENCE)));
    const shift = nearPad * (1 - smoothstep(10, 240, clearance)) * (1 - smoothstep(1.2, 2.5, this.userZoom));
    const offset = ((PAD_VIEW_SHIFT * cam.width) / followZoom) * shift;
    const up = Math.atan2(r.y, r.x);
    const tx = r.x + offset * Math.sin(up);
    const ty = r.y - offset * Math.cos(up);

    const o = this.trajectory?.orbit;
    const extent = clamp(o && o.bound ? o.apoapsis : r.radius * 1.15, R + ATMOSPHERE_HEIGHT + 150, 4 * R);
    const mapZoom = (Math.min(cam.width, cam.height) * 0.47) / extent;
    this.mapZoomLog += (Math.log(mapZoom) - this.mapZoomLog) * k;

    // Map view: blend to a view of the whole planet, north up in space: the map turns with the
    // stars, so orbits stay still on screen and the planet turns under them.
    this.mapBlend += ((this.mapMode ? 1 : 0) - this.mapBlend) * (1 - Math.exp(-dt * 4));
    const b = smoothstep(0, 1, this.mapBlend);
    const turn = this.turn;
    cam.x = mix(tx, 0, b);
    cam.y = mix(ty, 0, b);
    cam.zoom = clamp(Math.exp(mix(Math.log(followZoom), this.mapZoomLog + Math.log(this.userZoom), b)), 1e-6, 12);
    const followUp = Math.atan2(ty, tx);
    cam.up = followUp + wrapAngle(Math.PI / 2 + turn - followUp) * b;
    cam.skyTurn = turn;
    cam.anchor = mix(mix(0.6, 0.5, smoothstep(50, 500, clearance)), 0.5, b);
    const shake = this.particles.shake;
    cam.shakeX = (Math.random() - 0.5) * 2 * shake;
    cam.shakeY = (Math.random() - 0.5) * 2 * shake;
    cam.refresh();
  }

  /** Helpers for automated tests and screenshots (window.__game.debug in the browser console). */
  readonly debug = {
    setThrottle: (v: number): void => {
      this.controls.throttle = clamp(v, 0, 1);
    },
    /** Put the rocket in a circular orbit at this height (m), moving clockwise, above the launch site. */
    orbit: (altitude = ATMOSPHERE_HEIGHT + 600): void => {
      const r = this.rocket;
      const s = PAD_S + 150;
      const radius = R + altitude;
      const v = Math.sqrt(MU / radius);
      const phi = s / R;
      const turn = this.turn;
      r.placeOnPad(this.planet, this.time);
      [r.x, r.y] = fromSurface(radius * Math.sin(phi), radius * Math.cos(phi), turn);
      [r.vx, r.vy] = fromSurface(v * Math.cos(phi), -v * Math.sin(phi), turn);
      r.angle = Math.atan2(r.vy, r.vx);
      r.spin = 0;
      r.touching = false;
      r.landed = false;
      this.launched = true;
      this.liftoffTime = this.time - 30;
      this.orbitAnnounced = true;
      this.controls.throttle = 0;
    },
    /** Drop the rocket onto the grass from 120 m. */
    crash: (): void => {
      const r = this.rocket;
      const s = PAD_S + 220;
      const turn = this.turn;
      r.placeOnPad(this.planet, this.time);
      const radius = R + this.planet.groundHeight(s) + ROCKET_COM + 120;
      const phi = s / R;
      [r.x, r.y] = fromSurface(radius * Math.sin(phi), radius * Math.cos(phi), turn);
      // Falling at 30 m/s, and moving along with the turning ground and air.
      const [gx, gy] = groundVelocity(r.x, r.y, this.planet.turnRate);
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
    map: (on = true): void => this.setMap(on),
    zoom: (z: number): void => {
      this.userZoom = z;
    },
    /** Make every cloud a rain cloud right away. */
    rainAll: (): void => {
      for (const c of this.clouds.clouds) {
        c.raining = true;
        c.wet = 1;
        c.timer = 120;
      }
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
      time: this.clock.time,
      warp: this.clock.rate,
      inner: [window.innerWidth, window.innerHeight],
    }),
  };
}
