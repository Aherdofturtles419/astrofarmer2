import { describe, expect, it } from 'vitest';
import { EARTH } from '../config';
import { SkyTable } from './scattering';

const air = EARTH.atmosphere!;
const table = new SkyTable(air.scattering!, EARTH.body.radius, air.height);
const px = (c: readonly number[]): number[] => c.map((v) => Math.round(v * 255));

describe('the sky colour table', () => {
  it('builds quickly enough to make when a save loads', () => {
    console.log(`table built in ${table.buildMs.toFixed(0)} ms`);
    expect(table.buildMs).toBeLessThan(400);
  });

  it('matches the concept art at noon: pale at the ground, deep blue higher, near black at the top', () => {
    const ground = px(table.skyColour(0, Math.PI / 2));
    expect(Math.abs(ground[0] - 198)).toBeLessThan(4);
    expect(Math.abs(ground[1] - 232)).toBeLessThan(4);
    const mid = px(table.skyColour(0.47, Math.PI / 2));
    expect(mid[2]).toBeGreaterThan(mid[0] * 2);
    const top = table.skyColour(0.95, Math.PI / 2);
    expect(Math.max(...top)).toBeLessThan(0.2);
  });

  it('turns orange-red near the ground at sunset, and dark at night', () => {
    const sunset = px(table.skyColour(0, 0.0));
    expect(sunset[0]).toBeGreaterThan(sunset[2] * 2);
    const night = table.skyColour(0, -0.3);
    expect(Math.max(...night)).toBeLessThan(0.02);
  });

  it('gives white sunlight at noon and red sunlight at the horizon', () => {
    const noon = table.sunlight(0, Math.PI / 2);
    for (const c of noon) expect(c).toBeCloseTo(1, 2);
    const low = table.sunlight(0, 0.02);
    expect(low[0]).toBeGreaterThan(low[1] * 2);
    expect(low[1]).toBeGreaterThan(low[2]);
  });

  it('keeps the Sun up longer at the top of the air, where the horizon dips', () => {
    // 0.2 rad below the horizontal: set at the ground, still shining at the top of the air.
    expect(Math.max(...table.sunlight(0, -0.2))).toBe(0);
    expect(table.sunlight(1, -0.2)[0]).toBeGreaterThan(0.3);
  });
});
