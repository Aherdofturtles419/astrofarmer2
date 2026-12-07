import { Rng } from './rng';

/** 2D Perlin noise and fractal (fBm) layering, ported from concept/render.py. Output is roughly −1..1. */
export class Perlin {
  private readonly perm = new Uint16Array(512);
  private readonly gx = new Float64Array(256);
  private readonly gy = new Float64Array(256);

  constructor(seed: number) {
    const rng = new Rng(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    rng.shuffle(p);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) {
      const angle = rng.range(0, Math.PI * 2);
      this.gx[i] = Math.cos(angle);
      this.gy[i] = Math.sin(angle);
    }
  }

  noise(x: number, y: number): number {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const xi = x0 & 255;
    const yi = y0 & 255;
    const xj = (xi + 1) & 255;
    const yj = (yi + 1) & 255;
    const p = this.perm;
    const gx = this.gx;
    const gy = this.gy;
    const h00 = p[p[xi] + yi];
    const h10 = p[p[xj] + yi];
    const h01 = p[p[xi] + yj];
    const h11 = p[p[xj] + yj];
    const n00 = gx[h00] * fx + gy[h00] * fy;
    const n10 = gx[h10] * (fx - 1) + gy[h10] * fy;
    const n01 = gx[h01] * fx + gy[h01] * (fy - 1);
    const n11 = gx[h11] * (fx - 1) + gy[h11] * (fy - 1);
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = n00 + (n10 - n00) * u;
    const b = n01 + (n11 - n01) * u;
    return (a + (b - a) * v) * 1.41;
  }

  fbm(x: number, y: number, octaves = 5, lacunarity = 2, gain = 0.5): number {
    let total = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let i = 0; i < octaves; i++) {
      total += amp * this.noise(x * f + i * 17.3, y * f + i * 31.7);
      norm += amp;
      amp *= gain;
      f *= lacunarity;
    }
    return total / norm;
  }
}
