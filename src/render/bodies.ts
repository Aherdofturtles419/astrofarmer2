// Other bodies as the camera sees them: as discs at their real places (the map, or far out in
// space), and as pictures in the sky when seen from near a surface.
//
// In 2D the Moon, 222 km away, is far off screen whenever the camera is near the ground, so
// "the Moon in the sky" can't be drawn at its real place. Instead it is drawn like the stars:
// on a backdrop behind the world, in its real direction from the camera (straight up is the top
// of the screen, the horizons the sides), at its real apparent size scaled to the screen
// (SKY_SCALE). Bodies below the horizon are hidden. As the camera zooms out the backdrop fades
// and only the real discs are left.

import { SKY_SCALE } from '../config';
import { Rng } from '../math/rng';
import { clamp, smoothstep, TAU, wrapAngle } from '../math/util';
import type { Body } from '../world/system';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';

/** A body other than the camera's, placed in the camera's frame (the surface frame of the camera's body). */
export interface PlacedBody {
  body: Body;
  x: number;
  y: number;
}

/** Straight up on the sky backdrop is drawn this far down the screen (CSS px), below the flight numbers and time bar. */
const SKY_TOP = 200;

/** Size of the painted picture of each body (canvas pixels). */
const SPRITE = 160;

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade([r, g, b]: [number, number, number], k: number): string {
  return `rgb(${Math.round(clamp(r * k, 0, 255))},${Math.round(clamp(g * k, 0, 255))},${Math.round(clamp(b * k, 0, 255))})`;
}

/** Paint a simple picture of a body, seeded so it is the same every time. Lighting comes in step 7. */
function paintBody(body: Body): HTMLCanvasElement {
  const canvas = makeCanvas(SPRITE, SPRITE);
  const ctx = context2d(canvas);
  const c = SPRITE / 2;
  const r = SPRITE / 2 - 2;
  const base = hexRgb(body.def.surface.color);
  const rng = new Rng(body.def.surface.seed + 101);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, r, 0, TAU);
  ctx.clip();
  ctx.fillStyle = shade(base, 1);
  ctx.fillRect(0, 0, SPRITE, SPRITE);
  const style = body.def.surface.style;
  if (style === 'cratered') {
    // Dark maria, then craters with a dark floor and a bright rim.
    for (let i = 0; i < 7; i++) {
      const x = c + rng.range(-0.6, 0.6) * r;
      const y = c + rng.range(-0.6, 0.6) * r;
      const rr = rng.range(0.15, 0.34) * r;
      ctx.fillStyle = shade(base, 0.72);
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * rng.range(0.6, 1), rng.range(0, TAU), 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 26; i++) {
      const x = c + rng.range(-0.95, 0.95) * r;
      const y = c + rng.range(-0.95, 0.95) * r;
      const rr = r * 0.025 * Math.pow(6, rng.next());
      ctx.fillStyle = shade(base, 0.8);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = shade(base, 1.18);
      ctx.lineWidth = Math.max(1, rr * 0.25);
      ctx.beginPath();
      ctx.arc(x, y, rr, Math.PI * 0.9, Math.PI * 1.9);
      ctx.stroke();
    }
  } else if (style === 'earthlike') {
    // Darker green forests and blue lakes.
    for (let i = 0; i < 40; i++) {
      const x = c + rng.range(-1, 1) * r;
      const y = c + rng.range(-1, 1) * r;
      ctx.fillStyle = i % 4 === 0 ? 'rgb(70,130,200)' : shade(base, rng.range(0.75, 0.9));
      ctx.beginPath();
      ctx.arc(x, y, r * rng.range(0.03, 0.12), 0, TAU);
      ctx.fill();
    }
  }
  // Rounded look: darker towards the edge.
  const g = ctx.createRadialGradient(c - r * 0.25, c - r * 0.25, r * 0.2, c, c, r);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.7, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SPRITE, SPRITE);
  ctx.restore();
  if (body.air) {
    ctx.strokeStyle = 'rgba(120,180,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, r - 1.5, 0, TAU);
    ctx.stroke();
  }
  return canvas;
}

