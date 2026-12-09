// The parts of one vessel as they are right now: what is left of each part, the fuel in each
// tank, which engines are lit, and what that adds up to (mass, centre of mass, inertia, the
// points that can touch the ground). The vessel moves as one rigid body (decision 0012); this
// only sets its numbers. Browser-free (decision 0007).
//
// Coordinates are the design's: a = metres right of the main axis, b = metres up from the
// design's lowest point (see design.ts).

import { DRAG_NOSE_FACTOR } from '../config';
import { DEFAULT_PAINT, layout, type Paint, type PlacedPart, type RocketDesign } from './design';
import type { PartDef } from './parts';

export interface LivePart extends PlacedPart {
  /** Fuel left in this part (kg). */
  fuel: number;
  /** Engines: lit (their stage has fired). */
  lit: boolean;
  /** Which fuel group the part is in: engines burn fuel from tanks in their own group. */
  group: number;
  /** Electricity stored in this part (EC): capsules, probe cores and batteries hold some. */
  charge: number;
  /** Engines: thrust in the last burn step (N). */
  output: number;
  /** Parachutes: 0 packed, opening up to 1 (fully open), −1 torn. */
  chute: number;
}

/** A point on the vessel's outline that can touch the ground. */
export interface Contact {
  a: number;
  b: number;
  /** Index (in `parts`) of the part it belongs to: its crash speed counts. */
  part: number;
}

/** One stage of `Assembly.stagePlan`. */
export interface StagePlan {
  deltaV: number;
  thrust: number;
  mass: number;
  burnTime: number;
}

/** What the engines did during one burn step. */
export interface BurnResult {
  /** Total thrust (N), along the vessel's axis. */
  thrust: number;
  /** Fuel used (kg). */
  used: number;
}

const tankMass = (p: LivePart): number => p.def.massEmpty + p.fuel;

/** Parts of a vessel, with their summed-up numbers. Call `refresh()` after changing fuel or parts. */
export class Assembly {
  readonly parts: LivePart[];
  /** Total mass (kg). */
  mass = 0;
  /** Centre of mass (design coordinates). */
  comA = 0;
  comB = 0;
  /** Moment of inertia about the centre of mass divided by the mass (m²). */
  inertia = 1;
  /** Height and the tallest point (m), and how far the vessel reaches left and right of its axis. */
  top = 0;
  bottom = 0;
  left = 0;
  right = 0;
  /** Area the air pushes on when flying nose first (m²). */
  dragArea = 0;
  contacts: Contact[] = [];
  /** The colours it was painted in its design (pieces that break off keep them). */
  paint: Paint;

  constructor(parts: LivePart[], paint: Paint = DEFAULT_PAINT) {
    this.parts = parts;
    this.paint = paint;
    this.regroup();
    this.refresh();
  }

  /** A new vessel's parts from a design: tanks full, the first stage's engines lit. */
  static fromDesign(design: RocketDesign): Assembly {
    return new Assembly(
      layout(design).map((p) => ({
        ...p,
        fuel: p.def.fuel,
        lit: p.def.kind === 'engine' && p.stage === 0,
        group: 0,
        charge: p.def.batteryEc,
        output: 0,
        chute: 0,
      })),
      design.paint ?? DEFAULT_PAINT,
    );
  }

  get height(): number {
    return this.top - this.bottom;
  }

  /** Radius of the widest stack part (m): the body, without fins and other side parts. */
  get stackRadius(): number {
    let r = 0;
    for (const p of this.parts) if (p.def.stack) r = Math.max(r, Math.abs(p.a) + (p.a1 - p.a0) / 2);
    return r;
  }

  /** Fuel in the whole vessel, and what it holds when full (kg). */
  get fuel(): number {
    let f = 0;
    for (const p of this.parts) f += p.fuel;
    return f;
  }

  get fuelCapacity(): number {
    let f = 0;
    for (const p of this.parts) f += p.def.fuel;
    return f;
  }

  /** Lit engines. */
  get engines(): LivePart[] {
    return this.parts.filter((p) => p.lit);
  }

  /** Fuel the lit engines can reach (kg). */
  get reachableFuel(): number {
    const groups = new Set(this.engines.map((e) => e.group));
    let f = 0;
    for (const p of this.parts) if (groups.has(p.group)) f += p.fuel;
    return f;
  }

