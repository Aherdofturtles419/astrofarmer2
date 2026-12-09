// Lighting the world as it is drawn (milestone 1 step 7).
//
// The ground, trees, buildings, clouds, rain and smoke are drawn onto a separate transparent
// canvas: the "world layer". Then they are coloured by the light in one go: every pixel of the
// layer is multiplied by the light colour where it stands (white at noon, orange at sunset,
// dim blue at night), and the layer is copied onto the screen over the sky.
//
// Why a separate layer? Canvas 2D can multiply ("multiply" blend mode), but it then also paints
// the empty sky. So the light is first painted onto a second canvas, cut down to the shape of
// the world layer ("destination-in" keeps only the pixels where the layer has something), and
// that is what gets multiplied onto the screen.
//
// The light depends on where on the body a point is: day on one side, night on the other, a
// twilight band between, and the Moon's shadow during an eclipse. It is painted as a "conic"
// gradient: colours by angle around the body's centre, like the hands of a clock.

import { clamp, smoothstep, TAU, type RGB } from '../math/util';
import { fromSurface, toSurface } from '../world/arc';
import { groundLight, lightAt, SIMPLE_AIR, type AirColours, type LightHere } from '../world/light';
import { SkyTable } from '../world/scattering';
import { SkyProbe } from '../world/sunlight';
import type { Body, StarSystem } from '../world/system';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';
import type { DiscLight, PlacedBody } from './bodies';
import type { RocketView } from './rocketView';

/** The light is painted this many times coarser than the screen, then stretched: it changes slowly across the screen. */
const LIGHT_RES = 8;
/** Colour stops round the whole body (one every 3°), when much of it is on screen. */
const FULL_STOPS = 120;
/** Colour stops across the visible part, when only a small stretch of surface is on screen. */
const ARC_STOPS = 24;

/** What the light needs to know about the moment. */
export interface LightScene {
  system: StarSystem;
  body: Body;
  time: number;
  /** How far the body's surface frame has turned. */
  turn: number;
}

/** The light on the rocket, and which side the Sun is on. */
export interface RocketLight {
  light: LightHere;
  /** Sun direction along the rocket's right-hand side (−1 = from the left, +1 = from the right). */
  side: number;
}

/** CSS colour from a light value (1 = full). */
export function lightCss(l: RGB): string {
  const c = (v: number): number => Math.round(clamp(v, 0, 1) * 255);
  return `rgb(${c(l[0])},${c(l[1])},${c(l[2])})`;
}

export class WorldLight {
  private readonly layerCanvas = makeCanvas(1, 1);
  private readonly maskCanvas = makeCanvas(1, 1);
  /** The light alone, at low resolution. */
  private readonly smallCanvas = makeCanvas(1, 1);
  private readonly small: Ctx = context2d(this.smallCanvas);
  /** Draw the world (ground, trees, clouds...) onto this between begin() and finish(). */
  readonly layer: Ctx = context2d(this.layerCanvas);
  private readonly mask: Ctx = context2d(this.maskCanvas);
  /** The colours the air gives the light (the camera body's, or none). */
  air: AirColours = SIMPLE_AIR;
  /** Each body's colour table, made the first time the camera is there. */
  private readonly tables = new Map<Body, SkyTable | null>();
  private probe: SkyProbe | null = null;
  private scene: LightScene | null = null;
  /** The light at the camera point, for the sky and the bodies in it. */
  here: LightHere | null = null;
  /** The Sun's direction from the body's centre, as a surface-frame angle (rad). */
  sunAngle = 0;
  /**
   * Where the Sun is across the sky at the camera: −1 low in the west (screen left), 0
   * overhead or underfoot, +1 low in the east (screen right).
   */
  sunSide = 0;

  resize(width: number, height: number): void {
    for (const c of [this.layerCanvas, this.maskCanvas]) {
      c.width = width;
      c.height = height;
    }
    this.smallCanvas.width = Math.ceil(width / LIGHT_RES) + 1;
    this.smallCanvas.height = Math.ceil(height / LIGHT_RES) + 1;
    this.layer.imageSmoothingEnabled = true;
    this.layer.imageSmoothingQuality = 'medium';
  }