/** Draws bodies other than the one the camera is on. */
export class BodyPainter {
  private readonly sprites = new Map<string, HTMLCanvasElement>();

  private sprite(body: Body): HTMLCanvasElement {
    let s = this.sprites.get(body.id);
    if (!s) {
      s = paintBody(body);
      this.sprites.set(body.id, s);
    }
    return s;
  }

  /** One body's picture, centred at screen point (sx, sy) with radius r (CSS pixels). */
  private stamp(ctx: Ctx, body: Body, sx: number, sy: number, r: number): void {
    if (body.def.surface.style === 'none') {
      // The star: a plain bright disc for now (its look and glow come with sunlight, step 7).
      ctx.fillStyle = body.def.surface.color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
      return;
    }
    if (r < 2) {
      ctx.fillStyle = body.def.surface.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(r, 1.2), 0, TAU);
      ctx.fill();
      return;
    }
    // The painted disc fills the sprite less a 2 px border.
    const half = (r * SPRITE) / (SPRITE - 4);
    ctx.drawImage(this.sprite(body), sx - half, sy - half, 2 * half, 2 * half);
  }

  /** Each body as a disc at its real place, if it is on screen. */
  drawDiscs(ctx: Ctx, cam: Camera, bodies: readonly PlacedBody[], minRadius = 1.2): void {
    cam.applyScreen(ctx);
    for (const { body, x, y } of bodies) {
      const [sx, sy] = cam.toScreen(x, y);
      const r = Math.max(minRadius, body.radius * cam.zoom);
      if (sx < -r || sx > cam.width + r || sy < -r || sy > cam.height + r) continue;
      this.stamp(ctx, body, sx, sy, r);
    }
  }

  /**
   * The sky backdrop: each body in its real direction from the camera point, at its apparent
   * size. `strength` (0..1) fades the whole backdrop, `airAlpha` (0..1) is how much shows
   * through the daytime sky.
   */
  drawSky(ctx: Ctx, cam: Camera, bodies: readonly PlacedBody[], strength: number, airAlpha: number): void {
    if (strength <= 0.01) return;
    cam.applyScreen(ctx);
    // The dome: straight up is just below the buttons at the top of the screen, the horizons at
    // the sides of the screen at the height of the camera point.
    const cx = cam.width / 2;
    const horizon = cam.cy;
    const rx = cam.width * 0.47;
    const ry = Math.max(80, horizon - SKY_TOP);
    for (const { body, x, y } of bodies) {
      const dx = x - cam.x;
      const dy = y - cam.y;
      const dist = Math.hypot(dx, dy);
      // Angle from straight up (the camera's up), positive to the right.
      const phi = wrapAngle(cam.up - Math.atan2(dy, dx));
      const above = 1 - smoothstep(Math.PI * 0.42, Math.PI * 0.5, Math.abs(phi));
      if (above <= 0) continue;
      const sx = cx + Math.sin(phi) * rx;
      const sy = horizon - Math.cos(phi) * ry;
      const r = Math.max(1.5, Math.asin(Math.min(1, body.radius / dist)) * SKY_SCALE);
      ctx.globalAlpha = strength * above * airAlpha;
      this.stamp(ctx, body, sx, sy, r);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The ground of an airless body seen up close, before its terrain is built (step 6): a plain
   * disc, darker towards the centre.
   */
  drawPlainGround(ctx: Ctx, cam: Camera, body: Body): void {
    cam.applyWorld(ctx);
    const base = hexRgb(body.def.surface.color);
    const R = body.radius;
    const g = ctx.createRadialGradient(-cam.x, -cam.y, 0, -cam.x, -cam.y, R);
    g.addColorStop(0, shade(base, 0.12));
    g.addColorStop(0.9, shade(base, 0.45));
    g.addColorStop(0.995, shade(base, 0.8));
    g.addColorStop(1, shade(base, 1));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(-cam.x, -cam.y, R, 0, TAU);
    ctx.fill();
  }
}
