import { describe, expect, it } from 'vitest';
import { buildHomeSystem } from '../world/home';
import { Rocket } from '../physics/rocket';
import { layout, MOON_ROCKET, type RocketDesign } from './design';
import { DesignEditor, type Snap } from './editor';
import { part } from './parts';
import { autoStage, readouts, stagingWarnings } from './staging';

/** Snap a part onto the editor's design, dragged with its middle near a point (design coordinates), or fail the test. */
function snapAt(ed: DesignEditor, id: string, a: number, b: number): Snap {
  const s = ed.snap(part(id), a, b, 3);
  if (!s) throw new Error(`No place for ${id} near (${a}, ${b})`);
  return s;
}

/** The lowest point of the design so far, and the top (design coordinates). */
function extent(ed: DesignEditor): { bottom: number; top: number } {
  const placed = [...ed.placedById().values()];
  return { bottom: Math.min(...placed.map((p) => p.b0)), top: Math.max(...placed.map((p) => p.b1)) };
}

/** Add a stack part under the lowest part. */
function below(ed: DesignEditor, id: string): number {
  return ed.add(id, snapAt(ed, id, 0, extent(ed).bottom - part(id).length / 2));
}

/** A three-stage Moon rocket built from scratch, top down, as a player would. */
function threeStage(): DesignEditor {
  const ed = new DesignEditor();
  ed.start('capsule');
  below(ed, 'decoupler_medium');
  below(ed, 'tank_medium_short');
  below(ed, 'engine_vacuum_medium');
  below(ed, 'decoupler_medium');
  below(ed, 'tank_medium_short');
  below(ed, 'engine_vacuum_medium');
  below(ed, 'decoupler_medium');
  below(ed, 'tank_medium_long');
  const lowTank = below(ed, 'tank_medium_short');
  below(ed, 'engine_launch_medium');
  // Fins on the lowest tank and parachutes on the capsule, both mirrored.
  const t = ed.placedById().get(lowTank)!;
  ed.add('fins', snapAt(ed, 'fins', t.a1 + 0.5, t.b0 + 1));
  const c = ed.placedById().get(ed.parts[0].id)!;
  ed.add('parachute', snapAt(ed, 'parachute', c.a0 - 0.3, c.b0 + 1.5));
  return ed;
}

