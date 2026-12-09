import { CIRCUMFERENCE, PLANET_RADIUS } from '../config';
import { Perlin } from '../math/noise';
import { hash01 } from '../math/rng';
import { clamp, smoothstep, wrap, wrapDelta } from '../math/util';
import { inArc, upAngleAt } from '../world/arc';
import { cloudImageJob, type CloudImage } from '../world/cloudImage';
import type { Cloud, CloudField } from '../world/clouds';
import type { Planet } from '../world/planet';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';
import { drawSprite, mipmap, type Sprite } from './sprites';

const R = PLANET_RADIUS;

interface CloudSprites {
  fair: Sprite;
  rain: Sprite;
  /** Height of the picture's top edge above the base radius. */
  top: number;
  /** Game time when the picture was finished (it fades in). */
  born: number;
}

/** The rain veil texture: 160 px across the shaft (−1..1), one pixel per metre down from the cloud base. */
const VEIL_W = 160;
const VEIL_H = 320;
const FALL_SPEED = 55;
/** Cloud pictures are painted for clouds this close to the camera (m along the surface)... */
const PAINT_RADIUS = 8000;
/** ...and thrown away again past this distance, to keep memory low on a 190 km planet. */
const FORGET_RADIUS = 12000;

function makeVeil(seed: number): HTMLCanvasElement {
  const noise = new Perlin(seed + 43);
  const canvas = makeCanvas(VEIL_W, VEIL_H);
  const ctx = context2d(canvas);
  const img = ctx.createImageData(VEIL_W, VEIL_H);
  for (let y = 0; y < VEIL_H; y++) {
    const below = y + 0.5;
    const vert = smoothstep(-3, 16, below);
    for (let x = 0; x < VEIL_W; x++) {
      const u = (x + 0.5) / (VEIL_W / 2) - 1;
      const m = u * 80; // metres across, for a typical shaft
      const n = noise.fbm(m / 18, below / 90 + 7, 3);
      const profile = smoothstep(1, 0.4, Math.abs(u) + 0.18 * n);
      const streak = 0.55 + 0.45 * smoothstep(-0.3, 0.4, noise.noise(m / 2.6 + 50, below / 55));
      const o = (y * VEIL_W + x) * 4;
      img.data[o] = 140;
      img.data[o + 1] = 153;
      img.data[o + 2] = 176;
      img.data[o + 3] = 255 * 0.5 * profile * streak * vert;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function imageToCanvas(data: Uint8ClampedArray<ArrayBuffer>, width: number, height: number): HTMLCanvasElement {
  const canvas = makeCanvas(width, height);
  context2d(canvas).putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

/**
 * Clouds and rain. Each cloud's picture is painted in the background a few milliseconds per
 * frame (nearest clouds first) and then reused; a fair and a rain version are cross-faded
 * as the cloud's weather changes.
 */
export class WeatherView {
  private readonly field: CloudField;
  private readonly sprites = new Map<number, CloudSprites>();
  private job: { cloud: Cloud; steps: Generator<void, CloudImage, void> } | null = null;
  private readonly veil: HTMLCanvasElement;
  private readonly planet: Planet;
  /** True when the Sun is to the east (screen right): cloud pictures, lit from the left, are mirrored. */
  sunOnRight = false;

  constructor(field: CloudField, seed: number, planet: Planet) {
    this.field = field;
    this.planet = planet;
    this.veil = makeVeil(seed);
  }


  /** The cloud pictures painted so far (fair and rain versions). */
  painted(): Sprite[] {
    return [...this.sprites.values()].flatMap((sp) => [sp.fair, sp.rain]);
  }

  /** Paint cloud pictures for up to budgetMs milliseconds, starting with the cloud nearest arc position nearS. */
  pump(budgetMs: number, nearS: number, time: number, maxDistance = PAINT_RADIUS): void {
    for (const c of this.field.clouds) {
      if (this.sprites.has(c.id) && Math.abs(wrapDelta(c.s, nearS, CIRCUMFERENCE)) > FORGET_RADIUS) this.sprites.delete(c.id);
    }
    const start = performance.now();
    while (performance.now() - start < budgetMs) {
      if (!this.job) {
        const cloud = this.nextCloud(nearS, maxDistance);
        if (!cloud) return;
        this.job = { cloud, steps: cloudImageJob(cloud, this.field.noise) };
      }
      const step = this.job.steps.next();
      if (step.done) {
        this.finish(this.job.cloud, step.value, time);
        this.job = null;
      }
    }
  }

  private nextCloud(nearS: number, maxDistance: number): Cloud | undefined {
    let best: Cloud | undefined;
    let bestD = maxDistance;
    for (const c of this.field.clouds) {
      if (this.sprites.has(c.id)) continue;
      const d = Math.abs(wrapDelta(c.s, nearS, CIRCUMFERENCE));
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private finish(cloud: Cloud, img: CloudImage, time: number): void {
    const ax = -img.left * img.res;
    const make = (data: Uint8ClampedArray<ArrayBuffer>): Sprite => ({
      levels: mipmap(imageToCanvas(data, img.width, img.height)),
      ax,
      ay: 0,
      res: img.res,
    });
    this.sprites.set(cloud.id, { fair: make(img.fair), rain: make(img.rain), top: img.top, born: time });
  }

  private fade(sp: CloudSprites, time: number): number {
    // After a jump back in time (debug only), treat the picture as long finished.
    if (time < sp.born) sp.born = time - 10;
    return clamp((time - sp.born) / 1.2, 0, 1);
  }

  /** Rain shafts under rain clouds. Drawn before the ground, which hides the part below the surface. */
  drawRain(ctx: Ctx, cam: Camera, time: number): void {
    const [nearest] = cam.radialRange();
    if (nearest > R + this.planet.maxHeight + 400) return;
    const view = cam.visibleArc(150);
    for (const c of this.field.clouds) {
      if (c.wet < 0.02 || !inArc(view, c.s, c.width)) continue;
      const sp = this.sprites.get(c.id);
      if (!sp) continue;
      const alpha = c.wet * this.fade(sp, time);
      const halfw = c.width * 0.36;
      // Rain trails behind the drifting cloud.
      const slant = c.speed >= 0 ? -0.22 : 0.22;
      const phi = c.s / R;
      // Cloud heights are measured from the broad rolling land below, so hills never poke through.
      const lift = this.planet.relief(c.s);
      const ox = (R + lift + c.base) * Math.sin(phi);
      const oy = (R + lift + c.base) * Math.cos(phi);
      const up = upAngleAt(c.s);

      // The veil: a sheared, streaky grey curtain (local frame: x along the ground, y metres down from the cloud base).
      cam.applyLocal(ctx, ox, oy, up, 1, true);
      ctx.transform(halfw / (VEIL_W / 2), 0, slant, 1, -halfw, 0);
      ctx.globalAlpha = alpha;
      const len = Math.min(VEIL_H, c.base + 60);
      ctx.drawImage(this.veil, 0, 0, VEIL_W, len, 0, 0, VEIL_W, len);
      ctx.globalAlpha = 1;

      // Falling streaks.
      if (cam.zoom < 0.2) continue;
      cam.applyLocal(ctx, ox, oy, up, 1, true);
      const span = c.base + 50;
      const count = Math.floor(((halfw * 2 * c.base) / 22) * 0.55);
      const path = new Path2D();
      const salt = c.id * 7;
      for (let k = 0; k < count; k++) {
        const a = (hash01(k, salt + 1) * 1.7 - 0.85) * halfw;
        const y = wrap(hash01(k, salt + 2) * span + time * FALL_SPEED * (0.85 + 0.3 * hash01(k, salt + 3)), span);
        if (y < 2) continue;
        const len2 = 5 + 8 * hash01(k, salt + 4);
        const x0 = a + slant * y;
        path.moveTo(x0, y);
        path.lineTo(x0 + slant * len2, y + len2);
      }
      ctx.strokeStyle = `rgba(214,226,244,${(0.5 * alpha).toFixed(3)})`;
      ctx.lineWidth = 1 / cam.zoom;
      ctx.stroke(path);
    }
  }

  drawClouds(ctx: Ctx, cam: Camera, time: number): void {
    const view = cam.visibleArc(150);
    for (const c of this.field.clouds) {
      if (!inArc(view, c.s, c.width)) continue;
      const sp = this.sprites.get(c.id);
      if (!sp) continue;
      const fade = this.fade(sp, time);
      const phi = c.s / R;
      const lift = this.planet.relief(c.s);
      const x = (R + lift + sp.top) * Math.sin(phi);
      const y = (R + lift + sp.top) * Math.cos(phi);
      const up = upAngleAt(c.s);
      ctx.globalAlpha = fade;
      drawSprite(ctx, cam, sp.fair, x, y, up, 1, this.sunOnRight);
      if (c.wet > 0.01) {
        ctx.globalAlpha = fade * c.wet;
        drawSprite(ctx, cam, sp.rain, x, y, up, 1, this.sunOnRight);
      }
    }
    ctx.globalAlpha = 1;
  }
}
