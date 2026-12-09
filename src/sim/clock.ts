// The universe clock and the creative-mode time tools (design/foundations/time-and-simulation.md).
//
// Universe time is one number of seconds since the save began (the epoch, time 0). Everything
// on rails (orbits, the turning ground, landed vessels) is worked out from it. It is real time
// plus an offset: warp, skip and pause only ever change the offset.
//
// Browser-free on purpose: no DOM, canvas or window, so it runs in Node for tests (decision 0007).

import { PHYSICS_WARP_LEVELS, RAILS_WARP_LEVELS } from '../config';

/**
 * Real time in seconds. Simulation code never reads the device clock itself; it asks this one
 * function, so when the server's trusted clock arrives only this changes.
 * (Date.now() exists in Node too, so this stays browser-free.)
 */
export function now(): number {
  return Date.now() / 1000;
}

/** Which ladder of speeds the warp is on: on rails (up to 1,000×) or with full physics (up to 4×). */
export type WarpKind = 'rails' | 'physics';

/**
 * Universe time, and how fast it runs.
 *
 * While the game is open, universe time moves forward with each frame: `tick(realSeconds)`
 * adds realSeconds × the warp speed (nothing while paused). So the offset from real time
 * (`offsetFrom(now())`) stays the same at 1×, and only warp, skip and pause change it.
 *
 * Until catch-up exists (milestone 1 step 14), time the game could not simulate (a hidden
 * browser tab, a phone too slow for the physics) is handed back with `giveBack()`: the
 * world simply runs a little behind instead of jumping.
 *
 * In Python terms this is a small class with a few float attributes; nothing clever.
 */
export class UniverseClock {
  /** Universe time in seconds since the save began. */
  time: number;
  paused = false;
  warpKind: WarpKind = 'rails';
  /** Index into the current warp ladder; 0 means normal speed. */
  warpLevel = 0;

  constructor(startTime = 0) {
    this.time = startTime;
  }

  /** How many times faster than real time the universe is running now (0 while paused). */
  get rate(): number {
    if (this.paused) return 0;
    return this.ladder()[this.warpLevel];
  }

  get warping(): boolean {
    return this.warpLevel > 0;
  }

  private ladder(): readonly number[] {
    return this.warpKind === 'rails' ? RAILS_WARP_LEVELS : PHYSICS_WARP_LEVELS;
  }

  /** Real seconds have passed: move universe time on. Returns the universe seconds that passed. */
  tick(realSeconds: number): number {
    const dt = realSeconds * this.rate;
    this.time += dt;
    return dt;
  }

  /** Jump ahead (creative-mode time skip). Works while paused too. */
  skip(seconds: number): void {
    this.time += Math.max(0, seconds);
  }

  /** Take back universe time that the simulation did not get to (see the class comment). */
  giveBack(seconds: number): void {
    this.time -= Math.max(0, seconds);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  /**
   * One step faster. On rails the rails ladder is used, otherwise the physics ladder, as in KSP.
   * Returns true if the speed changed.
   */
  warpUp(railsAllowed: boolean): boolean {
    const kind: WarpKind = railsAllowed ? 'rails' : 'physics';
    if (this.warpLevel === 0) this.warpKind = kind;
    // Already on the physics ladder and now allowed rails: stay where we are until back at 1×.
    const ladder = this.ladder();
    if (this.warpLevel >= ladder.length - 1) return false;
    this.warpLevel++;
    return true;
  }

  /** One step slower. Returns true if the speed changed. */
  warpDown(): boolean {
    if (this.warpLevel === 0) return false;
    this.warpLevel--;
    return true;
  }

  /** Back to normal speed. */
  stopWarp(): void {
    this.warpLevel = 0;
  }

  /**
   * Drop out of rails warp when it is no longer allowed (engine on, in the air, crashed).
   * Returns true if the warp was stopped.
   */
  enforce(railsAllowed: boolean): boolean {
    if (this.warpKind === 'rails' && this.warpLevel > 0 && !railsAllowed) {
      this.warpLevel = 0;
      return true;
    }
    return false;
  }

  /** The offset between universe time and real time: universe time = real time + offset. Saved in step 13. */
  offsetFrom(realTime: number): number {
    return this.time - realTime;
  }
}

/** "2 h 05 m", "3 d 4 h", for skip buttons and messages. */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m ? `${h} h ${String(m).padStart(2, '0')} m` : `${h} h`;
  }
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return h ? `${d} d ${h} h` : `${d} d`;
}

/** Universe time as a clock reading: "T+ 1:02:03", or "T+ 2 d 01:02:03" after a day. */
export function formatUniverseTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const hms = `${d ? String(h).padStart(2, '0') : h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return d ? `T+ ${d} d ${hms}` : `T+ ${hms}`;
}