  /** Work out the light for this frame. Call before drawing anything. */
  update(scene: LightScene, cam: Camera): void {
    this.scene = scene;
    const table = this.tableFor(scene.body);
    this.air = table ?? SIMPLE_AIR;
    this.probe = new SkyProbe(scene.system, scene.body, scene.time);
    const [x, y] = fromSurface(cam.x, cam.y, scene.turn);
    this.here = this.lightAtPoint(x, y);
    // East (clockwise round the body) at the camera point is (sin ψ, −cos ψ) for "up" at angle ψ.
    const [sx0, sy0] = toSurface(this.here.sun.dirX, this.here.sun.dirY, scene.turn);
    const psi = Math.atan2(cam.y, cam.x);
    this.sunSide = sx0 * Math.sin(psi) - sy0 * Math.cos(psi);
    const centre = this.probe.sun(0, 0);
    const [sx, sy] = toSurface(centre.dirX, centre.dirY, scene.turn);
    this.sunAngle = Math.atan2(sy, sx);
  }

  /**
   * The scattering colour table of a body's air, or null for a body with no air or with no
   * scattering settings (then the simple hand-tuned colours are used).
   */
  tableFor(body: Body): SkyTable | null {
    let t = this.tables.get(body);
    if (t === undefined) {
      const atm = body.def.atmosphere;
      t = atm?.scattering ? new SkyTable(atm.scattering, body.radius, atm.height) : null;
      this.tables.set(body, t);
    }
    return t;
  }

  /** Share of the Sun not eclipsed, seen from the surface at surface-frame angle psi. */
  sunVisibleAt(psi: number): number {
    const { body, turn } = this.scene!;
    const R = body.radius;
    const [x, y] = fromSurface(R * Math.cos(psi), R * Math.sin(psi), turn);
    return 1 - this.probe!.sun(x, y).eclipse;
  }

  /** Light at a point given in the body's space frame. */
  private lightAtPoint(x: number, y: number): LightHere {
    const body = this.scene!.body;
    const air = body.air;
    const h = Math.hypot(x, y) - body.radius;
    const frac = air ? clamp(h / air.height, 0, 1) : 0;
    const inAir = air ? 1 - smoothstep(0.3, 1, frac) : 0;
    return lightAt(this.probe!, x, y, air ? this.air : null, frac, inAir);
  }

  /** The light on flat ground at surface-frame angle psi (rad round the body's centre). */
  private surfaceColour(psi: number): RGB {
    const { body, turn } = this.scene!;
    const R = body.radius;
    const [x, y] = fromSurface(R * Math.cos(psi), R * Math.sin(psi), turn);
    return groundLight(this.lightAtPoint(x, y));
  }

  /** The light on the rocket, from the Sun's real direction. */
  rocket(view: RocketView): RocketLight {
    return this.object(view.x, view.y, view.angle);
  }

  /** The light on anything standing at (x, y) in the surface frame with its top towards `angle` (the astronaut too). */
  object(sx: number, sy: number, angle: number): RocketLight {
    const { turn } = this.scene!;
    const [x, y] = fromSurface(sx, sy, turn);
    const l = this.lightAtPoint(x, y);
    const [dx, dy] = toSurface(l.sun.dirX, l.sun.dirY, turn);
    // The rocket's right-hand side points along (sin a, −cos a) for nose angle a.
    const side = dx * Math.sin(angle) - dy * Math.cos(angle);
    return { light: l, side };
  }

