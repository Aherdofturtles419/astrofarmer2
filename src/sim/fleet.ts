// Every vessel in the world, and how each one moves (foundations/time-and-simulation.md, "Vessel
// states"). Browser-free (decision 0007).
//
// - The active vessel, and every vessel within the physics bubble of it, is stepped by the
//   physics like the active one.
// - Landed and on-rails vessels outside the bubble are worked out from universe time when needed
//   (they cost nothing in between).
// - A flying vessel outside the bubble finishes its flight at once, step by step, with its controls
//   as they were, until it is on rails, landed or destroyed. Its state then belongs to a moment in
//   the future: it is *pending* (not drawn, can't be switched to) until universe time gets there.
//   Step 14 turns these results into events on the event queue.

import { BACKGROUND_FLIGHT_LIMIT, BACKGROUND_FLIGHT_MAX, PHYSICS_BUBBLE, PHYSICS_DT } from '../config';
import { Rocket } from '../physics/rocket';
import type { Body } from '../world/system';

/** Something that happened to a vessel the player isn't flying. */
export type FleetEvent =
  | { type: 'destroyed'; vessel: Rocket; speed: number }
  | { type: 'separated'; vessel: Rocket; from: Rocket };

/** What a vessel is doing right now (foundations/time-and-simulation.md, vessel states). */
export type VesselState = 'landed' | 'rails' | 'flying' | 'pending' | 'destroyed';

export class Fleet {
  readonly vessels: Rocket[] = [];
  active: Rocket;
  /** Things that happened to vessels other than the active one since the game last read them. */
  readonly events: FleetEvent[] = [];
  private readonly pending = new Set<Rocket>();

  constructor(first: Rocket) {
    this.active = first;
    this.vessels.push(first);
  }

  add(v: Rocket): void {
    if (!this.vessels.includes(v)) this.vessels.push(v);
  }

  /** Remove a vessel from the game (recovered, deleted or destroyed). The active vessel can't be removed. */
  remove(v: Rocket): void {
    if (v === this.active) return;
    const i = this.vessels.indexOf(v);
    if (i >= 0) this.vessels.splice(i, 1);
    this.pending.delete(v);
  }

  /** Every vessel but the active one goes. */
  clear(): void {
    this.vessels.length = 0;
    this.vessels.push(this.active);
    this.pending.clear();
  }

  isPending(v: Rocket): boolean {
    return this.pending.has(v);
  }

  stateOf(v: Rocket): VesselState {
    if (this.pending.has(v)) return 'pending';
    if (v.crashed) return 'destroyed';
    if (v.landed) return 'landed';
    if (v.onRails) return 'rails';
    return 'flying';
  }

  /** Debris: a vessel nobody can fly (no crew capsule, no probe core). */
  isDebris(v: Rocket): boolean {
    return !v.controllable;
  }

  /** True when `v` is close enough to the active vessel to get step-by-step physics. */
  inBubble(v: Rocket): boolean {
    const a = this.active;
    if (v === a) return true;
    if (v.body !== a.body || this.pending.has(v)) return false;
    return Math.hypot(v.x - a.x, v.y - a.y) <= PHYSICS_BUBBLE;
  }

  /** Vessels the physics steps this frame: the active one and those in its bubble. */
  private stepped(): Rocket[] {
    return this.vessels.filter((v) => this.inBubble(v));
  }

  /** One physics step for the active vessel and every vessel in its bubble, ending at universe time `time`. */
  step(dt: number, time: number): void {
    for (const v of this.stepped()) {
      v.step(dt, time);
      v.time = time;
      this.adopt(v);
    }
  }

  /**
   * Add the pieces that broke off a vessel (parts snapped, leaving parts no longer joined to it)
   * as vessels of their own, at the vessel's time. Returns them.
   */
  private adopt(v: Rocket): Rocket[] {
    const out = v.spawned.splice(0);
    for (const piece of out) {
      piece.time = v.time;
      this.add(piece);
      this.events.push({ type: 'separated', vessel: piece, from: v });
    }
    return out;
  }

