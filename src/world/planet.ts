import {
  CIRCUMFERENCE,
  PAD_MOUNT_HALF,
  PAD_MOUNT_TOP,
  PAD_S,
  PAD_SLAB_HALF,
  PAD_SLAB_TOP,
  PLANET_RADIUS,
  SITE_CENTER_S,
  SITE_HALF_WIDTH,
} from '../config';
import { Perlin } from '../math/noise';
import { Rng } from '../math/rng';
import { mix, smoothstep, wrap, wrapDelta } from '../math/util';

const SAMPLES = Math.round(CIRCUMFERENCE / 0.25);
/** Spacing of the terrain height table (about a quarter of a metre). */
export const TERRAIN_STEP = CIRCUMFERENCE / SAMPLES;

export interface Lake {
  index: number;
  /** Arc position of the lake's centre. */
  s: number;
  halfWidth: number;
  depth: number;
  /** Water surface height above the base radius. */
  level: number;
  /** Arc positions of the left and right shores (left < s < right, not wrapped). */
  left: number;
  right: number;
}

/**
 * Sample 2D noise along a circle so the pattern wraps seamlessly around the planet.
 * featureSize is roughly how many metres along the surface one noise "bump" spans.
 */
export function loopFbm(noise: Perlin, s: number, featureSize: number, cx: number, cy: number, octaves: number): number {
  const angle = s / PLANET_RADIUS;
  const radius = PLANET_RADIUS / featureSize;
  return noise.fbm(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), octaves);
}

