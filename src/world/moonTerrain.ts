// The Moon's ground (systems/planets-and-terrain.md, "The Moon's surface"; data/terrain.csv).
// Browser-free (simulation code, decision 0007).
//
// One height for every metre round the Moon, worked out once from a fixed seed, so the Moon is
// the same in every save (decision 0011). Built in layers, oldest first, the way the real
// Moon's surface formed:
//   1. rolling highlands, with mountain ranges in places;
//   2. big old craters, pounded into the highlands;
//   3. the maria: lava that flooded low basins flat, burying the old craters under it;
//   4. smaller, younger craters everywhere (fewer on the maria, which are younger).
// Craters follow a power law: along any line there are about twice as many of each size as of
// the size twice as big, from 5 m to 2 km across.
//
// Python comparison: the height table is like a numpy float32 array indexed by metre, and
// height(s) is np.interp with wrap-around.

import { MOON_TERRAIN as T } from '../config';
import { Perlin } from '../math/noise';
import { Rng } from '../math/rng';
import { clamp, smoothstep, TAU, wrap, wrapDelta } from '../math/util';
import { slopeNormal, type Terrain } from './terrain';

/** A mare: a flat dark plain, centred at arc position `s`, `width` metres across. */
export interface Mare {
  s: number;
  width: number;
}

/** Fractal noise that loops once round a circle of `circumference` metres, with features about `feature` metres apart. */
function loopFbm(noise: Perlin, s: number, circumference: number, feature: number, cx: number, octaves: number): number {
  const angle = (s / circumference) * TAU;
  const r = circumference / TAU / feature;
  return noise.fbm(cx + r * Math.cos(angle), 13.7 + r * Math.sin(angle), octaves);
}

export class MoonTerrain implements Terrain {
  readonly maxHeight: number;
  readonly minHeight: number;
  readonly radius: number;
  readonly circumference: number;
  readonly maria: readonly Mare[];
  /** Height above the base radius, one per metre (approximately) round the Moon. */
  private readonly heights: Float32Array;
  /** How much each sample is mare (1) or highland (0), for the colours. */
  private readonly mareTable: Float32Array;
  private readonly step: number;

  constructor(radius: number, seed: number) {
    this.radius = radius;
    this.circumference = TAU * radius;
    const L = this.circumference;
    const n = Math.round(L);
    this.step = L / n;
    const step = this.step;
    const h = new Float32Array(n);
    const rng = new Rng(seed);
    const noise = new Perlin(seed + 1);

    // Where the maria are: a big one on the near side (arc 0 faces Earth), the rest scattered.
    this.maria = MoonTerrain.placeMaria(rng, L);
    const mare = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * step;
      let m = 0;
      for (const sea of this.maria) {
        const d = Math.abs(wrapDelta(s, sea.s, L));
        m = Math.max(m, smoothstep(sea.width / 2 + T.mariaEdge / 2, sea.width / 2 - T.mariaEdge / 2, d));
      }
      mare[i] = m;
    }
    this.mareTable = mare;

    // 1. Highlands: rolling ground, and ridged mountain ranges where a slow noise says so.
    for (let i = 0; i < n; i++) {
      const s = i * step;
      const rolling = T.highlandRelief * loopFbm(noise, s, L, 2600, 0, 4);
      const where = smoothstep(0.05, 0.35, loopFbm(noise, s, L, 9000, 50, 2));
      const ridge = 1 - Math.abs(loopFbm(noise, s, L, 1400, 100, 4));
      h[i] = T.highlandLevel + rolling + T.mountainRelief * where * ridge * ridge;
    }

    // The craters, biggest (oldest) first, with their sizes from the power law.
    const craters = MoonTerrain.makeCraters(rng, L);
    const mareAt = (s: number): number => mare[Math.round(wrap(s, L) / step) % n];
    const [old, young] = [craters.filter((c) => c.d > T.mariaCraterMax), craters.filter((c) => c.d <= T.mariaCraterMax)];

    // 2. Big old craters: only where no mare will be, except a few young ones kept for after.
    const lateBig: Crater[] = [];
    for (const c of old) {
      const m = mareAt(c.s);
      if (m < 0.5) this.stamp(h, c);
      else if (rng.chance(0.12)) lateBig.push(c);
    }

    // 3. The maria: lava floods the basins flat (a few metres of gentle swell).
    for (let i = 0; i < n; i++) {
      const m = mare[i];
      if (m <= 0) continue;
      const flat = 4 * loopFbm(noise, i * step, L, 400, 200, 3);
      h[i] += (flat - h[i]) * m;
    }

    // 4. Younger craters on top: the few big young ones in the maria, then the small ones
    //    everywhere (fewer on the maria).
    for (const c of lateBig) this.stamp(h, c);
    const keepInMaria = T.craterCoverMaria / T.craterCoverHighlands;
    for (const c of young) {
      if (rng.next() < mareAt(c.s) * (1 - keepInMaria)) continue;
      this.stamp(h, c);
    }

