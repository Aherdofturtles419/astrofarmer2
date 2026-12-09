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
import { EventQueue } from './events';

/** Something that happened to a vessel the player isn't flying. */
export type FleetEvent =
  | { type: 'destroyed'; vessel: Rocket; speed: number }
  | { type: 'separated'; vessel: Rocket; from: Rocket };

/**
 * A scheduled event (time-and-simulation.md, "The catch-up step"). In milestone 1 the only kind is
 * a background flight's result: at `time` the vessel's flight has ended (on rails, landed or
 * destroyed) and it becomes real again.
 */
export interface ScheduledEvent {
  time: number;
  type: 'flightEnds';
  vessel: Rocket;
}

/** What catch-up did, for the "welcome back" message. */
export interface CatchUpSummary {
  /** Universe seconds caught up. */
  seconds: number;
  /** Scheduled events applied on the way. */
  events: number;
  /** Vessels destroyed on the way (not counting the active one). */
  destroyed: Rocket[];
  /** Real seconds the catch-up took. */
  took: number;
}

/** What a vessel is doing right now (foundations/time-and-simulation.md, vessel states). */
export type VesselState = 'landed' | 'rails' | 'flying' | 'pending' | 'destroyed';

export class Fleet {
  readonly vessels: Rocket[] = [];
  active: Rocket;
  /** Things that happened to vessels other than the active one since the game last read them. */
  readonly events: FleetEvent[] = [];
  /** Future moments: when each pending vessel's flight ends (saved with the game). */
  readonly queue = new EventQueue<ScheduledEvent>();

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
    this.unschedule(v);
  }

  /** Every vessel but the active one goes. */
  clear(): void {
    this.vessels.length = 0;
    this.vessels.push(this.active);
    this.queue.clear();
  }

  /** True while a vessel is finishing its flight: its state belongs to a moment still to come. */
  isPending(v: Rocket): boolean {
    return this.queue.some((e) => e.vessel === v);
  }

  /** `v`'s state is at a moment still to come (`v.time`): it is pending until then. */
  schedule(v: Rocket): void {
    this.unschedule(v);
    this.queue.push({ time: v.time, type: 'flightEnds', vessel: v });
  }

  private unschedule(v: Rocket): void {
    this.queue.removeWhere((e) => e.vessel === v);
  }

  stateOf(v: Rocket): VesselState {
    if (this.isPending(v)) return 'pending';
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
    if (v.body !== a.body || this.isPending(v)) return false;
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
    if (v === this.active || !this.vessels.includes(v) || this.isPending(v) || v.crashed) return false;
    this.bringTo(v, time);
    this.active = v;
    return true;
  }

  /** Make `v` the active vessel, adding it if needed (a new rollout). The old one stays in the world. */
  setActive(v: Rocket): void {
    this.add(v);
    this.unschedule(v);
    this.active = v;
  }

  /**
   * After the physics has reached universe time `time`: scheduled flight results whose time has
   * come become real (in time order), wrecks other than the active vessel are removed, flying
   * vessels that have left the bubble finish their flight at once, and landed and on-rails
   * vessels are brought up to `time`. Returns how many scheduled events were applied.
   */
  update(time: number): number {
    let applied = 0;
    // The event queue first, soonest first. (Vessels don't touch each other outside the bubble,
    // so the order only matters for the order things are announced in.)
    for (let e = this.queue.popDue(time); e; e = this.queue.popDue(time)) {
      applied++;
      this.settle(e.vessel, time);
    }
    // Then everything else; pieces that broke off on the way are added to the list, so go round
    // until every vessel has got there (or is pending).
    const behind = (v: Rocket): boolean => v !== this.active && !this.isPending(v) && (v.crashed || v.time < time);
    for (let pass = 0; pass < 8 && this.vessels.some(behind); pass++) {
      for (const v of [...this.vessels]) this.settle(v, time);
    }
    return applied;
  }

  /**
   * Bring one vessel other than the active one up to universe time `time`: removed if it is a
   * wreck, jumped if landed or on rails, its flight finished if flying (which may leave it pending,
   * with its result scheduled). A jump that stops at the edge of the air turns into a flight, and
   * a flight that ends before `time` turns into a jump, so it goes round until it gets there.
   */
  private settle(v: Rocket, time: number): void {
    if (v === this.active || !this.vessels.includes(v)) return;
    for (let k = 0; k < 16; k++) {
      if (this.isPending(v)) return;
      if (v.crashed) {
        this.remove(v);
        this.events.push({ type: 'destroyed', vessel: v, speed: v.crashSpeed });
        return;
      }
      // Stepped with the active vessel this frame, or already there.
      if (v.time >= time) return;
      this.bringTo(v, time);
      if (v.time >= time || v.crashed) continue;
      this.finishFlight(v, time);
    }
  }

  /**
   * Catch-up (time-and-simulation.md, "The catch-up step"): run the whole fleet from where it is
   * to universe time `to` in one go, for time away and for time skip. The active vessel is
   * treated like any vessel nobody is watching (it carries on with its controls as they were),
   * except that its flight is followed only up to `to`, where the player takes over again.
   * Every other vessel jumps, or finishes its flight with the result scheduled, and the event
   * queue is applied in time order. Returns what happened, for the message.
   */
  catchUp(to: number): CatchUpSummary {
    const started = Date.now();
    const a = this.active;
    const from = a.time;
    const destroyed: Rocket[] = [];
    let events = 0;
    // The active vessel: jumps while it can; flies (step by step) where it can't.
    const flightStart = a.time;
    for (let k = 0; k < 64 && a.time < to - 1e-9 && !a.crashed; k++) {
      if (a.canJump) {
        const got = a.jump(to - a.time, a.time);
        a.time += got;
        if (got > 0) continue;
      }
      if (!this.finishFlight(a, to, { stopAt: to, since: flightStart, keepEvents: true })) break;
    }
    // Everything else.
    events += this.update(to);
    for (const e of this.events) if (e.type === 'destroyed') destroyed.push(e.vessel);
    return { seconds: to - from, events, destroyed, took: (Date.now() - started) / 1000 };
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
   * it is pending, with that moment on the event queue.
   *
   * Options, for the active vessel during catch-up: `stopAt` ends the flight there instead (the
   * player takes over), `since` is when nobody started watching (for the engine limit), and
   * `keepEvents` keeps its events for the game to announce. Returns false if it could not move.
   */
  finishFlight(v: Rocket, time: number, opts: { stopAt?: number; since?: number; keepEvents?: boolean } = {}): boolean {
    let t = v.time;
    const start = t;
    const since = opts.since ?? start;
    const limit = since + BACKGROUND_FLIGHT_LIMIT;
    const end = Math.min(start + BACKGROUND_FLIGHT_MAX, opts.stopAt ?? Infinity);
    // The flight's events (touchdown, liftoff) are of no interest to anyone watching.
    const pieces: Rocket[] = [];
    while (t + PHYSICS_DT <= end + 1e-9) {
      if (t >= limit) v.throttle = 0;
      t += PHYSICS_DT;
      v.step(PHYSICS_DT, t);
      if (v.spawned.length) {
        v.time = t;
        pieces.push(...this.adopt(v));
      }
      if (v.crashed || v.onRails || (v.landed && !v.thrusting)) break;
    }
    if (!opts.keepEvents) v.events.length = 0;
    const moved = t > start;
    v.time = t;
    if (t > time && v !== this.active) this.schedule(v);
    // Pieces that broke off on the way finish their own flights (from the moment they broke off).
    for (const piece of pieces) if (!piece.crashed) this.finishFlight(piece, time);
    return moved;
  }

  /** The vessels a body's ground or sky could show: everything on that body that isn't pending. */
  visibleOn(body: Body): Rocket[] {
    return this.vessels.filter((v) => v.body === body && !this.isPending(v));
  }
}