function loopNoise(noise: Perlin, s: number, featureSize: number, cx: number, cy: number): number {
  const angle = s / PLANET_RADIUS;
  const radius = PLANET_RADIUS / featureSize;
  return noise.noise(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
}

/** Terrain before lakes are carved: layered noise, flattened around the launch site (as in render.py). */
function rawTerrain(noise: Perlin, s: number): number {
  const big = loopFbm(noise, s, 520, 0, 3.7, 4);
  const mid = loopFbm(noise, s, 130, 60, 9.1, 3);
  const mod = 0.55 + 0.9 * smoothstep(-0.25, 0.45, loopNoise(noise, s, 1100, 120, 21.3));
  const height = (62 * big + 12 * mid) * mod;
  const fromSite = Math.abs(wrapDelta(s, SITE_CENTER_S, CIRCUMFERENCE));
  return height * smoothstep(SITE_HALF_WIDTH, SITE_HALF_WIDTH + 240, fromSite);
}

/** The planet's shape: terrain heights all the way round, lakes, and ground queries for physics. */
export class Planet {
  /** Terrain height above the base radius, every TERRAIN_STEP metres around the planet. */
  readonly heights = new Float32Array(SAMPLES);
  readonly lakes: Lake[] = [];
  private readonly forestNoise: Perlin;

  constructor(seed: number) {
    const noise = new Perlin(seed + 11);
    const raw = new Float32Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) raw[i] = rawTerrain(noise, i * TERRAIN_STEP);
    this.heights.set(raw);
    this.carveLakes(new Rng(seed + 5), raw);
    this.forestNoise = new Perlin(seed + 23);
  }

  /** Terrain height above the base radius at arc position s (natural ground only). */
  height(s: number): number {
    const x = wrap(s, CIRCUMFERENCE) / TERRAIN_STEP;
    const i = Math.floor(x);
    const f = x - i;
    const a = this.heights[i % SAMPLES];
    const b = this.heights[(i + 1) % SAMPLES];
    return a + (b - a) * f;
  }

  /** Height of whatever the rocket would stand on: the terrain plus the launch pad. */
  groundHeight(s: number): number {
    const h = this.height(s);
    const fromPad = Math.abs(wrapDelta(s, PAD_S, CIRCUMFERENCE));
    if (fromPad <= PAD_MOUNT_HALF) return h + PAD_MOUNT_TOP;
    if (fromPad <= PAD_SLAB_HALF) return h + PAD_SLAB_TOP;
    return h;
  }

  /** Outward-facing unit normal of the terrain at s, in world coordinates. */
  normal(s: number): [number, number] {
    const slope = (this.height(s + 1) - this.height(s - 1)) / 2;
    const phi = s / PLANET_RADIUS;
    const sin = Math.sin(phi);
    const cos = Math.cos(phi);
    const k = (PLANET_RADIUS + this.height(s)) / PLANET_RADIUS;
    // Tangent pointing towards increasing s, then rotated a quarter turn to point outwards.
    const tx = slope * sin + k * cos;
    const ty = slope * cos - k * sin;
    const len = Math.hypot(tx, ty);
    return [-ty / len, tx / len];
  }

  /** The lake covering arc position s, if any. */
  lakeAt(s: number): Lake | undefined {
    for (const lake of this.lakes) {
      const d = wrapDelta(s, lake.s, CIRCUMFERENCE);
      if (d >= lake.left - lake.s && d <= lake.right - lake.s) return lake;
    }
    return undefined;
  }

  /** 0 = open meadow, 1 = dense forest. */
  forestDensity(s: number): number {
    return smoothstep(-0.32, 0.02, loopFbm(this.forestNoise, s, 240, 0, 4.2, 3));
  }

  /** Conifers are more common on higher ground. */
  coniferChance(s: number): number {
    return 0.12 + 0.72 * smoothstep(-6, 26, this.height(s));
  }

  /** Dig lake basins into valley floors away from the launch site. */
  private carveLakes(rng: Rng, raw: Float32Array): void {
    const h = this.heights;
    const step = Math.round(12 / TERRAIN_STEP);
    const window = Math.round(170 / TERRAIN_STEP);
    const candidates: number[] = [];
    for (let i = 0; i < SAMPLES; i += step) {
      const s = i * TERRAIN_STEP;
      if (Math.abs(wrapDelta(s, SITE_CENTER_S, CIRCUMFERENCE)) < SITE_HALF_WIDTH + 520) continue;
      let lowest = true;
      for (let j = -window; j <= window && lowest; j += step) {
        if (raw[(i + j + SAMPLES) % SAMPLES] < raw[i]) lowest = false;
      }
      if (lowest) candidates.push(s);
    }
    rng.shuffle(candidates);
    const chosen: number[] = [];
    for (const s of candidates) {
      if (chosen.length >= 6) break;
      if (chosen.every((o) => Math.abs(wrapDelta(s, o, CIRCUMFERENCE)) > 750)) chosen.push(s);
    }
    chosen.sort((a, b) => a - b);

    chosen.forEach((s, index) => {
      const halfWidth = rng.range(60, 125);
      const depth = rng.range(9, 17);
      const i0 = Math.round(s / TERRAIN_STEP);
      const h0 = raw[i0];
      const reach = Math.ceil((halfWidth + 80) / TERRAIN_STEP);
      for (let j = -reach; j <= reach; j++) {
        const idx = (i0 + j + SAMPLES) % SAMPLES;
        const x = Math.abs(j * TERRAIN_STEP);
        let v = mix(h[idx], h0, smoothstep(halfWidth + 80, halfWidth + 15, x));
        if (x < halfWidth) {
          const u = x / halfWidth;
          v -= depth * Math.pow(1 - u * u, 1.5);
        }
        h[idx] = v;
      }
      const level = h0 - 0.9;
      let l = 0;
      while (l < reach && h[(i0 - l + SAMPLES) % SAMPLES] < level) l++;
      let r = 0;
      while (r < reach && h[(i0 + r) % SAMPLES] < level) r++;
      this.lakes.push({
        index,
        s: i0 * TERRAIN_STEP,
        halfWidth,
        depth,
        level,
        left: (i0 - l) * TERRAIN_STEP,
        right: (i0 + r) * TERRAIN_STEP,
      });
    });
  }
}
