// A star system: its bodies on fixed rails, worked out from universe time
// (design/foundations/time-and-simulation.md, "Bodies on rails" and "Coordinates").
//
// Browser-free (simulation code, decision 0007).
//
// Coordinates are nested. Each body has its own frame, centred on it and fixed against the
// stars (its "space frame"); the star's frame holds the planets, a planet's frame holds its
// moons and the vessels inside its sphere of influence. A vessel's position is always "which
// body, plus x, y in that body's frame", so numbers stay small and precise (a 64-bit float has
// fixed digits, so the further from 0, the coarser its smallest step). The body's surface frame
// turns with the body; see arc.ts.
//
// Python comparison: Body is like a class holding a dataclass (the BodyDef) plus a few methods;
// StarSystem is a dict from id to Body that also knows who orbits whom.

import { RAILS_CLEARANCE } from '../config';
import { ellipseState, type StateVec } from '../physics/orbit';
import { Air } from './air';
import { surfaceGravity, type BodyDef } from './body';
import { SmoothSphere, type Terrain } from './terrain';

/** Sphere-of-influence radius: orbit distance × (μ ÷ parent's μ)^0.4 (glossary). */
export function soiRadius(semiMajorAxis: number, mu: number, parentMu: number): number {
  return semiMajorAxis * Math.pow(mu / parentMu, 0.4);
}

/** One star, planet or moon, with its rails, spin, sphere of influence, ground and air. */
export class Body {
  readonly def: BodyDef;
  readonly id: string;
  readonly name: string;
  readonly radius: number;
  readonly mu: number;
  readonly parent: Body | null;
  readonly children: Body[] = [];
  /** The star system the body belongs to (set when the system is built). */
  system: StarSystem | null = null;
  /** Radius of the sphere of influence (m); Infinity for the star (until interstellar space exists). */
  readonly soi: number;
  /** How fast the surface frame turns, clockwise, in rad/s (0 = doesn't turn). */
  readonly turnRate: number;
  /** Closest and farthest distance from the parent's centre, and the fastest speed round it. */
  readonly nearest: number;
  readonly farthest: number;
  readonly fastest: number;
  /** The air, or null for an airless body. */
  readonly air: Air | null;
  /** The ground as the physics sees it. A plain sphere until the body's terrain is built. */
  terrain: Terrain;
  private readonly scratch: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };

  constructor(def: BodyDef, parent: Body | null) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.radius = def.body.radius;
    this.mu = def.body.mu;
    this.parent = parent;
    parent?.children.push(this);
    const o = def.orbit;
    if (o && parent) {
      this.soi = soiRadius(o.semiMajorAxis, this.mu, parent.mu);
      this.nearest = o.semiMajorAxis * (1 - o.eccentricity);
      this.farthest = o.semiMajorAxis * (1 + o.eccentricity);
      this.fastest = Math.sqrt(parent.mu * (2 / this.nearest - 1 / o.semiMajorAxis));
    } else {
      this.soi = Infinity;
      this.nearest = 0;
      this.farthest = 0;
      this.fastest = 0;
    }
    const period = def.body.rotationPeriod;
    if (period === 'locked') {
      // Tidally locked: one turn per orbit (the orbit's mean motion).
      this.turnRate = o && parent ? Math.sqrt(parent.mu / o.semiMajorAxis ** 3) : 0;
    } else {
      this.turnRate = period !== 0 ? (2 * Math.PI) / period : 0;
    }
    this.air = def.atmosphere ? new Air(def.atmosphere, surfaceGravity(def)) : null;
    this.terrain = new SmoothSphere(this.radius);
  }

  /** Height above the base radius where vessels can coast on rails: above the air, or clear of the tallest ground. */
  get railsHeight(): number {
    return this.air ? this.air.height : this.terrain.maxHeight + RAILS_CLEARANCE;
  }

  /** Position and velocity relative to the parent's centre at universe time t (zero for the star). */
  stateAt(t: number, out: StateVec = { x: 0, y: 0, vx: 0, vy: 0 }): StateVec {
    const o = this.def.orbit;
    if (!o || !this.parent) {
      out.x = out.y = out.vx = out.vy = 0;
      return out;
    }
    return ellipseState(o.semiMajorAxis, o.eccentricity, o.argPeriapsis, o.meanAnomalyAtEpoch, this.parent.mu, t, out);
  }

  /** Position and velocity relative to the star at the centre of the system. */
  private absoluteAt(t: number, out: StateVec): StateVec {
    out.x = out.y = out.vx = out.vy = 0;
    for (let b: Body | null = this; b && b.parent; b = b.parent) {
      const s = b.stateAt(t, b.scratch);
      out.x += s.x;
      out.y += s.y;
      out.vx += s.vx;
      out.vy += s.vy;
    }
    return out;
  }

  /** Where this body is relative to another body's centre (both space frames) at universe time t. */
  relativeTo(other: Body, t: number, out: StateVec = { x: 0, y: 0, vx: 0, vy: 0 }): StateVec {
    if (other === this) {
      out.x = out.y = out.vx = out.vy = 0;
      return out;
    }
    if (other === this.parent) return this.stateAt(t, out);
    const mine = this.absoluteAt(t, { x: 0, y: 0, vx: 0, vy: 0 });
    const theirs = other.absoluteAt(t, { x: 0, y: 0, vx: 0, vy: 0 });
    out.x = mine.x - theirs.x;
    out.y = mine.y - theirs.y;
    out.vx = mine.vx - theirs.vx;
    out.vy = mine.vy - theirs.vy;
    return out;
  }

  /**
   * How far the surface frame has turned (clockwise, rad, 0 to 2π) at universe time t. Worked
   * out from the time alone, so it is the same however the time was reached.
   *
   * A spinning body starts at 0. A tidally locked one turns with its mean motion, phased so that
   * the middle of its near side (arc position 0) faces the parent at periapsis; with an
   * elliptical orbit it rocks a little either side of that (libration, as on the real Moon).
   */
  turnAt(t: number): number {
    if (this.turnRate === 0) return 0;
    const period = (2 * Math.PI) / this.turnRate;
    // Wrap the time first, so the angle stays precise even after months of universe time.
    let turn = (((t % period) + period) % period) * this.turnRate;
    const o = this.def.orbit;
    if (this.def.body.rotationPeriod === 'locked' && o) {
      // The surface point at arc 0 points along world angle π/2 − turn; facing the parent at
      // periapsis means pointing along argPe + π when the mean anomaly is 0.
      turn += o.meanAnomalyAtEpoch - o.argPeriapsis - Math.PI / 2;
    }
    return ((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }
}

/** All the bodies of one star system, built from their descriptions. */
export class StarSystem {
  readonly bodies: Body[] = [];
  readonly star: Body;
  private readonly byId = new Map<string, Body>();

  /** `defs` must list each body after its parent (the star first). */
  constructor(defs: readonly BodyDef[]) {
    for (const def of defs) {
      const parent = def.orbit ? this.byId.get(def.orbit.parent) : undefined;
      if (def.orbit && !parent) throw new Error(`${def.id}: parent ${def.orbit.parent} must come first`);
      const body = new Body(def, parent ?? null);
      body.system = this;
      this.bodies.push(body);
      this.byId.set(def.id, body);
    }
    this.star = this.bodies[0];
  }

  get(id: string): Body {
    const b = this.byId.get(id);
    if (!b) throw new Error(`No body ${id}`);
    return b;
  }
}
