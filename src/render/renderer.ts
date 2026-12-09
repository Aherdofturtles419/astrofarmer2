import { ATMOSPHERE_HEIGHT, PLANET_RADIUS, WORLD_SEED } from '../config';
import type { RocketView } from './rocketView';
import type { Trajectory } from '../physics/trajectory';
import type { CloudField } from '../world/clouds';
import type { Planet } from '../world/planet';
import type { Vegetation } from '../world/vegetation';
import { Camera } from './camera';
import { GroundView } from './ground';
import { LaunchSiteView } from './launchSite';
import { drawDial, drawMarkers, drawRocketMarker, drawTrajectory, makeVignette } from './overlay';
import type { Particles } from './particles';
import { drawRocket } from './rocketDraw';
import { context2d } from './shapes';
import { Sky } from './sky';
import { WeatherView } from './weather';

/** Everything the renderer needs to know about the current moment. */
export interface Frame {
  time: number;
  rocket: RocketView;
  particles: Particles;
  trajectory: Trajectory | null;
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

    this.sky.drawSpace(ctx, cam, farthest > PLANET_RADIUS + 0.55 * ATMOSPHERE_HEIGHT);
    if (nearest < PLANET_RADIUS + ATMOSPHERE_HEIGHT) this.sky.drawAtmosphere(ctx, cam);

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

    // The predicted path goes behind the rocket and its smoke; its labels go on top of everything.
    if (f.trajectory) drawTrajectory(ctx, cam, f.trajectory);
    f.particles.drawSmoke(ctx, cam);
    if (!f.rocket.crashed) drawRocket(ctx, cam, f.rocket, f.time);
    f.particles.drawFire(ctx, cam);
    if (f.trajectory) drawMarkers(ctx, cam, f.trajectory);
    drawRocketMarker(ctx, cam, f.rocket);

    cam.applyScreen(ctx);
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, cam.width, cam.height);
    if (!f.rocket.crashed) drawDial(ctx, cam, f.rocket, f.safeBottom, f.flying);
  }
}