  /**
   * Split the parts into fuel groups: parts joined without a decoupler between them. An engine
   * burns fuel only from tanks in its own group (a stage's tanks feed that stage's engines).
   */
  regroup(): void {
    const n = this.parts.length;
    const byIndex = new Map(this.parts.map((p, i) => [p.index, i]));
    const group = new Array<number>(n).fill(-1);
    const links: number[][] = this.parts.map(() => []);
    this.parts.forEach((p, i) => {
      const j = byIndex.get(p.parent);
      if (j === undefined) return;
      // A decoupler separates what is on its two sides: it belongs to its parent's group but passes nothing on.
      const parentIsDecoupler = this.parts[j].def.kind === 'decoupler' || this.parts[j].def.kind === 'sideDecoupler';
      if (p.def.kind === 'decoupler' || p.def.kind === 'sideDecoupler' || !parentIsDecoupler) {
        links[i].push(j);
        links[j].push(i);
      }
    });
    let next = 0;
    for (let i = 0; i < n; i++) {
      if (group[i] >= 0) continue;
      const todo = [i];
      group[i] = next;
      while (todo.length) {
        const k = todo.pop()!;
        for (const m of links[k]) {
          if (group[m] < 0) {
            group[m] = next;
            todo.push(m);
          }
        }
      }
      next++;
    }
    this.parts.forEach((p, i) => (p.group = group[i]));
  }

  /** Recompute mass, centre of mass, inertia, size, drag area and contact points from the parts. */
  refresh(): void {
    let m = 0;
    let ma = 0;
    let mb = 0;
    for (const p of this.parts) {
      const pm = tankMass(p);
      m += pm;
      ma += pm * (p.a0 + p.a1) * 0.5;
      mb += pm * (p.b0 + p.b1) * 0.5;
    }
    this.mass = Math.max(m, 1);
    this.comA = ma / this.mass;
    this.comB = mb / this.mass;
    let inertia = 0;
    for (const p of this.parts) {
      const pm = tankMass(p);
      const w = p.a1 - p.a0;
      const h = p.b1 - p.b0;
      const da = (p.a0 + p.a1) * 0.5 - this.comA;
      const db = (p.b0 + p.b1) * 0.5 - this.comB;
      inertia += pm * ((w * w + h * h) / 12 + da * da + db * db);
    }
    this.inertia = Math.max(inertia / this.mass, 0.5);
    this.top = Math.max(...this.parts.map((p) => p.b1));
    this.bottom = Math.min(...this.parts.map((p) => p.b0));
    this.left = Math.min(...this.parts.map((p) => p.a0));
    this.right = Math.max(...this.parts.map((p) => p.a1));
    this.dragArea = this.computeDragArea();
    this.contacts = this.computeContacts();
  }

  /**
   * The area the air pushes on, nose first: the widest stack section, less if the part on top
   * is pointed (a nose cone or capsule), plus a little for each side part.
   */
  private computeDragArea(): number {
    let r = 0;
    let topPart: LivePart | null = null;
    for (const p of this.parts) {
      if (p.def.stack) {
        r = Math.max(r, p.a1 - p.a);
        if (!topPart || p.b1 > topPart.b1) topPart = p;
      }
    }
    let area = Math.PI * r * r;
    if (topPart?.def.lowDrag) area *= DRAG_NOSE_FACTOR;
    for (const p of this.parts) if (!p.def.stack) area += 0.15 * p.def.reach * (p.b1 - p.b0);
    return Math.max(area, 0.5);
  }

  private computeContacts(): Contact[] {
    const out: Contact[] = [];
    this.parts.forEach((p, i) => {
      const def: PartDef = p.def;
      const add = (a: number, b: number): void => {
        out.push({ a, b, part: i });
      };
      if (def.stack) {
        const rb = def.diameterBottom / 2;
        const rt = def.diameterTop / 2;
        if (def.kind === 'engine') {
          // The bell is a little narrower than the mount above it.
          add(p.a - rb * 0.85, p.b0);
          add(p.a + rb * 0.85, p.b0);
        } else {
          add(p.a - rb, p.b0);
          add(p.a + rb, p.b0);
        }
        if (rt > 0) {
          add(p.a - rt, p.b1);
          add(p.a + rt, p.b1);
        } else add(p.a, p.b1); // a pointed nose
        // Long parts also touch along their sides (lying on the ground).
        if (p.b1 - p.b0 > 2.5) {
          const rm = (rb + rt) / 2;
          add(p.a - rm, (p.b0 + p.b1) / 2);
          add(p.a + rm, (p.b0 + p.b1) / 2);
        }
      } else {
        const tip = p.side < 0 ? p.a0 : p.a1;
        add(tip, p.b0);
        add(tip, p.b1);
      }
    });
    return out;
  }

