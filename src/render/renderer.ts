import { ATMOSPHERE_HEIGHT, PLANET_RADIUS, WORLD_SEED } from '../config';
import { smoothstep } from '../math/util';
import type { RocketView } from './rocketView';
import type { Patch } from '../physics/trajectory';
import type { CloudField } from '../world/clouds';
import type { Planet } from '../world/planet';
import type { Body } from '../world/system';
import type { Vegetation } from '../world/vegetation';
import { BodyPainter, type PlacedBody } from './bodies';
import { Camera } from './camera';
import { MapView, type PlacedGhost } from './mapView';
import { GroundView } from './ground';
import { LaunchSiteView } from './launchSite';
import { MoonTerrain } from '../world/moonTerrain';
import { MoonGroundView } from './moonGround';
import { drawDial, drawMarkers, drawRocketMarker, drawTrajectory, makeVignette } from './overlay';
import type { Particles } from './particles';
import { drawRocket } from './rocketDraw';
import { context2d } from './shapes';
import { Sky } from './sky';
import { WeatherView } from './weather';

/** Everything the renderer needs to know about the current moment. */
export interface Frame {
  time: number;
  /** The body the camera is on: everything is drawn in its surface frame, centred on it. */
  body: Body;
  /** The other bodies, placed in that frame. */
  others: readonly PlacedBody[];
  rocket: RocketView;
  particles: Particles;
  /** The predicted path, one patch per sphere of influence, placed in the camera's frame. */
  paths: readonly Patch[];
  /** Where bodies will be when the path gets near them, placed in the camera's frame. */
  ghosts: readonly PlacedGhost[];
  /** 0 = the world view, 1 = the map (in between while switching). */
  map: number;
  /** How far the camera body's surface frame has turned now. */
  turn: number;
  /** Seconds since the rocket left the pad, or −1 while it stands on it. */
  liftoffAge: number;
  /** Bottom safe-area inset in CSS pixels (phones with gesture bars). */
  safeBottom: number;
  flying: boolean;
}

/** Draws one frame, back to front: space, sky, rain, ground, trees, buildings, clouds, rocket, overlays. */
export class Renderer {
  readonly cam = new Camera();
  readonly ground: GroundView;
  readonly weather: WeatherView;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sky: Sky;
  private readonly site: LaunchSiteView;
  private readonly bodies = new BodyPainter();
  private readonly mapView = new MapView();
  /** The Moon's ground, made the first time the camera is on the Moon. */
  private moonGround: MoonGroundView | null = null;
  private vignette: HTMLCanvasElement | null = null;

  constructor(canvas: HTMLCanvasElement, planet: Planet, vegetation: Vegetation, clouds: CloudField) {
    this.canvas = canvas;
    this.ctx = context2d(canvas);
    this.sky = new Sky(WORLD_SEED);
    this.ground = new GroundView(planet, vegetation, WORLD_SEED);
    this.site = new LaunchSiteView(planet);
    this.weather = new WeatherView(clouds, WORLD_SEED, planet);
  }

  /** Match the canvas to the screen: width × height CSS pixels at `dpr` canvas pixels each. */
  resize(width: number, height: number, dpr: number): void {
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.cam.width = width;
    this.cam.height = height;
    this.cam.dpr = dpr;
    this.sky.resize(width, height, dpr);
    this.vignette = makeVignette(width, height, dpr);
    // Resizing a canvas resets its drawing settings.
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'medium';
  }

  /**
   * Draw every tree, bush and cloud picture once at each of its sizes, as a speck the next
   * frame paints over. The browser copies a picture to the graphics card the first time it is
   * drawn; doing it now, behind the loading screen, avoids stutters later as the view zooms.
   */
  warmTextures(): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.02;
    for (const sprite of [...this.ground.sprites.all(), ...this.weather.painted()]) {
      for (const level of sprite.levels) ctx.drawImage(level, 0, 0, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  draw(f: Frame): void {
    const { ctx, cam } = this;
    const [nearest, farthest] = cam.radialRange();
    const onEarth = f.body.id === 'earth';
    // The map is a diagram: bodies as plain discs instead of the detailed ground.
    const diagram = f.map > 0.5;

    this.sky.drawSpace(ctx, cam, !onEarth || farthest > PLANET_RADIUS + 0.55 * ATMOSPHERE_HEIGHT);
    if (onEarth && nearest < PLANET_RADIUS + ATMOSPHERE_HEIGHT) this.sky.drawAtmosphere(ctx, cam);

    // Other bodies: in the sky when close to a surface, as discs at their real places further out.
    const air = f.body.air;
    const camAltitude = Math.hypot(cam.x, cam.y) - f.body.radius;
    const skyAir = air ? air.density(camAltitude) : 0;
    this.bodies.drawSky(ctx, cam, f.others, (1 - smoothstep(0.03, 0.01, cam.zoom)) * (1 - f.map), 1 - 0.3 * skyAir);
    const mapAlpha = smoothstep(0.3, 0.8, f.map);
    this.mapView.drawOrbits(ctx, cam, f.body, f.others, f.turn, mapAlpha);
    this.bodies.drawDiscs(ctx, cam, f.others, diagram ? 3 : 1.2);

    if (diagram) {
      this.bodies.drawDiscs(ctx, cam, [{ body: f.body, x: 0, y: 0 }], 3);
    } else if (onEarth) {
      this.ground.prepare(cam);
      this.weather.drawRain(ctx, cam, f.time);
      this.ground.drawCrust(ctx, cam);
      this.ground.drawTrees(ctx, cam, true);
      this.ground.drawWater(ctx, cam, f.time);
      this.ground.drawTrees(ctx, cam, false);
      this.ground.drawBushes(ctx, cam);
      this.ground.drawGrass(ctx, cam);
      this.site.draw(ctx, cam, f.time, f.liftoffAge);
      this.weather.drawClouds(ctx, cam, f.time);
    } else if (f.body.terrain instanceof MoonTerrain) {
      this.moonGround ??= new MoonGroundView(f.body.terrain);
      this.moonGround.prepare(cam);
      this.moonGround.draw(ctx, cam);
    } else {
      this.bodies.drawPlainGround(ctx, cam, f.body);
    }

    this.mapView.drawLabels(ctx, cam, f.body, f.others, f.ghosts, mapAlpha);

    // The predicted path goes behind the rocket and its smoke; its labels go on top of everything.
    f.paths.forEach((p, i) => drawTrajectory(ctx, cam, p, i));
    f.particles.drawSmoke(ctx, cam);
    if (!f.rocket.crashed) drawRocket(ctx, cam, f.rocket, f.time);
    f.particles.drawFire(ctx, cam);
    f.paths.forEach((p, i) => drawMarkers(ctx, cam, p, i === 0));
    drawRocketMarker(ctx, cam, f.rocket);

    cam.applyScreen(ctx);
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, cam.width, cam.height);
    if (!f.rocket.crashed) drawDial(ctx, cam, f.rocket, f.safeBottom, f.flying, !f.body.air);
  }
}
