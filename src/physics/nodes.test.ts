import { describe, expect, it } from 'vitest';
import { MAX_PATCHES } from '../config';
import { buildHomeSystem } from '../world/home';
import { propagate, orbitFromState, type StateVec } from './orbit';
import { applyBurn, burnLeft, planPath, stateOnPath, type ManeuverNode } from './nodes';

const { earth } = buildHomeSystem();
const LEO = earth.radius + 3600;
const v = Math.sqrt(earth.mu / LEO);
/** A circular orbit 3.6 km up, going clockwise (as every orbit in the game does). */
const ship: StateVec = { x: 0, y: LEO, vx: v, vy: 0 };

function node(time: number, prograde: number, radial = 0): ManeuverNode {
  return { time, prograde, radial, body: earth, target: { ...ship } };
}

describe('maneuver nodes', () => {
  it('plans the path after a prograde burn: a higher apoapsis half an orbit on', () => {
    const n = node(300, 60);
    const legs = planPath(earth, ship, 0, [n], MAX_PATCHES, 0);
    expect(legs.length).toBe(2);
    // The ship's own path stops at the node...
    const leg0 = legs[0];
    expect(leg0[leg0.length - 1].endTime).toBeCloseTo(300, 6);
    expect(leg0[leg0.length - 1].end).toBe('node');
    // ...and the plan after it starts there, higher on the far side.
    const plan = legs[1][0];
    expect(plan.leg).toBe(1);
    expect(plan.start).toBeCloseTo(300, 6);
    expect(plan.orbit.apoapsis).toBeGreaterThan(LEO + 1000);
    expect(plan.orbit.periapsis).toBeCloseTo(LEO, -1);
  });

  it('shows the whole node as left to burn before burning, and almost nothing once it is done', () => {
    const n = node(300, 60, -10);
    const legs = planPath(earth, ship, 0, [n], MAX_PATCHES, 0);
    const before = burnLeft(n, legs[0], 0, ship, earth)!;
    expect(before.prograde).toBeCloseTo(60, 6);
    expect(before.radial).toBeCloseTo(-10, 6);
    // Coast to the node and make the burn at once (an ideal, instant burn).
    const at: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    propagate(ship, 300, earth.mu, at);
    const after = applyBurn(at, 60, -10);
    const left = burnLeft(n, planPath(earth, after, 300, [n], MAX_PATCHES)[0], 300, after, earth)!;
    expect(left.total).toBeLessThan(0.01);
  });

  it('keeps the plan still while the ship burns early: what is left shrinks instead', () => {
    const n = node(300, 60);
    planPath(earth, ship, 0, [n], MAX_PATCHES, 0);
    const target = { ...n.target };
    // Half the burn, done 20 s early.
    const at: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    propagate(ship, 280, earth.mu, at);
    const half = applyBurn(at, 30, 0);
    const legs = planPath(earth, half, 280, [n], MAX_PATCHES);
    expect(n.target).toEqual(target);
    const left = burnLeft(n, legs[0], 280, half, earth)!;
    expect(left.total).toBeGreaterThan(25);
    expect(left.total).toBeLessThan(35);
  });

  it('chains nodes: raise the orbit, then circularise at the new apoapsis', () => {
    // Hohmann transfer to 6 km up.
    const r2 = earth.radius + 6000;
    const a = (LEO + r2) / 2;
    const dv1 = Math.sqrt(earth.mu * (2 / LEO - 1 / a)) - v;
    const half = Math.PI * Math.sqrt(a ** 3 / earth.mu);
    const dv2 = Math.sqrt(earth.mu / r2) - Math.sqrt(earth.mu * (2 / r2 - 1 / a));
    const nodes = [node(100, dv1), node(100 + half, dv2)];
    const legs = planPath(earth, ship, 0, nodes, MAX_PATCHES, 0);
    expect(legs.length).toBe(3);
    const final = legs[2][0].orbit;
    expect(final.e).toBeLessThan(0.002);
    expect(final.a).toBeCloseTo(r2, -1);
    // The second node sits at the first plan's apoapsis.
    const at = stateOnPath(legs[1], 100 + half)!;
    expect(Math.hypot(at.state.x, at.state.y)).toBeCloseTo(r2, -1);
    expect(orbitFromState(at.state, earth.mu).apoapsis).toBeCloseTo(r2, -1);
  });

  it('lets a node in the past stay a plan: the ship keeps its own path, the plan carries on from now', () => {
    const n = node(300, 60);
    planPath(earth, ship, 0, [n], MAX_PATCHES, 0);
    const at: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
    propagate(ship, 400, earth.mu, at);
    const legs = planPath(earth, at, 400, [n], MAX_PATCHES);
    expect(legs[0][0].end).not.toBe('node');
    expect(legs[1][0].start).toBe(0);
    expect(burnLeft(n, legs[0], 400, at, earth)!.total).toBeCloseTo(60, -1);
  });
});

describe('planning the Moon transfer with a node (step 17 try-it)', () => {
  it('finds a node on a low orbit whose plan meets the Moon', () => {
    const { earth: e, moon } = buildHomeSystem();
    const r2 = moon.def.orbit!.semiMajorAxis;
    const a = (LEO + r2) / 2;
    const dv = Math.sqrt(e.mu * (2 / LEO - 1 / a)) - v;
    const period = 2 * Math.PI * Math.sqrt(LEO ** 3 / e.mu);
    // Slide the node round one orbit, as a player drags it, until the plan shows an encounter.
    let found: { time: number; legs: ReturnType<typeof planPath> } | null = null;
    for (let t = 30; t < period + 30 && !found; t += period / 120) {
      const n: ManeuverNode = { time: t, prograde: dv, radial: 0, body: e, target: { ...ship } };
      const legs = planPath(e, ship, 0, [n], MAX_PATCHES, 0);
      if (legs[1].some((p) => p.end === 'enter' && p.next === moon)) found = { time: t, legs };
    }
    expect(found).not.toBeNull();
    // The plan goes on into the Moon's sphere: its next patch is round the Moon.
    expect(found!.legs[1].some((p) => p.body === moon)).toBe(true);
  });
});