  /**
   * Run the lit engines for dt seconds at `throttle` (0..1) in air of relative density `air`
   * (1 at sea level, 0 in vacuum). Fuel used per second = thrust ÷ exhaust speed, and the
   * exhaust speed falls from its vacuum value to its sea-level one in thick air. Engines with no
   * fuel left in their group give no thrust. `infinite` (creative mode): no fuel is used.
   */
  burn(throttle: number, air: number, dt: number, infinite: boolean): BurnResult {
    let thrust = 0;
    let used = 0;
    for (const e of this.parts) e.output = 0;
    if (throttle <= 0) return { thrust, used };
    const need = new Map<number, number>();
    for (const e of this.parts) {
      if (!e.lit) continue;
      const f = throttle * e.def.thrust;
      const ve = exhaustSpeed(e.def, air);
      need.set(e.group, (need.get(e.group) ?? 0) + (f / ve) * dt);
    }
    for (const [group, kg] of need) {
      const tanks = this.parts.filter((p) => p.group === group && p.fuel > 0);
      const have = tanks.reduce((s, p) => s + p.fuel, 0);
      // Burn only what is there: the last step of fuel gives part of a step's thrust.
      const share = infinite ? 1 : have <= 0 ? 0 : Math.min(1, have / kg);
      for (const e of this.parts) {
        if (!e.lit || e.group !== group) continue;
        e.output = throttle * e.def.thrust * share;
        thrust += e.output;
      }
      if (infinite || share <= 0) continue;
      const take = kg * share;
      // Drain every tank of the group in proportion, so the centre of mass moves smoothly.
      for (const t of tanks) t.fuel = Math.max(0, t.fuel - (take * t.fuel) / have);
      used += take;
    }
    return { thrust, used };
  }

  /** True when no lit engine has fuel to burn. */
  get outOfFuel(): boolean {
    return this.reachableFuel <= 1e-6;
  }

  /**
   * Δv left for the lit engines (m/s), by the rocket equation, at air density `air`: the
   * thrust-weighted exhaust speed × ln(mass now ÷ mass with their fuel gone).
   */
  deltaV(air: number): number {
    const lit = this.engines;
    if (!lit.length) return 0;
    let thrust = 0;
    let flow = 0;
    for (const e of lit) {
      thrust += e.def.thrust;
      flow += e.def.thrust / exhaustSpeed(e.def, air);
    }
    const ve = thrust / flow;
    const dry = this.mass - this.reachableFuel;
    return ve * Math.log(this.mass / Math.max(dry, 1));
  }

  /**
   * Δv of every stage still to come (m/s), the current one first: see `stagePlan`.
   */
  stageDeltaV(air: number, next: number): number[] {
    return this.stagePlan(air, next).map((s) => s.deltaV);
  }

  /**
   * Every stage still to come, the current one first: as if each stage burns all the fuel its
   * engines can reach, then the next stage fires (its engines light, its decouplers drop what
   * hangs below them). `next` is the next stage number to fire. The current stage is rated at air
   * density `air` (where the vessel is now); later stages in vacuum, as they fire high up. For
   * each: its Δv (m/s), the thrust of its lit engines (N), the mass when it starts (kg) and how
   * long its engines burn at full throttle (s). The editor's staging panel shows these.
   */
  stagePlan(air: number, next: number): StagePlan[] {
    const copy = new Assembly(this.parts.map((p) => ({ ...p })), this.paint);
    const out: StagePlan[] = [];
    for (let n = next; ; n++) {
      const rho = n === next ? air : 0;
      let flow = 0;
      for (const e of copy.engines) flow += e.def.thrust / exhaustSpeed(e.def, rho);
      const fuel = copy.reachableFuel;
      out.push({ deltaV: copy.deltaV(rho), thrust: copy.maxThrust, mass: copy.mass, burnTime: flow > 0 ? fuel / flow : 0 });
      if (n > copy.lastStage) break;
      // Burn this stage dry, then fire the next.
      const lit = new Set(copy.engines.map((e) => e.group));
      for (const p of copy.parts) if (lit.has(p.group)) p.fuel = 0;
      for (const p of copy.parts) if (p.stage === n && p.def.kind === 'engine') p.lit = true;
      for (;;) {
        const k = copy.parts.findIndex((p) => p.stage === n && (p.def.kind === 'decoupler' || p.def.kind === 'sideDecoupler'));
        if (k < 0) break;
        const take = copy.hanging(k);
        if (take.length === copy.parts.length) {
          copy.parts[k].stage = -1;
          continue;
        }
        copy.split(take);
      }
      copy.refresh();
    }
    return out;
  }

