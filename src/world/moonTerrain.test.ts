import { describe, expect, it } from 'vitest';
import { MOON_TERRAIN as T } from '../config';
import { MoonTerrain } from './moonTerrain';

const R = 8181;
const moon = new MoonTerrain(R, 1969);

describe("the Moon's surface", () => {
  it('is the same every time (fixed seed)', () => {
    const again = new MoonTerrain(R, 1969);
    for (let s = 0; s < moon.circumference; s += 997) expect(again.height(s)).toBe(moon.height(s));
  });

  it('has maria over about 30% of the way round, one on the near side', () => {
    let mare = 0;
    for (let s = 0; s < moon.circumference; s += 10) if (moon.mare(s) > 0.5) mare += 10;
    expect(mare / moon.circumference).toBeCloseTo(T.mariaShare, 1);
    expect(moon.mare(0)).toBe(1);
  });

  it('keeps under the tallest allowed height, with highlands above the maria', () => {
    expect(moon.maxHeight).toBeLessThanOrEqual(T.mountainHeightMax);
    expect(moon.maxHeight).toBeGreaterThan(T.mountainHeightMax * 0.7);
    let high = 0;
    let highN = 0;
    let low = 0;
    let lowN = 0;
    for (let s = 0; s < moon.circumference; s += 7) {
      if (moon.mare(s) === 1) {
        low += moon.height(s);
        lowN++;
      } else if (moon.mare(s) === 0) {
        high += moon.height(s);
        highN++;
      }
    }
    expect(high / highN).toBeGreaterThan(low / lowN + 60);
    // The maria are the Moon's "sea level": altitudes there read about 0.
    expect(Math.abs(low / lowN)).toBeLessThan(25);
  });

  it('has craters of every size: many small dips, a few big ones', () => {
    // Count local dips (a low point with ground at least `depth` higher within `width` on both sides).
    const dips = (width: number, depth: number): number => {
      let count = 0;
      for (let s = 0; s < moon.circumference; s += width / 4) {
        const h = moon.height(s);
        let lowest = true;
        for (let x = -width / 2; x <= width / 2 && lowest; x += width / 20) lowest = moon.height(s + x) >= h - 1e-6;
        if (lowest && moon.height(s - width) > h + depth && moon.height(s + width) > h + depth) count++;
      }
      return count;
    };
    const small = dips(10, 0.5);
    const big = dips(300, 15);
    expect(big).toBeGreaterThan(3);
    expect(small).toBeGreaterThan(big * 10);
  });

  it('has no cliffs: crater walls and mountainsides stay climbable-looking', () => {
    const slopes: number[] = [];
    for (let s = 0; s < moon.circumference; s += 5) slopes.push(Math.abs(moon.height(s + 5) - moon.height(s)) / 5);
    slopes.sort((a, b) => a - b);
    // Half the ground is gentler than about 20°, and almost none is steeper than about 65°.
    expect(slopes[Math.floor(slopes.length * 0.5)]).toBeLessThan(0.4);
    expect(slopes[Math.floor(slopes.length * 0.99)]).toBeLessThan(2.1);
  });

  it('has flat places to land on in the maria', () => {
    const s = moon.flatMareSpot(0);
    expect(moon.mare(s)).toBeGreaterThan(0.99);
    for (let x = -25; x <= 25; x += 1) expect(Math.abs(moon.height(s + x) - moon.height(s))).toBeLessThan(1);
  });
});
