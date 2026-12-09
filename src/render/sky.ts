import { ATMOSPHERE_HEIGHT, PLANET_RADIUS } from '../config';
import { Perlin } from '../math/noise';
import { Rng } from '../math/rng';
import { clamp, hex, ramp, smoothstep, TAU, type ColorStops, type RGB } from '../math/util';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';

/** Sky colours by how far through the atmosphere you are (0 = ground, 1 = space), from the concept art. */
const SKY: ColorStops = [
  [0, hex('#C6E8FF')],
  [0.07, hex('#A0D7FC')],
  [0.28, hex('#7CC2F7')],
  [0.47, hex('#5698E9')],
  [0.62, hex('#2C58B8')],
  [0.76, hex('#111F58')],
  [0.89, hex('#06091F')],
  [1, hex('#03040B')],
];
const SPACE: RGB = hex('#03040B');
export const SPACE_COLOR = '#03040b';
export const SPACE_RGB: RGB = SPACE;

/**
 * The colour of the daytime sky at atmosphere fraction t (0 = ground, 1 = space), seen over
 * black space, dimmed towards space by `day` (0 = night, 1 = day).
 */
export function skyColour(t: number, day: number): RGB {
  const c = ramp(SKY, clamp(t, 0, 1));
  return [SPACE[0] + (c[0] - SPACE[0]) * day, SPACE[1] + (c[1] - SPACE[1]) * day, SPACE[2] + (c[2] - SPACE[2]) * day];
}

/** The atmosphere gradient starts this far below the base radius (valleys go below it). */
const INNER = 220;
const SPAN = INNER + ATMOSPHERE_HEIGHT;

const STAR_COLORS = ['170,192,255', '205,218,255', '255,255,255', '255,241,214', '255,214,170'];
const STAR_ODDS = [0.12, 0.25, 0.38, 0.17, 0.08];

/**
 * Colour of the sky at atmosphere fraction t, as semi-transparent paint over the starfield:
 * stars show through more and more as the air thins (from 58% of the way up).
 */
function skyPaint(t: number): string {
  const c = ramp(SKY, t);
  const starsShow = smoothstep(0.58, 1, t);
  const alpha = 1 - starsShow;
  if (alpha < 0.003) return 'rgba(3,4,11,0)';
  const ch = (i: number): number => Math.round(clamp((c[i] - SPACE[i] * starsShow) / alpha, 0, 255));
  return `rgba(${ch(0)},${ch(1)},${ch(2)},${alpha.toFixed(3)})`;
}

export class Sky {
  private stars: HTMLCanvasElement | null = null;
  private size = 0;
  private readonly seed: number;
  private readonly stops: { offset: number; color: string }[] = [];

