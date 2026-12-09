import { describe, expect, it } from 'vitest';
import { PHYSICS_WARP_LEVELS, RAILS_WARP_LEVELS } from '../config';
import { formatUniverseTime, UniverseClock } from './clock';

describe('universe clock', () => {
  it('runs at real speed, stops while paused, and skips', () => {
    const c = new UniverseClock();
    expect(c.tick(2)).toBe(2);
    c.setPaused(true);
    expect(c.tick(5)).toBe(0);
    c.skip(600); // skipping works while paused
    c.setPaused(false);
    c.tick(1);
    expect(c.time).toBe(603);
  });

  it('keeps the same offset from real time at normal speed; warp and skip move it', () => {
    const c = new UniverseClock();
    const real0 = 1000;
    const offset = c.offsetFrom(real0);
    c.tick(10);
    expect(c.offsetFrom(real0 + 10)).toBe(offset);
    c.warpUp(true);
    c.tick(10); // 5× for 10 s: 40 s more than real time
    expect(c.offsetFrom(real0 + 20)).toBe(offset + 40);
  });

  it('uses the rails ladder on rails and the physics ladder otherwise', () => {
    const c = new UniverseClock();
    for (let i = 0; i < 10; i++) c.warpUp(true);
    expect(c.rate).toBe(RAILS_WARP_LEVELS[RAILS_WARP_LEVELS.length - 1]);
    c.stopWarp();
    for (let i = 0; i < 10; i++) c.warpUp(false);
    expect(c.rate).toBe(PHYSICS_WARP_LEVELS[PHYSICS_WARP_LEVELS.length - 1]);
    // Physics warp is allowed anywhere, so it is kept...
    expect(c.enforce(false)).toBe(false);
    c.stopWarp();
    c.warpUp(true);
    // ...but rails warp stops as soon as it is no longer allowed.
    expect(c.enforce(false)).toBe(true);
    expect(c.rate).toBe(1);
  });

  it('formats universe time as a clock reading', () => {
    expect(formatUniverseTime(0)).toBe('T+ 0:00:00');
    expect(formatUniverseTime(3725)).toBe('T+ 1:02:05');
    expect(formatUniverseTime(2 * 86400 + 65)).toBe('T+ 2 d 00:01:05');
  });
});