  /** Thrust of the lit engines at full throttle (N). */
  get maxThrust(): number {
    let f = 0;
    for (const e of this.parts) if (e.lit) f += e.def.thrust;
    return f;
  }

  // ---- Electricity (EC) ----

  /** Electricity stored, and the most the vessel can store (EC). */
  get charge(): number {
    let c = 0;
    for (const p of this.parts) c += p.charge;
    return c;
  }

  get chargeCapacity(): number {
    let c = 0;
    for (const p of this.parts) c += p.def.batteryEc;
    return c;
  }

  /**
   * Take up to `ec` of electricity, from every store in proportion (like fuel), and return how much
   * there was: less than asked when the batteries run flat.
   */
  useCharge(ec: number): number {
    if (ec <= 0) return 0;
    const have = this.charge;
    const take = Math.min(ec, have);
    if (take <= 0) return 0;
    for (const p of this.parts) if (p.charge > 0) p.charge = Math.max(0, p.charge - (take * p.charge) / have);
    return take;
  }

  /** Store `ec` of electricity, filling every store in proportion to its room, up to full. */
  addCharge(ec: number): void {
    if (ec <= 0) return;
    const room = this.chargeCapacity - this.charge;
    if (room <= 0) return;
    const k = Math.min(1, ec / room);
    for (const p of this.parts) p.charge += (p.def.batteryEc - p.charge) * k;
  }

  /** Fill every battery (a fresh vessel, or creative mode's infinite power). */
  fillCharge(): void {
    for (const p of this.parts) p.charge = p.def.batteryEc;
  }

  /** Electricity the engines' alternators make at the thrust of the last burn step (EC/s). */
  get alternatorRate(): number {
    let r = 0;
    for (const e of this.parts) if (e.lit && e.def.thrust > 0) r += (e.def.alternatorEc * e.output) / e.def.thrust;
    return r;
  }

  /** Probe cores' electricity just to stay in control (EC/s). */
  get controlRate(): number {
    let r = 0;
    for (const p of this.parts) r += p.def.controlEc;
    return r;
  }

  /** Solar panels: each one's full-sunlight output (EC/s) and which way it faces (−1 left, +1 right, in vessel coordinates). */
  get panels(): { rate: number; side: number }[] {
    return this.parts.filter((p) => p.def.solarEc > 0).map((p) => ({ rate: p.def.solarEc, side: p.side === 0 ? 1 : p.side }));
  }

  // ---- Parachutes ----

  /** Parachutes still packed. */
  get packedChutes(): LivePart[] {
    return this.parts.filter((p) => p.def.kind === 'parachute' && p.chute === 0);
  }

  /** Parachutes open or opening. */
  get openChutes(): LivePart[] {
    return this.parts.filter((p) => p.def.kind === 'parachute' && p.chute > 0);
  }

  /** Area of the open canopies (m²), counting each one by how far it has opened. */
  get chuteArea(): number {
    let a = 0;
    for (const p of this.parts) if (p.chute > 0) a += p.def.chuteArea * p.chute;
    return a;
  }

  /**
   * The parts still joined together, as groups of positions in `parts`: parts hang off each
   * other through their parents, so losing one in the middle leaves two groups.
   */
  pieces(): number[][] {
    const byIndex = new Map(this.parts.map((p, i) => [p.index, i]));
    const links: number[][] = this.parts.map(() => []);
    this.parts.forEach((p, i) => {
      const j = byIndex.get(p.parent);
      if (j === undefined) return;
      links[i].push(j);
      links[j].push(i);
    });
    const seen = new Array<boolean>(this.parts.length).fill(false);
    const out: number[][] = [];
    for (let i = 0; i < this.parts.length; i++) {
      if (seen[i]) continue;
      const group = [i];
      seen[i] = true;
      for (let n = 0; n < group.length; n++) {
        for (const m of links[group[n]]) {
          if (!seen[m]) {
            seen[m] = true;
            group.push(m);
          }
        }
      }
      out.push(group);
    }
    return out;
  }

