import { describe, expect, it } from 'vitest';
import { MAX_PATCHES } from '../config';
import { buildHomeSystem } from '../world/home';
import { findGhosts } from './ghosts';
import type { StateVec } from './orbit';
import { predictPath } from './trajectory';
import { moonTransfer } from './transfer';

const { earth, moon } = buildHomeSystem();
const LEO = earth.radius + 3600;

/** The state turned by `angle` round Earth (positive = anticlockwise, i.e. backwards along a clockwise orbit). */
function turned(s: StateVec, angle: number): StateVec {
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  return { x: c * s.x - n * s.y, y: n * s.x + c * s.y, vx: c * s.vx - n * s.vy, vy: n * s.vx + c * s.vy };
}

describe('ghosts', () => {
  it('shows where the Moon will be at an encounter', () => {
    const patches = predictPath(earth, moonTransfer(earth, moon, 0, LEO, 25000), 0, MAX_PATCHES);
    const ghosts = findGhosts(patches, 0);
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]).toMatchObject({ body: moon, encounter: true });
    expect(ghosts[0].time).toBeCloseTo(patches[0].endTime, 6);
  });

  it('says how far a near miss misses by, and whether the ship is early or late', () => {
    const good = moonTransfer(earth, moon, 0, LEO, 0);
    // Leave a little later along the orbit (turned back): the Moon has already gone by.
    const late = findGhosts(predictPath(earth, turned(good, 0.6), 0, MAX_PATCHES), 0);
    expect(late).toHaveLength(1);
    expect(late[0].encounter).toBe(false);
    expect(late[0].early).toBeLessThan(-60);
    expect(late[0].miss).toBeGreaterThan(moon.soi);
    // Leave a little earlier: the ship gets there first.
    const early = findGhosts(predictPath(earth, turned(good, -0.6), 0, MAX_PATCHES), 0);
    expect(early).toHaveLength(1);
    expect(early[0].encounter).toBe(false);
    expect(early[0].early).toBeGreaterThan(60);
    // Early by a good part of the time the Moon takes to turn that far.
    const moonRate = (2 * Math.PI) / (2 * Math.PI * Math.sqrt(moon.def.orbit!.semiMajorAxis ** 3 / earth.mu));
    expect(early[0].early).toBeGreaterThan((0.3 / moonRate) * 0.5);
  });

  it('shows nothing for a low orbit far from the Moon', () => {
    const v = Math.sqrt(earth.mu / LEO);
    const patches = predictPath(earth, { x: LEO, y: 0, vx: 0, vy: -v }, 0, MAX_PATCHES);
    expect(findGhosts(patches, 0)).toEqual([]);
  });
});
