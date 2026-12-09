import { WORLD_SEED } from '../config';
import { clamp, rgb, smoothstep, type RGB } from '../math/util';
import type { RocketView } from './rocketView';
import type { Patch } from '../physics/trajectory';
import type { CloudField } from '../world/clouds';
import type { Planet } from '../world/planet';
import type { Body, StarSystem } from '../world/system';
import type { Vegetation } from '../world/vegetation';
import { BodyPainter, type PlacedBody } from './bodies';
import { Camera } from './camera';
import { MapView, type MapMark, type PlacedGhost } from './mapView';
import { GroundView } from './ground';
import { LaunchSiteView } from './launchSite';
import { MoonTerrain } from '../world/moonTerrain';
import { MoonGroundView } from './moonGround';
import { drawDial, drawMarkers, drawNodes, drawRocketMarker, drawTrajectory, makeVignette, type NodeMark } from './overlay';
import type { Particles } from './particles';
import { drawRocket } from './rocketDraw';
import { drawAstronaut, drawAstronautMarker, type AstronautView } from './astronautDraw';
import { context2d } from './shapes';
import { WorldLight } from './light';
import { Sky, skyColour, SPACE_RGB } from './sky';
import { SkyView } from './skyView';
import { WeatherView } from './weather';

/** Everything the renderer needs to know about the current moment. */
export interface Frame {
  time: number;
  /** All the bodies, for working out the light. */
  system: StarSystem;
  /** The body the camera is on: everything is drawn in its surface frame, centred on it. */
  body: Body;
  /** The other bodies, placed in that frame. */
  others: readonly PlacedBody[];
  /** The vessel being flown, or null while the player walks (it is then among `vessels` if it is here). */
  rocket: RocketView | null;
  /** The astronaut, when on foot on the camera's body. */
  astronaut: AstronautView | null;
  /** Other vessels near enough to draw (same body), in the surface frame. */
  vessels: readonly RocketView[];
  /** Size of the vessel rolled out last (m): the launch tower is built to fit it. */
  pad: { height: number; radius: number };
  particles: Particles;
  /** The predicted path, one patch per sphere of influence, placed in the camera's frame. */
  paths: readonly Patch[];
  /** Where bodies will be when the path gets near them, placed in the camera's frame. */
  ghosts: readonly PlacedGhost[];
  /** 0 = the world view, 1 = the map (in between while switching). */
  map: number;
  /** Other vessels and the astronaut as map icons. */
  marks: readonly MapMark[];
  /** How far the camera body's surface frame has turned now. */
  turn: number;
  /** Seconds since the rocket left the pad, or −1 while it stands on it. */
  liftoffAge: number;
  /** Bottom safe-area inset in CSS pixels (phones with gesture bars). */
  safeBottom: number;
  flying: boolean;
  /** The flown vessel's maneuver nodes, placed in the camera's frame. */
  nodes: readonly NodeMark[];
  /** Which way the next node's burn points (camera surface frame), for the dial; null if none. */
  nodeAngle: number | null;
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
  /** The light: the world layer and its colouring by day, night and eclipses. */
  readonly light = new WorldLight();
  private readonly skyViews = new Map<Body, SkyView | null>();

  constructor(canvas: HTMLCanvasElement, planet: Planet, vegetation: Vegetation, clouds: CloudField) {
    this.canvas = canvas;
    this.ctx = context2d(canvas);
    this.sky = new Sky(WORLD_SEED);
    this.ground = new GroundView(planet, vegetation, WORLD_SEED);
    this.site = new LaunchSiteView(planet);
    this.weather = new WeatherView(clouds, WORLD_SEED, planet);
  }

  /** The sky drawing for a body's air, made the first time it is needed. */
  private skyViewFor(body: Body): SkyView | null {
    let v = this.skyViews.get(body);
    if (v === undefined) {
      const table = this.light.tableFor(body);
      v = table ? new SkyView(table) : null;
      v?.resize(this.cam.width, this.cam.height);
      this.skyViews.set(body, v);
    }
    return v;
  }

