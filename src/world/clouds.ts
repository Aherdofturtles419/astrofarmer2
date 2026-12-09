import { CIRCUMFERENCE } from '../config';
import { Perlin } from '../math/noise';
import { Rng } from '../math/rng';
import { clamp, wrap, wrapDelta } from '../math/util';

export interface Puff {
  a: number;
  b: number;
  rx: number;
  ry: number;
}

/** One cumulus cloud. It drifts along the surface and now and then turns into a rain cloud for a while. */
export interface Cloud {
  id: number;
  /** Arc position of the cloud's centre. */
  s: number;
  /** Drift speed along the surface in m/s; the sign is the direction. */
  speed: number;
  /** Height of the flat cloud base above the planet's base radius. */
  base: number;
  width: number;
  height: number;
  puffs: Puff[];
  raining: boolean;
  /** 0 = fair-weather cloud, 1 = full rain cloud. Changes gradually. */
  wet: number;
  /** Seconds until the weather of this cloud flips. */
  timer: number;
}

/** One cloud for about every 690 m of surface, as on the prototype's small planet. */
const CLOUD_COUNT = Math.round(CIRCUMFERENCE / 690);
/** Seconds a cloud takes to darken into a rain cloud, or clear again. */
const WEATHER_FADE = 6;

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

  constructor(seed: number) {
    const rng = new Rng(seed + 42);
    this.noise = new Perlin(seed + 41);

    // A few hand-placed clouds so the first screen looks like the concept art.
    this.add(rng, -250, 225, 150, 48, false, rng.range(40, 90));
    this.add(rng, 70, 172, 190, 60, false, rng.range(25, 60));
    this.add(rng, -500, 130, 200, 70, false, 7);
    this.add(rng, 520, 205, 170, 56, false, rng.range(30, 80));

    let tries = 0;
    while (this.clouds.length < CLOUD_COUNT && tries++ < 20 * CLOUD_COUNT) {
      const s = rng.range(0, CIRCUMFERENCE);
      if (this.clouds.some((c) => Math.abs(wrapDelta(s, c.s, CIRCUMFERENCE)) < 380)) continue;
      const raining = rng.chance(0.2);
      this.add(rng, s, rng.range(110, 250), rng.range(130, 290), rng.range(44, 92), raining, rng.range(10, 100));
    }
  }

  private add(rng: Rng, s: number, base: number, width: number, height: number, raining: boolean, timer: number): void {
    // Low clouds drift one way and high clouds the other, so clouds at the same height never cross.
    const direction = base < 180 ? 1 : -1;
    this.clouds.push({
      id: this.clouds.length,
      s: wrap(s, CIRCUMFERENCE),
      speed: direction * rng.range(1.5, 4),
      base,
      width,
      height,
      puffs: makePuffs(rng, width, height, base),
      raining,
      wet: raining ? 1 : 0,
      timer,
    });
  }

  update(dt: number): void {
    for (const c of this.clouds) {
      c.s = wrap(c.s + c.speed * dt, CIRCUMFERENCE);
      c.timer -= dt;
      if (c.timer <= 0) {
        c.raining = !c.raining;
        c.timer = c.raining ? 18 + Math.random() * 27 : 35 + Math.random() * 85;
      }
      const target = c.raining ? 1 : 0;
      c.wet += clamp(target - c.wet, -dt / WEATHER_FADE, dt / WEATHER_FADE);
    }
  }
}
