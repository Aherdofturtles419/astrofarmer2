import { describe, expect, it } from 'vitest';
import { Assembly } from './assembly';
import { layout, PROTOTYPE, type RocketDesign } from './design';
import { part, PARTS } from './parts';
import partsCsv from '../../design/data/parts.csv?raw';
import partTableText from './partTable.ts?raw';

describe('the parts catalog', () => {
  it('matches design/data/parts.csv (run `npm run parts` after changing the CSV)', async () => {
    const script = '../../scripts/parts-table.mjs';
    const { partTableSource } = (await import(/* @vite-ignore */ script)) as { partTableSource(csv: string): string };
    expect(partTableText).toBe(partTableSource(partsCsv));
  });

  it('reads every part with sensible numbers', () => {
    expect(Object.keys(PARTS)).toHaveLength(28);
    for (const p of Object.values(PARTS)) {
      expect(p.length).toBeGreaterThan(0);
      expect(p.massEmpty).toBeGreaterThan(0);
      expect(p.crashSpeed).toBeGreaterThan(0);
      if (p.stack) expect(p.diameterBottom).toBeGreaterThan(0);
      else expect(p.reach).toBeGreaterThan(0);
    }
    const engine = part('engine_launch_medium');
    expect(engine.thrust).toBe(900_000);
    expect(engine.veVacuum).toBeGreaterThan(engine.veSeaLevel);
    expect(part('tank_medium_long').fuel).toBe(42400 - 5300);
    expect(part('adapter_small_medium').diameterTop).toBe(3);
    expect(part('nose_medium').diameterTop).toBe(0);
  });
});

describe('the prototype design', () => {
  const a = Assembly.fromDesign(PROTOTYPE);

  it('adds up to the reference rocket of rocket-parts.md', () => {
    expect(a.mass).toBe(3000 + 2 * 42400 + 3000 + 2 * 100);
    // Thrust-to-weight on Earth's surface (7 m/s²) about 1.4, Δv about 850 at launch and 1,000 in vacuum.
    const twr = a.maxThrust / (a.mass * 7);
    expect(twr).toBeGreaterThan(1.35);
    expect(twr).toBeLessThan(1.5);
    expect(a.deltaV(1)).toBeGreaterThan(800);
    expect(a.deltaV(0)).toBeLessThan(1050);
    console.log(
      `prototype: ${(a.mass / 1000).toFixed(1)} t, ${a.height.toFixed(1)} m tall, TWR ${twr.toFixed(2)}, ` +
        `Δv ${a.deltaV(1).toFixed(0)} m/s at sea level, ${a.deltaV(0).toFixed(0)} m/s in vacuum, ` +
        `drag area per kg ${(a.dragArea / a.mass).toExponential(2)}`,
    );
  });

  it('stands on its engine bell, with the capsule on top', () => {
    const placed = layout(PROTOTYPE);
    const low = placed.reduce((m, p) => (p.b0 < m.b0 ? p : m));
    const top = placed.reduce((m, p) => (p.b1 > m.b1 ? p : m));
    expect(low.def.kind).toBe('engine');
    expect(low.b0).toBe(0);
    expect(top.def.kind).toBe('capsule');
    expect(a.height).toBeCloseTo(3 + 12 + 2.5, 6);
    // Fins stick out on both sides, mirrored.
    expect(a.left).toBeCloseTo(-a.right, 6);
    expect(a.comA).toBeCloseTo(0, 9);
  });

  it('gets lighter and its centre of mass moves as fuel burns, then the engine stops', () => {
    const b = Assembly.fromDesign(PROTOTYPE);
    const m0 = b.mass;
    const com0 = b.comB;
    let used = 0;
    let t = 0;
    while (!b.outOfFuel && t < 600) {
      used += b.burn(1, 1, 0.1, false).used;
      b.refresh();
      t += 0.1;
    }
    expect(b.outOfFuel).toBe(true);
    expect(used).toBeCloseTo(2 * (42400 - 5300), 3);
    expect(b.mass).toBeCloseTo(m0 - used, 3);
    // The tanks empty, so the capsule and engine count for more. They weigh the same and sit
    // about equally far from the tanks' middle, so the centre of mass only moves a little.
    expect(b.comB).not.toBeCloseTo(com0, 6);
    // At sea level the engine burns 900 kN ÷ 500 m/s = 1,800 kg/s: 74,200 kg lasts about 41 s.
    expect(t).toBeGreaterThan(40);
    expect(t).toBeLessThan(42);
    expect(b.burn(1, 1, 0.1, false).thrust).toBe(0);
  });

  it('uses no fuel with infinite fuel switched on', () => {
    const b = Assembly.fromDesign(PROTOTYPE);
    const r = b.burn(1, 0, 10, true);
    expect(r.thrust).toBe(900_000);
    expect(r.used).toBe(0);
    expect(b.fuel).toBe(b.fuelCapacity);
  });
});

describe('fuel groups', () => {
  // Two stages: an upper stage on a decoupler on a lower stage.
  const twoStage: RocketDesign = {
    name: 'Two stages',
    parts: [
      { part: 'probe_core' },
      { part: 'tank_small_short', parent: 0, at: 'below' },
      { part: 'engine_vacuum_small', parent: 1, at: 'below', stage: 1 },
      { part: 'decoupler_small', parent: 2, at: 'below', stage: 1 },
      { part: 'tank_small_long', parent: 3, at: 'below' },
      { part: 'engine_launch_small', parent: 4, at: 'below', stage: 0 },
    ],
  };

  it('an engine only drinks from tanks on its own side of a decoupler', () => {
    const a = Assembly.fromDesign(twoStage);
    const upper = a.parts.find((p) => p.def.id === 'tank_small_short')!;
    const lower = a.parts.find((p) => p.def.id === 'tank_small_long')!;
    expect(upper.group).not.toBe(lower.group);
    // Only the bottom engine is lit at rollout.
    expect(a.engines.map((e) => e.def.id)).toEqual(['engine_launch_small']);
    while (!a.outOfFuel) a.burn(1, 1, 0.5, false);
    expect(lower.fuel).toBe(0);
    expect(upper.fuel).toBe(upper.def.fuel);
    expect(a.reachableFuel).toBe(0);
  });
});