    // Squeeze the highest peaks softly so nothing passes the tallest allowed height.
    const top = T.mountainHeightMax;
    const knee = top - 200;
    let max = -Infinity;
    let min = Infinity;
    for (let i = 0; i < n; i++) {
      if (h[i] > knee) h[i] = knee + (top - knee) * Math.tanh((h[i] - knee) / (top - knee));
      max = Math.max(max, h[i]);
      min = Math.min(min, h[i]);
    }
    this.heights = h;
    this.maxHeight = max;
    this.minHeight = min;
  }

  /** The maria: one big one centred on the near side, then others where they fit, `mariaShare` in all. */
  private static placeMaria(rng: Rng, L: number): Mare[] {
    const total = T.mariaShare * L;
    const out: Mare[] = [{ s: rng.range(-0.02, 0.02) * L, width: total * 0.45 }];
    let left = total - out[0].width;
    for (let tries = 0; left > 600 && tries < 200; tries++) {
      const width = Math.min(left, rng.range(0.12, 0.3) * total);
      const s = rng.range(0, L);
      // Keep a strip of highland between maria.
      if (out.some((m) => Math.abs(wrapDelta(s, m.s, L)) < (m.width + width) / 2 + 1500)) continue;
      out.push({ s, width });
      left -= width;
    }
    return out;
  }

  /** Craters from `craterDiameterMax` down to `craterDiameterMin`, biggest first. */
  private static makeCraters(rng: Rng, L: number): Crater[] {
    const out: Crater[] = [];
    for (let d0 = T.craterDiameterMax / 2; d0 >= T.craterDiameterMin * 0.999; d0 /= 2) {
      // Craters with diameters d0..2·d0 cover `craterCoverHighlands` of the line between them.
      const count = Math.max(1, Math.round((T.craterCoverHighlands * L) / (1.45 * d0)));
      for (let k = 0; k < count; k++) {
        const d = d0 * 2 ** rng.next();
        // The line through the Moon cuts most craters off-centre: a narrower, shallower slice.
        const off = rng.next() * 0.75;
        const cut = Math.sqrt(1 - off * off);
        const large = d >= T.craterLargeFrom;
        const ratio = large ? T.craterDepthRatioLarge : T.craterDepthRatioSmall;
        out.push({
          s: rng.range(0, L),
          d: d * cut,
          depth: d * ratio * cut * rng.range(0.7, 1.1),
          large,
          peak: large && d >= 800 && off < 0.4,
        });
      }
    }
    return out.sort((a, b) => b.d - a.d);
  }

  /** Press one crater into the height table. */
  private stamp(h: Float32Array, c: Crater): void {
    const n = h.length;
    const half = c.d / 2;
    const rim = c.depth * (c.large ? 0.15 : 0.22);
    const i0 = Math.floor((c.s - 2.5 * half) / this.step);
    const i1 = Math.ceil((c.s + 2.5 * half) / this.step);
    // The ground the crater is dug into, as a straight line from rim to rim (so on a slope the
    // floor tilts with it, and nothing inside is measured from a single point).
    const at = (x: number): number => h[((Math.round(x / this.step) % n) + n) % n];
    const left = at(c.s - half);
    const right = at(c.s + half);
    for (let i = i0; i <= i1; i++) {
      const j = ((i % n) + n) % n;
      const x = Math.abs(i * this.step - c.s) / half;
      if (x >= 1) {
        // Raised rim and thrown-out rock, fading away outside.
        h[j] += rim * Math.exp(-(x - 1) * 4.5);
        continue;
      }
      let p: number;
      if (c.large) {
        // Flat floor, then terraced-looking walls up to the rim, and a central peak in the biggest.
        p = -c.depth + (c.depth + rim) * smoothstep(0.45, 1, x) ** 1.3;
        if (c.peak) p += 0.35 * c.depth * smoothstep(0.14, 0, x);
      } else {
        // A simple bowl.
        p = -c.depth + (c.depth + rim) * x * x;
      }
      // Inside, the crater is measured from that rim-to-rim line (whatever bumps were there are
      // dug out, so the floor is smooth); near the rim from the ground there, so it meets it smoothly.
      const line = left + ((right - left) * (i * this.step - c.s + half)) / c.d;
      const w = 1 - smoothstep(0.5, 1, x);
      h[j] = (1 - w) * (h[j] + p) + w * (line + p);
    }
  }

  private sample(table: Float32Array, s: number): number {
    const n = table.length;
    const x = wrap(s, this.circumference) / this.step;
    const i = Math.floor(x);
    const f = x - i;
    const a = table[i % n];
    const b = table[(i + 1) % n];
    return a + (b - a) * f;
  }

  height(s: number): number {
    return this.sample(this.heights, s);
  }

  groundHeight(s: number): number {
    return this.sample(this.heights, s);
  }

  normal(s: number): [number, number] {
    return slopeNormal((x) => this.height(x), this.radius, s);
  }

  /**
   * A flat place on a mare, the nearest to arc position `from` (searching both ways): the ground
   * within ±`half` metres stays within 1 m of level. For landing tests and the debug console.
   */
  flatMareSpot(from = 0, half = 25): number {
    for (let d = 0; d < this.circumference / 2; d += 5) {
      for (const s of [from + d, from - d]) {
        if (this.mare(s) < 0.99) continue;
        const h0 = this.height(s);
        let ok = true;
        for (let x = -half; x <= half && ok; x += 2) ok = Math.abs(this.height(s + x) - h0) < 1;
        if (ok) return wrap(s, this.circumference);
      }
    }
    return from;
  }

  /** How much the ground at s is mare (1) rather than highland (0): for its colour. */
  mare(s: number): number {
    return clamp(this.sample(this.mareTable, s), 0, 1);
  }
}

interface Crater {
  /** Centre (arc position, m), diameter of the slice (m), depth (m). */
  s: number;
  d: number;
  depth: number;
  /** Flat floor (500 m and up), and a central peak (800 m and up, cut near the middle). */
  large: boolean;
  peak: boolean;
}