  /**
   * Fire the active vessel's next stage. The pieces that drop away become vessels of their own.
   * Returns false if there was no stage left (or the vessel can't be flown right now).
   */
  stage(): boolean {
    const a = this.active;
    if (!a.commandable || a.crashed || a.stagesLeft <= 0) return false;
    for (const piece of a.fireStage()) {
      this.add(piece);
      this.events.push({ type: 'separated', vessel: piece, from: a });
    }
    return true;
  }

  /** Make another vessel the active one. Pending (still finishing a flight) and destroyed vessels can't be. */
  switchTo(v: Rocket, time: number): boolean {
    if (v === this.active || !this.vessels.includes(v) || this.pending.has(v) || v.crashed) return false;
    this.bringTo(v, time);
    this.active = v;
    return true;
  }

  /** Make `v` the active vessel, adding it if needed (a new rollout). The old one stays in the world. */
  setActive(v: Rocket): void {
    this.add(v);
    this.pending.delete(v);
    this.active = v;
  }

  /**
   * After the physics has reached universe time `time`: wrecks other than the active vessel are
   * removed, flying vessels that have left the bubble finish their flight at once, pending results
   * whose time has come become real, and landed and on-rails vessels are brought up to `time`.
   */
  update(time: number): void {
    for (const v of [...this.vessels]) {
      if (v === this.active) continue;
      if (this.pending.has(v)) {
        if (time < v.time) continue;
        this.pending.delete(v);
      }
      if (v.crashed) {
        this.remove(v);
        this.events.push({ type: 'destroyed', vessel: v, speed: v.crashSpeed });
        continue;
      }
      // Stepped with the active vessel this frame: already there.
      if (v.time >= time) continue;
      this.bringTo(v, time);
      if (v.time < time && !v.crashed) this.finishFlight(v, time);
    }
  }

  /**
   * Bring a landed or on-rails vessel's state up to universe time `time`, worked out without
   * stepping (exact for any gap). If a coasting path dips into the air on the way, it stops
   * there, flying.
   */
  bringTo(v: Rocket, time: number): void {
    const gap = time - v.time;
    if (gap <= 0 || v.crashed || !v.canJump) return;
    v.time += v.jump(gap, v.time);
  }

  /**
   * Run a flying vessel's flight step by step, with its controls as they are, until it is on
   * rails, landed or destroyed (foundations/time-and-simulation.md, "Flying vessels nobody is
   * watching"). After BACKGROUND_FLIGHT_LIMIT seconds its engines shut down, as if out of fuel.
   * The vessel's state then belongs to the moment the flight ended; until universe time gets there
   * it is pending.
   */
  finishFlight(v: Rocket, time: number): void {
    let t = v.time;
    const start = t;
    const limit = start + BACKGROUND_FLIGHT_LIMIT;
    const end = start + BACKGROUND_FLIGHT_MAX;
    // The flight's events (touchdown, liftoff) are of no interest to anyone watching.
    const pieces: Rocket[] = [];
    while (t < end) {
      if (t >= limit) v.throttle = 0;
      t += PHYSICS_DT;
      v.step(PHYSICS_DT, t);
      if (v.spawned.length) {
        v.time = t;
        pieces.push(...this.adopt(v));
      }
      if (v.crashed || v.onRails || (v.landed && !v.thrusting)) break;
    }
    v.events.length = 0;
    v.time = t;
    if (t > time) this.pending.add(v);
    // Pieces that broke off on the way finish their own flights (from the moment they broke off).
    for (const piece of pieces) if (!piece.crashed) this.finishFlight(piece, time);
  }

  /** The vessels a body's ground or sky could show: everything on that body that isn't pending. */
  visibleOn(body: Body): Rocket[] {
    return this.vessels.filter((v) => v.body === body && !this.pending.has(v));
  }
}
