// Clouds and rain on Earth (design/systems/climate-and-weather.md).
//
// Worked out from the seed and universe time, not drifted along frame by frame, so that the
// weather is the same however the time was reached: playing, warping, skipping ahead, or (once
// saving exists) coming back after a day away. Nothing about the weather is saved.
//
// - Where a cloud is: its place at universe time 0 plus its drift speed × the time.
// - When it rains: each cloud's time is cut into "weather slots" of its own length; whether it
//   rains in slot n is decided by hashing (cloud, n), like rolling a die whose result is fixed by
//   the numbers. Between a dry slot and a wet one the cloud darkens over a few seconds.
//
// Browser-free (simulation code, decision 0007).
//
// Python comparison: hash01(a, b) is like random.Random(hash((a, b))).random(): the same
// inputs always give the same number, with no state to keep.

import { CIRCUMFERENCE } from '../config';
import { Perlin } from '../math/noise';
import { hash01, Rng } from '../math/rng';
import { smoothstep, wrap, wrapDelta } from '../math/util';

export interface Puff {
  a: number;
  b: number;
  rx: number;
  ry: number;
}

/** One cumulus cloud. It drifts along the surface and now and then turns into a rain cloud for a while. */
export interface Cloud {
  id: number;
  /** Arc position of the cloud's centre at universe time 0. */
  s0: number;
  /** Arc position of the cloud's centre now (set by CloudField.update). */
  s: number;
  /** Drift speed along the surface in m/s; the sign is the direction. */
  speed: number;
  /** Height of the flat cloud base above the planet's base radius. */
  base: number;
  width: number;
  height: number;
  puffs: Puff[];
  /** Length of this cloud's weather slots (s). */
  slot: number;
  /** Shifts this cloud's slots in time, so the clouds don't all change together (s). */
  slotShift: number;
  /** Hand-placed clouds stay fair in their first slot, so the first view matches the concept art. */
  fairAtStart: boolean;
  /** Raining now (set by CloudField.update). */
  raining: boolean;
  /** 0 = fair-weather cloud, 1 = full rain cloud, in between while it changes (set by update). */
  wet: number;
}

/** One cloud for about every 690 m of surface, as on the prototype's small planet. */
const CLOUD_COUNT = Math.round(CIRCUMFERENCE / 690);
/** Seconds a cloud takes to darken into a rain cloud, or clear again. */
const WEATHER_FADE = 6;
/** Weather slots last between these many seconds (each cloud its own length)... */
const SLOT_MIN = 28;
const SLOT_MAX = 48;
/** ...and a cloud rains in this share of them: on average about 50 s of rain, then 2.5 minutes dry. */
const RAIN_CHANCE = 0.25;

/** Puff layout for a fair-weather cumulus (from make_puffs in render.py). b is height above the base radius. */
function makePuffs(rng: Rng, w: number, ht: number, hb: number): Puff[] {
  const out: Puff[] = [];
  const n = Math.max(4, Math.floor(w / (ht * 0.45)));
  for (let i = 0; i < n; i++) {
    const a = -w / 2 + (w * (i + 0.5)) / n + (rng.range(-0.3, 0.3) * w) / n;
    const prof = Math.sqrt(Math.max(0, 1 - ((2 * a) / w) ** 2));
    const r = ht * rng.range(0.32, 0.45) * (0.55 + 0.45 * prof);
    out.push({ a, b: hb + r * 0.55 + ht * 0.35 * prof * rng.range(0.5, 1.0), rx: r, ry: r });
  }
  const extra = Math.floor(n / 2) + 1;
  for (let i = 0; i < extra; i++) {
    const a = rng.range(-w * 0.28, w * 0.28);
    const r = ht * rng.range(0.22, 0.33);
    out.push({ a, b: hb + ht * 0.55 + rng.range(0, ht * 0.2), rx: r, ry: r });
  }
  out.sort((p, q) => q.rx * q.ry - p.rx * p.ry);
  return out;
}

export class CloudField {
  readonly clouds: Cloud[] = [];
  /** Noise used when shading the clouds. */
  readonly noise: Perlin;
  /** Debug and screenshots: every cloud rains, whatever the time. */
  rainEverywhere = false;
  private readonly salt: number;

  constructor(seed: number) {
    const rng = new Rng(seed + 42);
    this.noise = new Perlin(seed + 41);
    this.salt = seed * 7919 + 17;

    // A few hand-placed clouds so the first screen looks like the concept art.
    this.add(rng, -250, 225, 150, 48, true);
    this.add(rng, 70, 172, 190, 60, true);
    this.add(rng, -500, 130, 200, 70, true);
    this.add(rng, 520, 205, 170, 56, true);

    let tries = 0;
    while (this.clouds.length < CLOUD_COUNT && tries++ < 20 * CLOUD_COUNT) {
      const s = rng.range(0, CIRCUMFERENCE);
      if (this.clouds.some((c) => Math.abs(wrapDelta(s, c.s0, CIRCUMFERENCE)) < 380)) continue;
      this.add(rng, s, rng.range(110, 250), rng.range(130, 290), rng.range(44, 92), false);
    }
    this.update(0);
  }

  private add(rng: Rng, s: number, base: number, width: number, height: number, fairAtStart: boolean): void {
    // Low clouds drift one way and high clouds the other, so clouds at the same height never cross.
    const direction = base < 180 ? 1 : -1;
    const slot = rng.range(SLOT_MIN, SLOT_MAX);
    this.clouds.push({
      id: this.clouds.length,
      s0: wrap(s, CIRCUMFERENCE),
      s: wrap(s, CIRCUMFERENCE),
      speed: direction * rng.range(1.5, 4),
      base,
      width,
      height,
      puffs: makePuffs(rng, width, height, base),
      slot,
      slotShift: fairAtStart ? 0 : rng.range(0, slot),
      fairAtStart,
      raining: false,
      wet: 0,
    });
  }

  /** Whether cloud c rains in its weather slot n. */
  private rainsIn(c: Cloud, n: number): boolean {
    if (c.fairAtStart && (n === 0 || n === -1)) return false;
    return hash01(n, this.salt + c.id * 131) < RAIN_CHANCE;
  }

  /** Put every cloud where it is, with its weather, at universe time t. Costs the same for any t. */
  update(t: number): void {
    for (const c of this.clouds) {
      c.s = wrap(c.s0 + c.speed * t, CIRCUMFERENCE);
      const u = t + c.slotShift;
      const n = Math.floor(u / c.slot);
      const into = u - n * c.slot;
      const now = this.rainsIn(c, n);
      const before = this.rainsIn(c, n - 1);
      c.raining = now || this.rainEverywhere;
      // Darken or clear over the first few seconds of a slot whose weather differs from the last.
      const k = now === before ? 1 : smoothstep(0, WEATHER_FADE, into);
      const wet = (before ? 1 : 0) + ((now ? 1 : 0) - (before ? 1 : 0)) * k;
      c.wet = this.rainEverywhere ? 1 : wet;
    }
  }
}
