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
import { clamp, smoothstep, TAU, wrapAngle, type RGB } from '../math/util';
import type { Body } from '../world/system';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';

/** A body other than the camera's, placed in the camera's frame (the surface frame of the camera's body). */
export interface PlacedBody {
  body: Body;
  x: number;
  y: number;
}

/** How a body is lit, for drawing its day and night sides (step 7). */
export interface DiscLight {
  /** Direction from the body towards the Sun, in the camera's frame (unit vector). */
  sunX: number;
  sunY: number;
  /** Cosine of the phase angle seen from the camera point: 1 = full, −1 = new. */
  cosPhase: number;
  /** Fraction of the Sun that reaches the body (less than 1 in a lunar eclipse). */
  sunlit: number;
  /** For the star: fraction of its disc not hidden by an eclipse (dims its glow). */
  shining: number;
}

/** Night side of a body on the map or in space: dark, but still showing against black space. */
const NIGHT_SIDE = 'rgba(4,7,18,0.86)';
/** The Sun's disc, white-yellow (design: "a white-yellow disc with a soft glow"). */
const SUN_DISC = '#fff8e6';

/**
 * The dark part of a disc of radius r centred at (0, 0), with the Sun towards +x. `k` is the
 * cosine of the phase angle: the line between day and night (the terminator) is half an
 * ellipse from the top of the disc to the bottom, k·r wide, bulging away from the Sun when
 * more than half is lit.
 */
