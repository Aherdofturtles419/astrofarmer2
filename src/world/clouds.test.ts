import { describe, expect, it } from 'vitest';
import { CIRCUMFERENCE, WORLD_SEED } from '../config';
import { wrapDelta } from '../math/util';
import { CloudField } from './clouds';

const snapshot = (f: CloudField) => f.clouds.map((c) => [c.s, c.wet, c.raining]);

describe('clouds and rain', () => {
  it('are the same at a given time however the time was reached (offline-safe)', () => {
    // Played frame by frame for 10 minutes...
    const played = new CloudField(WORLD_SEED);
    for (let t = 0; t <= 600; t += 1 / 30) played.update(t);
    played.update(600);
    // ...or skipped straight there, by a new field (as after reopening the game).
    const skipped = new CloudField(WORLD_SEED);
    skipped.update(600);
    expect(snapshot(skipped)).toEqual(snapshot(played));
  });

  it('drift at their own speeds, and a day later are where the speed puts them', () => {
    const f = new CloudField(WORLD_SEED);
    const day = 86400;
    f.update(day);
    for (const c of f.clouds) {
      expect(Math.abs(wrapDelta(c.s, c.s0 + c.speed * day, CIRCUMFERENCE))).toBeLessThan(1e-6);
    }
  });

  it('rain about a quarter of the time, changing gradually', () => {
    const f = new CloudField(WORLD_SEED);
    let wet = 0;
    let samples = 0;
    let jumps = 0;
    let prev = f.clouds.map((c) => c.wet);
    for (let t = 0; t < 3600; t += 0.5) {
      f.update(t);
      f.clouds.forEach((c, i) => {
        wet += c.wet;
        samples++;
        if (Math.abs(c.wet - prev[i]) > 0.2) jumps++;
      });
      prev = f.clouds.map((c) => c.wet);
    }
    expect(wet / samples).toBeGreaterThan(0.18);
    expect(wet / samples).toBeLessThan(0.32);
    expect(jumps).toBe(0);
  });

  it('start fair over the launch site, as in the concept art', () => {
    const f = new CloudField(WORLD_SEED);
    for (const c of f.clouds.slice(0, 4)) expect(c.wet).toBe(0);
  });
});
