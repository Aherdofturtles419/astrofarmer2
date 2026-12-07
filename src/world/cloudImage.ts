import type { Perlin } from '../math/noise';
import { clamp, mix, smoothstep, type RGB } from '../math/util';
import type { Cloud } from './clouds';

/** Sprite pixels per metre. Clouds are soft, so this can be lower than the screen resolution. */
export const CLOUD_RES = 1.6;

/** One cloud's pixels, in fair-weather and rain colours (same shape, so they can be cross-faded). */
export interface CloudImage {
  width: number;
  height: number;
  fair: Uint8ClampedArray<ArrayBuffer>;
  rain: Uint8ClampedArray<ArrayBuffer>;
  /** Offset of the image's left edge from the cloud centre, along the surface (m). */
  left: number;
  /** Height of the image's top edge above the planet's base radius (m). */
  top: number;
  res: number;
}

interface Palette {
  lit: RGB;
  shade: RGB;
  base: number;
}

const FAIR: Palette = { lit: [1, 1, 1], shade: [0.7, 0.77, 0.87], base: 0.8 };
const RAIN: Palette = { lit: [0.7, 0.72, 0.78], shade: [0.36, 0.4, 0.48], base: 0.68 };

// Sunlight comes from the upper left, as in the concept art.
const SUN_LEN = Math.hypot(0.45, 0.9);
const SUN_A = -0.45 / SUN_LEN;
const SUN_B = 0.9 / SUN_LEN;

function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}

function writePixel(
  out: Uint8ClampedArray,
  o: number,
  pal: Palette,
  t: number,
  baseMix: number,
  rim: number,
  alpha: number,
): void {
  const kb = mix(pal.base, 1, baseMix);
  out[o] = (mix(pal.shade[0], pal.lit[0], t) * kb + rim) * 255;
  out[o + 1] = (mix(pal.shade[1], pal.lit[1], t) * kb + rim) * 255;
  out[o + 2] = (mix(pal.shade[2], pal.lit[2], t) * kb + rim) * 255;
  out[o + 3] = alpha * 255;
}

/**
 * Paint one cloud the way render.py does: a smooth union of round puffs, roughened with
 * noise, lit from the upper left and shadowed by its own puffs.
 *
 * This is a generator: it does a slice of the work and pauses at each `yield`, so the
 * game can spread the painting over several frames without stuttering.
 */
export function* cloudImageJob(cloud: Cloud, noise: Perlin): Generator<void, CloudImage, void> {
  const k = 5;
  const namp = 3;
  const res = CLOUD_RES;
  const inv = 1 / res;
  const { puffs, base: hb, height: ht } = cloud;

  let amin = Infinity;
  let amax = -Infinity;
  let bmax = -Infinity;
  for (const p of puffs) {
    amin = Math.min(amin, p.a - p.rx);
    amax = Math.max(amax, p.a + p.rx);
    bmax = Math.max(bmax, p.b + p.ry);
  }
  amin -= 12;
  amax += 12;
  bmax += 12;
  const bmin = hb - 8;
  const W = Math.ceil((amax - amin) * res);
  const H = Math.ceil((bmax - bmin) * res);
  const F = new Float32Array(W * H).fill(1e9);
  const bump = new Float32Array(W * H);

  // 1. Distance to the blended union of puffs, plus a "billow" highlight on each puff's sunny side.
  for (const p of puffs) {
    const rmin = Math.min(p.rx, p.ry);
    const margin = ((k + namp + 4) * Math.max(p.rx, p.ry)) / rmin;
    const x0 = Math.max(0, Math.floor((p.a - p.rx - margin - amin) * res));
    const x1 = Math.min(W - 1, Math.ceil((p.a + p.rx + margin - amin) * res));
    const y0 = Math.max(0, Math.floor((bmax - (p.b + p.ry + margin)) * res));
    const y1 = Math.min(H - 1, Math.ceil((bmax - (p.b - p.ry - margin)) * res));
    for (let y = y0; y <= y1; y++) {
      const db = (bmax - (y + 0.5) * inv - p.b) / p.ry;
      const row = y * W;
      for (let x = x0; x <= x1; x++) {
        const da = (amin + (x + 0.5) * inv - p.a) / p.rx;
        const e = Math.sqrt(da * da + db * db);
        const i = row + x;
        F[i] = smin(F[i], (e - 1) * rmin, k);
        if (e < 1.05) {
          const dir = da * SUN_A + db * SUN_B;
          if (dir > 0) {
            const v = smoothstep(1.05, 0.7, e) * Math.min(dir, 1) * smoothstep(0.35, 0.9, e);
            if (v > bump[i]) bump[i] = v;
          }
        }
      }
    }
    yield;
  }

  // 2. Roughen the outline with noise so the edges look fluffy.
  const offset = cloud.id * 7.31;
  for (let y = 0; y < H; y++) {
    const b = bmax - (y + 0.5) * inv;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      if (F[i] < namp + 8) F[i] += namp * noise.fbm((amin + (x + 0.5) * inv) / 11 + offset, b / 11, 4);
    }
    if ((y & 7) === 7) yield;
  }

  // 3. Shade each pixel: march towards the sun and count how much cloud is in the way.
  const sample = (a: number, b: number): number => {
    const fx = (a - amin) * res - 0.5;
    const fy = (bmax - b) * res - 0.5;
    if (fx < 0 || fy < 0 || fx >= W - 1 || fy >= H - 1) return 100;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const i = iy * W + ix;
    const upper = F[i] + (F[i + 1] - F[i]) * tx;
    const lower = F[i + W] + (F[i + W + 1] - F[i + W]) * tx;
    return upper + (lower - upper) * ty;
  };
  const step = Math.max(4, ht * 0.055);
  const fair = new Uint8ClampedArray(W * H * 4);
  const rain = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const b = bmax - (y + 0.5) * inv;
    const vert = smoothstep(hb, hb + ht * 0.85, b);
    const baseMix = smoothstep(hb, hb + ht * 0.35, b);
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const f = F[i];
      if (f >= 1.4) continue;
      const a = amin + (x + 0.5) * inv;
      const nb = noise.noise(a / 9, 3.3) * 0.8;
      const alpha = smoothstep(1.4, -1.4, f) * smoothstep(hb - 1 + nb, hb + 2.5 + nb, b);
      if (alpha <= 0.002) continue;
      let occ = 0;
      for (let j = 1; j <= 6; j++) {
        occ += smoothstep(2, -8, sample(a + SUN_A * step * j, b + SUN_B * step * j)) * (1 - 0.08 * j);
      }
      const light = Math.exp(-occ * 0.42);
      const t = clamp(0.16 + 0.7 * light + 0.24 * bump[i] + 0.12 * vert, 0, 1);
      const rim = 0.1 * smoothstep(-5, 0, f) * smoothstep(0.6, 1, light);
      writePixel(fair, i * 4, FAIR, t, baseMix, rim, alpha);
      writePixel(rain, i * 4, RAIN, t, baseMix, rim, alpha);
    }
    if ((y & 3) === 3) yield;
  }

  return { width: W, height: H, fair, rain, left: amin, top: bmax, res };
}