  /**
   * How each body looks lit from the camera point: the Sun's direction from it, its phase, and
   * whether it is in a shadow. `self` is the camera's own body, at the origin (for the map).
   */
  discLights(cam: Camera, placed: readonly PlacedBody[]): Map<Body, DiscLight> {
    const { body, turn } = this.scene!;
    const probe = this.probe!;
    const [vx, vy] = fromSurface(cam.x, cam.y, turn);
    const out = new Map<Body, DiscLight>();
    const add = (b: Body, bx: number, by: number): void => {
      if (b === probe.system.star) {
        out.set(b, { sunX: 1, sunY: 0, cosPhase: 1, sunlit: 1, shining: 1 - (this.here?.sun.eclipse ?? 0) });
        return;
      }
      const sun = probe.sun(bx, by);
      // The phase: the angle between the Sun and the viewer, as seen from the body.
      let ox = vx - bx;
      let oy = vy - by;
      const d = Math.hypot(ox, oy) || 1;
      ox /= d;
      oy /= d;
      const [sx, sy] = toSurface(sun.dirX, sun.dirY, turn);
      out.set(b, {
        sunX: sx,
        sunY: sy,
        cosPhase: clamp(sun.dirX * ox + sun.dirY * oy, -1, 1),
        sunlit: b === body ? 1 : sun.visible,
        shining: 1,
      });
    };
    add(body, 0, 0);
    for (const p of placed) {
      const o = probe.others.find((q) => q.body === p.body);
      if (o) add(p.body, o.x, o.y);
      else if (p.body === probe.system.star) add(p.body, 0, 0);
    }
    return out;
  }

  /** How bright the daytime sky is at the camera (0 at night or in a total eclipse, 1 by day). */
  get daySky(): number {
    const sun = this.here?.sun;
    if (!sun) return 1;
    return smoothstep(-0.22, 0.12, sun.elevation) * (1 - 0.93 * sun.eclipse);
  }

  /** Clear the world layer, ready to draw on. */
  begin(cam: Camera): void {
    const ctx = this.layer;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cam.width * cam.dpr, cam.height * cam.dpr);
  }

  /** Colour the world layer by the light and copy it onto the screen. */
  finish(main: Ctx, cam: Camera): void {
    const { body } = this.scene!;
    const sm = this.small;
    const k = cam.dpr / LIGHT_RES;
    sm.setTransform(1, 0, 0, 1, 0, 0);
    sm.fillStyle = this.gradient(sm, cam, body, k);
    sm.fillRect(0, 0, this.smallCanvas.width, this.smallCanvas.height);

    const m = this.mask;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = 'copy';
    m.imageSmoothingEnabled = true;
    m.drawImage(this.smallCanvas, 0, 0, this.smallCanvas.width * LIGHT_RES, this.smallCanvas.height * LIGHT_RES);
    m.globalCompositeOperation = 'destination-in';
    m.drawImage(this.layerCanvas, 0, 0);
    m.globalCompositeOperation = 'source-over';

    main.setTransform(1, 0, 0, 1, 0, 0);
    main.drawImage(this.layerCanvas, 0, 0);
    main.globalCompositeOperation = 'multiply';
    main.drawImage(this.maskCanvas, 0, 0);
    main.globalCompositeOperation = 'source-over';
  }

  /** The light round the body as a conic gradient, in canvas pixels × k. */
  private gradient(ctx: Ctx, cam: Camera, body: Body, k: number): CanvasGradient {
    const R = body.radius;
    const [cx, cy] = cam.toScreen(0, 0);
    // Screen angle (clockwise from the right, y down) of the surface-frame direction psi.
    const screenAngle = (psi: number): number => -Math.PI / 2 - (psi - cam.up);
    const arc = cam.visibleArc(0.02 * R, R);
    let psiStart: number;
    let span: number;
    let n: number;
    if (arc.full) {
      psiStart = cam.up + Math.PI;
      span = TAU;
      n = FULL_STOPS;
    } else {
      // Arc positions run clockwise from the top: angle psi = π/2 − s/R.
      psiStart = Math.PI / 2 - arc.s0 / R;
      span = (arc.s1 - arc.s0) / R;
      n = ARC_STOPS;
    }
    const start = screenAngle(psiStart);
    const g = ctx.createConicGradient(start, cx * k, cy * k);
    for (let i = 0; i <= n; i++) {
      // Clockwise on screen is clockwise round the body: psi decreasing.
      const off = (i / n) * (span / TAU);
      g.addColorStop(off, lightCss(this.surfaceColour(psiStart - off * TAU)));
    }
    return g;
  }
}