function nightPath(r: number, k: number): Path2D {
  const p = new Path2D();
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = -1 + (2 * i) / n;
    const w = Math.sqrt(Math.max(0, 1 - t * t)) * r;
    if (i === 0) p.moveTo(-w, t * r);
    else p.lineTo(-w, t * r);
  }
  for (let i = n; i >= 0; i--) {
    const t = -1 + (2 * i) / n;
    const w = Math.sqrt(Math.max(0, 1 - t * t)) * r;
    p.lineTo(-k * w, t * r);
  }
  p.closePath();
  return p;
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

  /** The star: a white-yellow disc with a soft glow, dimmed by an eclipse. `tint` colours it through air. */
  private stampStar(ctx: Ctx, sx: number, sy: number, r: number, shining: number, tint: RGB | null): void {
    const alpha = ctx.globalAlpha;
    if (tint && tint[2] < 0.8) {
      // Low in the sky, the haze round the Sun glows in its colour: a wide sunset glow.
      const warm = 1 - tint[2];
      const wr = r * 14;
      const w = ctx.createRadialGradient(sx, sy, r, sx, sy, wr);
      const c = tint.map((v) => Math.round(255 * v)).join(',');
      w.addColorStop(0, `rgba(${c},${(0.5 * warm * shining).toFixed(3)})`);
      w.addColorStop(0.35, `rgba(${c},${(0.18 * warm * shining).toFixed(3)})`);
      w.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = w;
      ctx.fillRect(sx - wr, sy - wr, 2 * wr, 2 * wr);
    }
    const glowR = r * 4.5;
    const g = ctx.createRadialGradient(sx, sy, r * 0.8, sx, sy, glowR);
    g.addColorStop(0, `rgba(255,236,190,${(0.55 * (0.25 + 0.75 * shining)).toFixed(3)})`);
    g.addColorStop(0.25, `rgba(255,220,160,${(0.16 * (0.4 + 0.6 * shining)).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,210,150,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - glowR, sy - glowR, 2 * glowR, 2 * glowR);
    if (shining < 0.6) {
      // Near totality the Sun's pale outer glow (the corona) shows round the Moon.
      const c = 1 - shining / 0.6;
      const cr = r * 2.6;
      const corona = ctx.createRadialGradient(sx, sy, r * 0.95, sx, sy, cr);
      corona.addColorStop(0, `rgba(235,240,255,${(0.75 * c).toFixed(3)})`);
      corona.addColorStop(0.3, `rgba(220,228,255,${(0.25 * c).toFixed(3)})`);
      corona.addColorStop(1, 'rgba(210,220,255,0)');
      ctx.fillStyle = corona;
      ctx.fillRect(sx - cr, sy - cr, 2 * cr, 2 * cr);
    }
    ctx.globalAlpha = alpha * (0.35 + 0.65 * shining);
    ctx.fillStyle = tint ? `rgb(${tint.map((v) => Math.round(255 * v)).join(',')})` : SUN_DISC;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }

  /**
   * One body's picture, centred at screen point (sx, sy) with radius r (CSS pixels). With
   * `light`, the side away from the Sun is drawn dark: `dir` is the Sun's direction on screen,
   * `k` the cosine of the phase angle (0 for a disc seen from above, as on the map), and
   * `night` the colour of the dark side (the sky behind, when seen from the ground).
   */
  private stamp(
    ctx: Ctx,
    body: Body,
    sx: number,
    sy: number,
    r: number,
    light?: { dirX: number; dirY: number; k: number; sunlit: number; night: string; nightAlpha: number },
  ): void {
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
    if (!light) return;
    const alpha = ctx.globalAlpha;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.atan2(light.dirY, light.dirX));
    if (light.sunlit < 0.999) {
      // In another body's shadow (a lunar eclipse): the whole disc darkens to a dull red.
      ctx.globalAlpha = alpha * 0.85 * (1 - light.sunlit);
      ctx.fillStyle = 'rgb(40,12,8)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = Math.min(1, light.nightAlpha);
    ctx.fillStyle = light.night;
    ctx.fill(nightPath(r + 0.5, light.k));
    ctx.restore();
    ctx.globalAlpha = alpha;
  }

  /**
   * Each body as a disc at its real place, if it is on screen, seen from above: half lit, with
   * the lit half facing the Sun. `lights` gives each body's light (none for the star).
   */
  drawDiscs(ctx: Ctx, cam: Camera, bodies: readonly PlacedBody[], lights: ReadonlyMap<Body, DiscLight>, minRadius = 1.2): void {
    cam.applyScreen(ctx);
    for (const { body, x, y } of bodies) {
      const [sx, sy] = cam.toScreen(x, y);
      const r = Math.max(minRadius, body.radius * cam.zoom);
      const l = lights.get(body);
      if (body.def.surface.style === 'none') {
        const glow = r * 4.5;
        if (sx < -glow || sx > cam.width + glow || sy < -glow || sy > cam.height + glow) continue;
        this.stampStar(ctx, sx, sy, r, l?.shining ?? 1, null);
        continue;
      }
      if (sx < -r || sx > cam.width + r || sy < -r || sy > cam.height + r) continue;
      if (!l) {
        this.stamp(ctx, body, sx, sy, r);
        continue;
      }
      const [ex, ey] = cam.toScreen(x + l.sunX, y + l.sunY);
      this.stamp(ctx, body, sx, sy, r, { dirX: ex - sx, dirY: ey - sy, k: 0, sunlit: l.sunlit, night: NIGHT_SIDE, nightAlpha: 1 });
    }
  }

  /**
   * The sky backdrop: each body in its real direction from the camera point, at its apparent
   * size. `strength` (0..1) fades the whole backdrop, `airAlpha` (0..1) is how much shows
   * through the daytime sky.
   */
  drawSky(
    ctx: Ctx,
    cam: Camera,
    bodies: readonly PlacedBody[],
    lights: ReadonlyMap<Body, DiscLight>,
    strength: number,
    airAlpha: number,
    sky: { behind: string; sunTint: RGB | null },
  ): void {
    if (strength <= 0.01) return;
    cam.applyScreen(ctx);
    // The dome: straight up is just below the buttons at the top of the screen, the horizons at
    // the sides of the screen at the height of the camera point.
    const cx = cam.width / 2;
    const horizon = cam.cy;
    const rx = cam.width * 0.47;
    const ry = Math.max(80, horizon - SKY_TOP);
    const dome = bodies.map(({ body, x, y }) => {
      const dx = x - cam.x;
      const dy = y - cam.y;
      const dist = Math.hypot(dx, dy);
      // Angle from straight up (the camera's up), positive to the right.
      const phi = wrapAngle(cam.up - Math.atan2(dy, dx));
      return { body, dist, phi, sx: cx + Math.sin(phi) * rx, sy: horizon - Math.cos(phi) * ry };
    });
    const sun = dome.find((d) => d.body.def.surface.style === 'none');
    // Farthest first, so a nearer body passes in front (the Moon in front of the Sun).
    dome.sort((a, b) => b.dist - a.dist);
    for (const { body, dist, phi, sx, sy } of dome) {
      const above = 1 - smoothstep(Math.PI * 0.42, Math.PI * 0.5, Math.abs(phi));
      if (above <= 0) continue;
      const r = Math.max(1.5, Math.asin(Math.min(1, body.radius / dist)) * SKY_SCALE);
      const l = lights.get(body);
      if (body === sun?.body) {
        ctx.globalAlpha = strength * above;
        this.stampStar(ctx, sx, sy, r, l?.shining ?? 1, sky.sunTint);
        continue;
      }
      ctx.globalAlpha = strength * above * airAlpha;
      if (!l || !sun) {
        this.stamp(ctx, body, sx, sy, r);
        continue;
      }
      // Seen from the ground, the lit side faces the Sun along the sky, and how much of the
      // disc is lit is its phase. The dark side shows the sky behind it, so it hides the Sun
      // in an eclipse and the stars at night.
      const dirX = sun.sx - sx || 1;
      const dirY = sun.sy - sy;
      this.stamp(ctx, body, sx, sy, r, {
        dirX,
        dirY,
        k: l.cosPhase,
        sunlit: l.sunlit,
        night: sky.behind,
        nightAlpha: strength * above,
      });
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