  /** Match the canvas to the screen: width × height CSS pixels at `dpr` canvas pixels each. */
  resize(width: number, height: number, dpr: number): void {
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.cam.width = width;
    this.cam.height = height;
    this.cam.dpr = dpr;
    this.sky.resize(width, height, dpr);
    this.light.resize(this.canvas.width, this.canvas.height);
    for (const v of this.skyViews.values()) v?.resize(width, height);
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
    const { ctx, cam, light } = this;
    const [nearest] = cam.radialRange();
    const onEarth = f.body.id === 'earth';
    // The map is a diagram: bodies as plain discs instead of the detailed ground.
    const diagram = f.map > 0.5;
    light.update({ system: f.system, body: f.body, time: f.time, turn: f.turn }, cam);
    const lights = light.discLights(cam, f.others);
    const day = f.body.air ? light.daySky : 0;

    // Space and the stars behind everything; the stars show wherever the sky is thin or dark.
    this.sky.drawSpace(ctx, cam, true);
    const air = f.body.air;
    const camAltitude = Math.hypot(cam.x, cam.y) - f.body.radius;
    const camAir = air ? clamp(camAltitude / air.height, 0, 1) : 1;
    if (air && nearest < f.body.radius + air.height * 1.05) {
      // The air, coloured from the body's scattering table (or the old gradient without one).
      const view = this.skyViewFor(f.body);
      if (view) view.draw(ctx, cam, light.sunAngle, (psi) => light.sunVisibleAt(psi));
      else if (onEarth) this.sky.drawAtmosphere(ctx, cam, day);
    }

    // Other bodies: in the sky when close to a surface, as discs at their real places further out.
    const skyAir = air ? air.density(camAltitude) : 0;
    const here = light.here!;
    // Through air the Sun's disc takes the colour of the sunlight (orange low down, kept bright);
    // white in space. The dark side of the Moon shows the sky behind it.
    let sunTint: RGB | null = null;
    let behind = rgb(skyColour(camAir, onEarth ? day : 0));
    if (air) {
      const c = light.air.sunlight(camAir, here.sun.elevation);
      const m = Math.max(c[0], c[1], c[2], 1e-3);
      sunTint = [c[0] / m, c[1] / m, c[2] / m];
      const table = light.tableFor(f.body);
      if (table) {
        const k = Math.sqrt(1 - here.sun.eclipse);
        const sc = table.skyColour(camAir, here.sun.elevation).map((v) => v * k * 255);
        behind = rgb([Math.max(sc[0], SPACE_RGB[0]), Math.max(sc[1], SPACE_RGB[1]), Math.max(sc[2], SPACE_RGB[2])]);
      }
    }
    this.bodies.drawSky(ctx, cam, f.others, lights, (1 - smoothstep(0.03, 0.01, cam.zoom)) * (1 - f.map), 1 - 0.3 * skyAir * day, {
      behind,
      sunTint,
    });
    const mapAlpha = smoothstep(0.3, 0.8, f.map);
    this.mapView.drawOrbits(ctx, cam, f.body, f.others, f.turn, mapAlpha);
    this.bodies.drawDiscs(ctx, cam, f.others, lights, diagram ? 3 : 1.2);

    if (diagram) {
      this.bodies.drawDiscs(ctx, cam, [{ body: f.body, x: 0, y: 0 }], lights, 3);
      f.particles.drawSmoke(ctx, cam);
    } else {
      // The world layer: everything the Sun lights, coloured in one go by light.finish().
      const w = light.layer;
      light.begin(cam);
      if (onEarth) {
        this.ground.sunOnRight = this.weather.sunOnRight = light.sunSide > 0;
        this.ground.prepare(cam);
        this.weather.drawRain(w, cam, f.time);
        this.ground.drawCrust(w, cam);
        this.ground.drawTrees(w, cam, true);
        this.ground.drawWater(w, cam, f.time);
        this.ground.drawTrees(w, cam, false);
        this.ground.drawBushes(w, cam);
        this.ground.drawGrass(w, cam);
        this.site.draw(w, cam, f.time, f.liftoffAge, f.pad);
        this.weather.drawClouds(w, cam, f.time);
      } else if (f.body.terrain instanceof MoonTerrain) {
        this.moonGround ??= new MoonGroundView(f.body.terrain);
        this.moonGround.prepare(cam);
        this.moonGround.draw(w, cam);
      } else {
        this.bodies.drawPlainGround(w, cam, f.body);
      }
      f.particles.drawSmoke(w, cam);
      light.finish(ctx, cam);
    }

    this.mapView.drawLabels(ctx, cam, f.body, f.others, f.ghosts, mapAlpha);

    // The predicted path goes over the smoke and behind the rocket; its labels go on top of everything.
    // Colours count the patches of each leg (the ship's path, then each node's plan) from 0.
    f.paths.forEach((p, i) => drawTrajectory(ctx, cam, p, i - f.paths.findIndex((q) => q.leg === p.leg)));
    for (const v of f.vessels) if (!v.crashed) drawRocket(ctx, cam, v, f.time, light.rocket(v));
    if (f.rocket && !f.rocket.crashed) drawRocket(ctx, cam, f.rocket, f.time, light.rocket(f.rocket));
    // The astronaut on a layer in front of buildings and vessels (astronaut.md, "Walking").
    const a = f.astronaut;
    if (a && !diagram) drawAstronaut(ctx, cam, a, light.object(a.x, a.y, Math.atan2(a.y, a.x)));
    f.particles.drawFire(ctx, cam);
    f.paths.forEach((p, i) => drawMarkers(ctx, cam, p, i === 0 || (p.leg > 0 && f.paths[i - 1].leg !== p.leg)));
    drawNodes(ctx, cam, f.nodes);
    this.mapView.drawMarks(ctx, cam, f.marks, mapAlpha);
    if (f.rocket) drawRocketMarker(ctx, cam, f.rocket);
    if (a) drawAstronautMarker(ctx, cam, a);

    cam.applyScreen(ctx);
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, cam.width, cam.height);
    if (f.rocket && !f.rocket.crashed) drawDial(ctx, cam, f.rocket, f.safeBottom, f.flying, !f.body.air, f.nodeAngle);
  }
}
