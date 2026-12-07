import { describe, expect, it } from 'vitest';
import { CIRCUMFERENCE, PAD_MOUNT_TOP, PAD_S, VAB_S, WORLD_SEED } from '../config';
import { Planet } from './planet';

const planet = new Planet(WORLD_SEED);

describe('planet', () => {
  it('wraps seamlessly all the way round', () => {
    for (const s of [0, 1234.5, 5000]) {
      expect(planet.height(s + CIRCUMFERENCE)).toBeCloseTo(planet.height(s), 6);
    }
    expect(Math.abs(planet.height(CIRCUMFERENCE - 0.01) - planet.height(0.01))).toBeLessThan(0.05);
  });

  it('is flat at the launch site', () => {
    expect(planet.height(PAD_S)).toBeCloseTo(0, 6);
    expect(planet.height(VAB_S)).toBeCloseTo(0, 6);
    expect(planet.groundHeight(PAD_S)).toBeCloseTo(PAD_MOUNT_TOP, 6);
  });

  it('is deterministic', () => {
    const again = new Planet(WORLD_SEED);
    expect(again.height(4321)).toBe(planet.height(4321));
    expect(again.lakes).toEqual(planet.lakes);
  });

  it('has lakes whose water sits in a basin', () => {
    expect(planet.lakes.length).toBeGreaterThanOrEqual(3);
    for (const lake of planet.lakes) {
      expect(planet.height(lake.s)).toBeLessThan(lake.level - 5);
      expect(planet.height(lake.left - 1)).toBeGreaterThanOrEqual(lake.level - 0.01);
      expect(planet.height(lake.right + 1)).toBeGreaterThanOrEqual(lake.level - 0.01);
      expect(planet.lakeAt(lake.s)).toBe(lake);
    }
  });
});