  constructor(seed: number) {
    this.seed = seed;
    this.stops.push({ offset: 0, color: skyPaint(0) });
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.stops.push({ offset: (INNER + t * ATMOSPHERE_HEIGHT) / SPAN, color: skyPaint(t) });
    }
  }

  /** Paint the starfield for this screen size. It is big enough to cover the screen at any rotation. */
  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const size = Math.ceil(Math.hypot(cssWidth, cssHeight)) + 4;
    const px = Math.ceil(size * dpr);
    const canvas = makeCanvas(px, px);
    const ctx = context2d(canvas);
    ctx.fillStyle = SPACE_COLOR;
    ctx.fillRect(0, 0, px, px);
    this.paintMilkyWay(ctx, px);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.paintStars(ctx, size);
    this.stars = canvas;
    this.size = size;
  }

  private paintMilkyWay(ctx: Ctx, px: number): void {
    const res = Math.ceil(px / 5);
    const low = makeCanvas(res, res);
    const lctx = context2d(low);
    const img = lctx.createImageData(res, res);
    const noise = new Perlin(this.seed + 31);
    const p0x = 0;
    const p0y = res * 0.12;
    const len = Math.hypot(res, res * 0.55);
    const dx = res / len;
    const dy = (res * 0.55) / len;
    const width = res * 0.1;
    const feature = res * 0.07;
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const dist = (x - p0x) * -dy + (y - p0y) * dx;
        const band = Math.exp(-((dist / width) ** 2));
        if (band < 0.01) continue;
        const tex = noise.fbm(x / feature, y / feature, 5);
        const dust =
          smoothstep(0.05, 0.35, noise.fbm(x / (feature * 0.45) + 9, y / (feature * 0.45), 4)) *
          Math.exp(-((dist / (width * 0.38)) ** 2));
        const glow = band * smoothstep(-0.25, 0.45, tex) * (1 - 0.7 * dust);
        const core = Math.exp(-((dist / (width * 0.42)) ** 2)) * smoothstep(0, 0.5, tex) * (1 - dust);
        const o = (y * res + x) * 4;
        img.data[o] = (0.085 * glow + 0.05 * core) * 255;
        img.data[o + 1] = (0.075 * glow + 0.04 * core) * 255;
        img.data[o + 2] = (0.13 * glow + 0.035 * core) * 255;
        img.data[o + 3] = 255;
      }
    }
    lctx.putImageData(img, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(low, 0, 0, px, px);
    ctx.globalCompositeOperation = 'source-over';
  }

  private paintStars(ctx: Ctx, size: number): void {
    const rng = new Rng(this.seed + 61);
    const area = size * size;
    const field = Math.round(area * 0.0024);
    const inBand = Math.round(area * 0.0012);
    const len = Math.hypot(size, size * 0.55);
    const dx = size / len;
    const dy = (size * 0.55) / len;
    const pick = (): number => {
      let u = rng.next();
      for (let i = 0; i < STAR_ODDS.length; i++) {
        u -= STAR_ODDS[i];
        if (u <= 0) return i;
      }
      return 2;
    };
    for (let i = 0; i < field + inBand; i++) {
      let x: number;
      let y: number;
      let b = 0.1 + 0.9 * rng.next() ** 7;
      if (i < field) {
        x = rng.range(0, size);
        y = rng.range(0, size);
      } else {
        const along = rng.next() * len;
        const off = Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(TAU * rng.next()) * size * 0.05;
        x = along * dx + dy * off;
        y = size * 0.12 + along * dy - dx * off;
        b *= 0.55;
      }
      const color = STAR_COLORS[pick()];
      const r = 0.35 + 0.85 * b * b;
      if (b < 0.4) {
        ctx.fillStyle = `rgba(${color},${Math.min(1, b * 1.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
        continue;
      }
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
      g.addColorStop(0, `rgba(${color},1)`);
      g.addColorStop(0.35, `rgba(${color},${(0.55 * b).toFixed(3)})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
      if (b > 0.72) {
        const spike = 4 + 9 * b;
        for (const [sx, sy] of [
          [1, 0],
          [0, 1],
        ]) {
          const lg = ctx.createLinearGradient(x - sx * spike, y - sy * spike, x + sx * spike, y + sy * spike);
          lg.addColorStop(0, `rgba(${color},0)`);
          lg.addColorStop(0.5, `rgba(${color},${(0.45 * b).toFixed(3)})`);
          lg.addColorStop(1, `rgba(${color},0)`);
          ctx.strokeStyle = lg;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(x - sx * spike, y - sy * spike);
          ctx.lineTo(x + sx * spike, y + sy * spike);
          ctx.stroke();
        }
      }
    }
  }

  /** Black space with stars and the Milky Way. Stars are infinitely far away, so they only turn with the camera. */
  drawSpace(ctx: Ctx, cam: Camera, starsVisible: boolean): void {
    cam.applyScreen(ctx);
    if (!this.stars || !starsVisible) {
      ctx.fillStyle = SPACE_COLOR;
      ctx.fillRect(0, 0, cam.width, cam.height);
      return;
    }
    const rho = cam.up - cam.skyTurn - Math.PI / 2;
    const c = Math.cos(rho) * cam.dpr;
    const s = Math.sin(rho) * cam.dpr;
    ctx.setTransform(c, s, -s, c, (cam.width / 2) * cam.dpr, (cam.height / 2) * cam.dpr);
    ctx.drawImage(this.stars, -this.size / 2, -this.size / 2, this.size, this.size);
  }

  /**
   * The blue atmosphere: a radial gradient centred on the planet that fades out into space.
   * `day` (0..1) fades it out at night, so the stars show.
   */
  drawAtmosphere(ctx: Ctx, cam: Camera, day = 1): void {
    if (day <= 0.003) return;
    cam.applyWorld(ctx);
    ctx.globalAlpha = day;
    const cx = -cam.x;
    const cy = -cam.y;
    const g = ctx.createRadialGradient(cx, cy, PLANET_RADIUS - INNER, cx, cy, PLANET_RADIUS + ATMOSPHERE_HEIGHT);
    for (const st of this.stops) g.addColorStop(st.offset, st.color);
    ctx.fillStyle = g;
    const ext = Math.hypot(cam.width, cam.height) / cam.zoom;
    ctx.fillRect(-ext, -ext, 2 * ext, 2 * ext);
    ctx.globalAlpha = 1;
  }
}