describe('the rocket editor', () => {
  it('builds a three-stage Moon rocket from scratch, staged automatically', () => {
    const ed = threeStage();
    expect(ed.parts).toHaveLength(15);
    const d = ed.toDesign();
    const kinds = d.parts.map((p) => part(p.part).kind);
    // Mirror symmetry put the fins and parachutes in pairs.
    expect(kinds.filter((k) => k === 'fins')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'parachute')).toHaveLength(2);
    // Launch engine first, then each decoupler with the engine above it, parachutes with the last decoupler.
    const stageOf = (id: string): number[] => d.parts.filter((p) => p.part === id).map((p) => p.stage ?? 0);
    expect(stageOf('engine_launch_medium')).toEqual([0]);
    expect(stageOf('engine_vacuum_medium').sort()).toEqual([1, 2]);
    expect(stageOf('decoupler_medium').sort()).toEqual([1, 2, 3]);
    expect(stageOf('parachute')).toEqual([3, 3]);
    expect(ed.stages()).toHaveLength(4);
    expect(ed.warnings()).toEqual([]);
    const r = ed.readouts();
    expect(r.twr).toBeGreaterThan(1);
    expect(r.deltaVVacuum).toBeGreaterThan(r.deltaVLaunch);
    // More than the built-in two-stage Moon rocket, which is enough for the trip there and back.
    expect(r.deltaVVacuum).toBeGreaterThan(readouts(MOON_ROCKET, 7).deltaVVacuum);
  });

  it('the automatic order matches the built-in Moon rocket', () => {
    const copy: RocketDesign = JSON.parse(JSON.stringify(MOON_ROCKET)) as RocketDesign;
    autoStage(copy);
    expect(copy.parts.map((p) => p.stage ?? 0)).toEqual(MOON_ROCKET.parts.map((p) => p.stage ?? 0));
  });

  it('roots the design at the capsule when built bottom up, so staging keeps the crew', () => {
    const ed = new DesignEditor();
    ed.start('engine_launch_medium');
    const up = (id: string): number => ed.add(id, snapAt(ed, id, 0, extent(ed).top + part(id).length / 2));
    up('tank_medium_long');
    up('decoupler_medium');
    up('engine_vacuum_medium');
    up('tank_medium_short');
    up('capsule');
    const d = ed.toDesign();
    expect(d.parts[0].part).toBe('capsule');
    // The same shape either way up.
    const placed = layout(d);
    expect(placed.find((p) => p.def.kind === 'capsule')!.b1).toBeCloseTo(extent(ed).top - extent(ed).bottom, 6);
    // Fire stage 1: the bottom drops away and the capsule stays on the vessel.
    const home = buildHomeSystem();
    const r = new Rocket(home.earth, d);
    const pieces = r.fireStage();
    expect(pieces).toHaveLength(1);
    expect(r.parts.crewed).toBe(true);
    expect(pieces[0].parts.parts.some((p) => p.def.id === 'engine_launch_medium')).toBe(true);
  });

  it('undoes and redoes', () => {
    const ed = threeStage();
    const n = ed.parts.length;
    ed.undo();
    expect(ed.parts.length).toBe(n - 2);
    ed.undo();
    expect(ed.parts.length).toBe(n - 4);
    ed.redo();
    expect(ed.parts.length).toBe(n - 2);
    ed.redo();
    expect(ed.parts.length).toBe(n);
    expect(ed.canRedo).toBe(false);
  });

  it('moves a part with everything below it, and removes one by dropping it on the tray', () => {
    const ed = threeStage();
    const d0 = ed.toDesign();
    // Pick up the lowest decoupler: it takes the first stage (two tanks, engine, fins) with it.
    const ids = ed.idsInOrder();
    const decouplers = d0.parts.flatMap((p, i) => (p.part === 'decoupler_medium' ? [i] : []));
    const lowDecoupler = ids[decouplers[decouplers.length - 1]];
    const held = ed.pickUp(lowDecoupler)!;
    expect(held.parts).toHaveLength(6);
    expect(ed.parts).toHaveLength(9);
    // Put it back under the lowest part left.
    ed.drop(held, ed.snap(part('decoupler_medium'), 0, extent(ed).bottom - 0.15, 3, held)!);
    expect(ed.parts).toHaveLength(15);
    expect(ed.warnings()).toEqual([]);
    // Remove the parachutes: picking one up takes its twin away too.
    const chute = ed.parts.find((p) => p.part === 'parachute')!;
    ed.pickUp(chute.id);
    ed.discard();
    expect(ed.parts.filter((p) => p.part === 'parachute')).toHaveLength(0);
    ed.undo();
    expect(ed.parts.filter((p) => p.part === 'parachute')).toHaveLength(2);
  });

  it('puts side boosters on side decouplers in pairs', () => {
    const ed = new DesignEditor();
    ed.start('capsule');
    below(ed, 'tank_medium_long');
    below(ed, 'engine_launch_medium');
    const tank = ed.placedById().get(ed.parts[1].id)!;
    ed.add('decoupler_side', snapAt(ed, 'decoupler_side', tank.a1 + 0.2, (tank.b0 + tank.b1) / 2));
    const dec = [...ed.placedById().entries()].find(([id]) => ed.parts.find((p) => p.id === id)!.part === 'decoupler_side' && ed.placedById().get(id)!.side > 0)!;
    ed.add('tank_small_long', snapAt(ed, 'tank_small_long', dec[1].a1 + 0.8, (dec[1].b0 + dec[1].b1) / 2));
    const booster = ed.parts.filter((p) => p.part === 'tank_small_long');
    expect(booster).toHaveLength(2);
    // An engine under one booster goes under both.
    const b = ed.placedById().get(booster[0].id)!;
    ed.add('engine_launch_small', snapAt(ed, 'engine_launch_small', b.a, b.b0 - 0.75));
    expect(ed.parts.filter((p) => p.part === 'engine_launch_small')).toHaveLength(2);
    // Boosters and core light together at launch; the side decouplers fire next.
    const d = ed.toDesign();
    expect(d.parts.filter((p) => part(p.part).kind === 'engine').map((p) => p.stage)).toEqual([0, 0, 0]);
    expect(d.parts.filter((p) => p.part === 'decoupler_side').map((p) => p.stage)).toEqual([1, 1]);
    expect(stagingWarnings(d, 7)).toEqual([]);
    // Nothing overlaps: a second pair of decouplers in the same spot is refused.
    expect(ed.snap(part('decoupler_side'), tank.a1 + 0.2, (tank.b0 + tank.b1) / 2, 0.3)).toBeNull();
  });

  it('warns about likely staging mistakes', () => {
    const ed = threeStage();
    // Move a parachute into the launch stage.
    const chute = ed.parts.find((p) => p.part === 'parachute')!;
    ed.setStage(chute.id, 0);
    expect(ed.manual).toBe(true);
    expect(ed.warnings()).toContain('Stage 0 opens a parachute as an engine lights');
    ed.autoStaging();
    expect(ed.warnings()).toEqual([]);
    const lonely = new DesignEditor();
    lonely.start('tank_medium_long');
    expect(lonely.warnings()).toContain('No engines');
  });

  it('swaps a tank for its long or short version', () => {
    const ed = threeStage();
    const tank = ed.parts.find((p) => p.part === 'tank_medium_short')!;
    expect(ed.variants(tank.id).map((d) => d.id)).toEqual(['tank_medium_short', 'tank_medium_long']);
    ed.swap(tank.id, 'tank_medium_long');
    expect(ed.parts.find((p) => p.id === tank.id)!.part).toBe('tank_medium_long');
  });
});