  // ---- Turning (all torques in N·m, anticlockwise positive) ----

  /** Reaction wheels (built into capsules and probe cores, and the part): the most torque, and the electricity it uses (EC/s). */
  get wheelTorque(): number {
    let t = 0;
    for (const p of this.parts) t += p.def.wheelTorque;
    return t;
  }

  get wheelRate(): number {
    let r = 0;
    for (const p of this.parts) r += p.def.wheelEc;
    return r;
  }

  /**
   * Fins: the most torque they can give at dynamic pressure `q` (Pa, ½ × air density × speed²):
   * q × fin area × how far the fin is from the centre of mass along the vessel.
   */
  finTorque(q: number): number {
    if (q <= 0) return 0;
    let t = 0;
    for (const p of this.parts) if (p.def.finArea > 0) t += q * p.def.finArea * Math.abs((p.b0 + p.b1) / 2 - this.comB);
    return t;
  }

  /** Gimbaled engines: the most torque from swivelling the firing bells (thrust × sin(gimbal) × distance from the centre of mass). */
  get gimbalTorque(): number {
    let t = 0;
    for (const e of this.parts) if (e.output > 0) t += e.output * Math.sin(e.def.gimbal) * Math.abs(e.b0 - this.comB);
    return t;
  }

  /**
   * Torque from thrust that doesn't pass through the centre of mass: each engine pushes along the
   * vessel's axis from where it sits, so one off to the right turns the nose left (anticlockwise).
   */
  get thrustTorque(): number {
    let t = 0;
    for (const e of this.parts) if (e.output > 0) t += e.output * (e.a - this.comA);
    return t;
  }

  /** True if a part can hold the vessel's direction by itself (SAS), given power. */
  get hasSas(): boolean {
    return this.parts.some((p) => p.def.sas);
  }

  /** True if a crew capsule is aboard: the astronaut can throttle and stage even without power. */
  get crewed(): boolean {
    return this.parts.some((p) => p.def.kind === 'capsule');
  }

  /** True if the parts include a crew capsule or a probe core: something that can fly the vessel. */
  get controllable(): boolean {
    return this.parts.some((p) => p.def.kind === 'capsule' || p.def.kind === 'probe');
  }

  /** The highest stage number any part acts in. */
  get lastStage(): number {
    let n = 0;
    for (const p of this.parts) n = Math.max(n, p.stage);
    return n;
  }

  /**
   * Every part attached (directly or through others) below or beside the part at `i` in
   * `parts`, including that part: what drops away when a decoupler fires.
   */
  hanging(i: number): number[] {
    const children = new Map<number, number[]>();
    this.parts.forEach((p, k) => {
      const list = children.get(p.parent) ?? [];
      list.push(k);
      children.set(p.parent, list);
    });
    const out = [i];
    for (let n = 0; n < out.length; n++) {
      for (const k of children.get(this.parts[out[n]].index) ?? []) out.push(k);
    }
    return out;
  }

  /**
   * Take the parts at these positions out of this vessel and return them as a new one. Both keep
   * the same coordinates, so the pieces stay exactly where they were.
   */
  split(take: readonly number[]): Assembly {
    const set = new Set(take);
    const gone = this.parts.filter((_, k) => set.has(k));
    const kept = this.parts.filter((_, k) => !set.has(k));
    this.parts.length = 0;
    this.parts.push(...kept);
    this.regroup();
    this.refresh();
    return new Assembly(gone, this.paint);
  }

  /** Fill every tank (a fresh vessel, or the creative-mode refuel). */
  refuel(): void {
    for (const p of this.parts) p.fuel = p.def.fuel;
    this.refresh();
  }
}

/** An engine's exhaust speed in air of relative density `air` (1 at sea level, 0 in vacuum). */
export function exhaustSpeed(def: PartDef, air: number): number {
  const k = Math.min(1, Math.max(0, air));
  return def.veVacuum + (def.veSeaLevel - def.veVacuum) * k;
}
