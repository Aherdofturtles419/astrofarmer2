// The event queue (foundations/time-and-simulation.md, "The catch-up step"): future moments
// sorted by universe time. Systems schedule events in it; catch-up takes them in time order.
// Browser-free (decision 0007).
//
// In Python this would be a `heapq` of (time, event). The queue stays short (one entry per vessel
// finishing its flight), so a sorted list with binary-search insertion is simpler and just as
// fast, and it keeps events at the same time in the order they were added (deterministic).

/** Anything with a universe time can go in the queue. */
export interface Timed {
  time: number;
}

export class EventQueue<E extends Timed> {
  private readonly list: E[] = [];

  get length(): number {
    return this.list.length;
  }

  /** Every event, soonest first (read-only: for saving and for looking). */
  get items(): readonly E[] {
    return this.list;
  }

  /** Add an event. Events at the same time keep the order they were added in. */
  push(e: E): void {
    let lo = 0;
    let hi = this.list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.list[mid].time <= e.time) lo = mid + 1;
      else hi = mid;
    }
    this.list.splice(lo, 0, e);
  }

  /** The soonest event, without taking it. */
  peek(): E | undefined {
    return this.list[0];
  }

  /** Take the soonest event if it is due at universe time `time` (its time ≤ `time`). */
  popDue(time: number): E | undefined {
    const e = this.list[0];
    if (!e || e.time > time) return undefined;
    this.list.shift();
    return e;
  }

  /** True if some event matches. */
  some(match: (e: E) => boolean): boolean {
    return this.list.some(match);
  }

  /** Drop every event that matches. */
  removeWhere(match: (e: E) => boolean): void {
    for (let i = this.list.length - 1; i >= 0; i--) if (match(this.list[i])) this.list.splice(i, 1);
  }

  clear(): void {
    this.list.length = 0;
  }
}
