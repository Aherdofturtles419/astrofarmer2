import { describe, expect, it } from 'vitest';
import { ASTRONAUT, CIRCUMFERENCE, VAB_S } from '../config';
import { wrapDelta } from '../math/util';
import { buildHomeSystem } from '../world/home';
import { Astronaut, astronautName, STAND, type WalkInput } from './astronaut';

const home = buildHomeSystem();
const { earth, moon, planet } = home;

/** Run the astronaut for `seconds` in 1/60 s steps with these controls (jump only on the first step). */
function run(a: Astronaut, seconds: number, input: WalkInput): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) a.step(1 / 60, i === 0 ? input : { ...input, jump: false });
}

/** Highest point of a jump from flat ground, and how long it lasted. */
function jump(body: typeof earth, s: number): { top: number; time: number } {
  const a = new Astronaut('Test', 1, body);
  a.standAt(body, s);
  const start = a.h;
  let top = 0;
  let time = 0;
  a.step(1 / 120, { dir: 0, run: false, jump: true });
  while (!a.grounded && time < 60) {
    a.step(1 / 120, STAND);
    time += 1 / 120;
    top = Math.max(top, a.h - start);
  }
  return { top, time };
}

describe('the astronaut', () => {
  it('walks and runs at the set speeds on flat ground, and stops', () => {
    const a = new Astronaut('Test', 1, earth);
    a.standAt(earth, VAB_S);
    run(a, 2, { dir: 1, run: false, jump: false });
    expect(a.vs).toBeCloseTo(ASTRONAUT.walkSpeed, 5);
    run(a, 2, { dir: 1, run: true, jump: false });
    expect(a.vs).toBeCloseTo(ASTRONAUT.runSpeed, 5);
    run(a, 2, STAND);
    expect(a.still).toBe(true);
    expect(a.grounded).toBe(true);
    // Going left too.
    const from = a.s;
    run(a, 1, { dir: -1, run: false, jump: false });
    expect(a.s).toBeLessThan(from);
    expect(a.facing).toBe(-1);
  });

  it('jumps the same push everywhere: about 1 m on Earth, about six times higher and longer on the Moon', () => {
    const e = jump(earth, VAB_S);
    const m = jump(moon, home.moonTerrain.flatMareSpot(0));
    expect(e.top).toBeGreaterThan(0.8);
    expect(e.top).toBeLessThan(1.2);
    expect(m.top / e.top).toBeGreaterThan(5);
    expect(m.time / e.time).toBeGreaterThan(5);
  });

  it('speeds up slowly in low gravity (grip × gravity)', () => {
    const a = new Astronaut('Test', 1, moon);
    a.standAt(moon, home.moonTerrain.flatMareSpot(0));
    run(a, 0.5, { dir: 1, run: false, jump: false });
    // On the Moon, gravity is about 1.2 m/s²: half a second of walking gets well under walking speed.
    expect(a.vs).toBeLessThan(1);
    expect(a.vs).toBeGreaterThan(0.3);
  });

  it('stops at the shore of a lake', () => {
    const lake = [...planet.lakes].sort((p, q) => Math.abs(wrapDelta(p.s, VAB_S, CIRCUMFERENCE)) - Math.abs(wrapDelta(q.s, VAB_S, CIRCUMFERENCE)))[0];
    const a = new Astronaut('Test', 1, earth);
    a.standAt(earth, lake.left - 40);
    run(a, 40, { dir: 1, run: true, jump: false });
    expect(a.s).toBeLessThan(lake.right);
    expect(a.deepWaterAt(a.s)).toBe(false);
    // ... and got near the water.
    expect(lake.left - a.s).toBeLessThan(40);
  });

  it('cannot walk up ground steeper than the steepest slope, and slides back down', () => {
    // Find a steep uphill on the Moon (crater walls and mountains).
    const terrain = home.moonTerrain;
    const a = new Astronaut('Test', 1, moon);
    let s = 0;
    for (; s < 200000; s += 0.5) if (a.slopeAt(s) > Math.tan(ASTRONAUT.maxSlope) * 1.3) break;
    expect(s).toBeLessThan(200000);
    a.standAt(moon, s);
    const start = terrain.height(s);
    run(a, 3, { dir: 1, run: true, jump: false });
    expect(a.h).toBeLessThanOrEqual(start + 0.5);
  });

  it('names each new astronaut differently', () => {
    expect(astronautName(1)).not.toBe(astronautName(2));
    expect(astronautName(11)).toBe(`${astronautName(1)} 2`);
  });
});
