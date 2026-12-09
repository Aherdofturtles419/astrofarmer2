// The astronaut on foot (design/systems/astronaut.md): walking, running and jumping on the
// round surface of any body. Browser-free (decision 0007).
//
// The astronaut lives in the body's surface frame, the frame that turns with the ground (see
// world/arc.ts): an arc position s (metres along the surface at the base radius, clockwise from
// the top) and a height h above the base radius, at the feet. Standing still on the ground, the
// astronaut therefore turns with the body for free, like a landed vessel: that is how the game
// works out where they are after time away (they stand still while the game is closed).
//
// In Python terms this is a small dataclass with a step(dt, inputs) method; nothing here draws.

import { ASTRONAUT } from '../config';
import type { Rocket } from '../physics/rocket';
import type { Body } from '../world/system';

/** What the player is asking the astronaut to do this step. */
export interface WalkInput {
  /** −1 walk left (towards smaller s), +1 walk right, 0 stand. */
  dir: number;
  /** Run instead of walk. */
  run: boolean;
  /** Jump now (only does anything while standing on the ground). */
  jump: boolean;
}

export const STAND: WalkInput = { dir: 0, run: false, jump: false };

/** Most physics slices per step: long steps (warp) are cut into pieces no longer than this (s). */
const MAX_SLICE = 1 / 60;
/** The ground can drop this far below the feet in one slice before the astronaut leaves it (m). */
const STICK = 0.25;

export class Astronaut {
  /** Their name: each astronaut is a person (several astronauts come later; one at a time now). */
  name: string;
  /** Which astronaut this is (1 for the first of a save, 2 after the first dies, ...): picks the next name. */
  serial: number;
  body: Body;
  /** Arc position along the surface (m, surface frame) and height of the feet above the base radius (m). */
  s = 0;
  h = 0;
  /** Speed along the ground (m/s, + towards larger s) and upward (m/s), relative to the ground. */
  vs = 0;
  vh = 0;
  /** True while the feet are on the ground. */
  grounded = true;
  /** +1 facing right, −1 facing left (for drawing). */
  facing = 1;
  /** How far the legs have swung so far (m walked), for the walk cycle. */
  stride = 0;
  /** True while sliding down ground too steep to stand on. */
  sliding = false;

  constructor(name: string, serial: number, body: Body) {
    this.name = name;
    this.serial = serial;
    this.body = body;
  }

  /** Gravity where the astronaut is (m/s²). */
  get gravity(): number {
    const r = this.body.radius + this.h;
    return this.body.mu / (r * r);
  }

  /**
   * Height of what the feet stand on at s: the natural ground, or a floor on it (the launch pad's
   * slab, stepped up onto like a stair). Buildings and the pad's mount don't block the astronaut.
   */
  groundAt(s: number): number {
    const t = this.body.terrain;
    return t.floorHeight ? t.floorHeight(s) : t.height(s);
  }

  /** True if water at s is deep enough to stop the astronaut (lakes on Earth). */
  deepWaterAt(s: number): boolean {
    const t = this.body.terrain;
    const level = t.waterLevel?.(s) ?? null;
    return level !== null && level - t.height(s) > ASTRONAUT.deepWater;
  }

  /** Slope of the natural ground at s: rise per metre along it (+ going uphill towards larger s). Floors' edges are steps, not slopes. */
  slopeAt(s: number): number {
    const t = this.body.terrain;
    return t.height(s + 0.5) - t.height(s - 0.5);
  }

  /** Height above the ground under the feet (m). */
  get clearance(): number {
    return this.h - this.groundAt(this.s);
  }

  /** Stand on the ground at arc position s, still. */
  standAt(body: Body, s: number): void {
    this.body = body;
    this.s = s;
    this.h = this.groundAt(s);
    this.vs = 0;
    this.vh = 0;
    this.grounded = true;
    this.sliding = false;
  }

  /** Stand still where they are, on the ground (after time away; any jump has long since landed). */
  settle(): void {
    this.standAt(this.body, this.s);
  }

  /** True when standing still on the ground: nothing would change if time jumped ahead. */
  get still(): boolean {
    return this.grounded && !this.sliding && Math.abs(this.vs) < 0.05;
  }

  /** Move on by dt seconds with these controls. Long steps are cut into short slices. */
  step(dt: number, input: WalkInput): void {
    let jump = input.jump;
    for (let left = dt; left > 1e-9; ) {
      const d = Math.min(left, MAX_SLICE);
      this.slice(d, input, jump);
      jump = false;
      left -= d;
    }
  }

  private slice(dt: number, input: WalkInput, jump: boolean): void {
    const g = this.gravity;
    const R = this.body.radius;
    if (input.dir !== 0) this.facing = input.dir > 0 ? 1 : -1;
    if (this.grounded) {
      const slope = this.slopeAt(this.s);
      const angle = Math.atan(Math.abs(slope));
      this.sliding = angle > ASTRONAUT.maxSlope;
      // Speeding up, braking and turning are limited by grip × gravity (floaty on the Moon).
      const grip = ASTRONAUT.grip * g;
      let want = input.dir * (input.run ? ASTRONAUT.runSpeed : ASTRONAUT.walkSpeed);
      // Too steep: the astronaut can't walk up it, and slides down.
      if (this.sliding && want * slope > 0) want = 0;
      const dv = want - this.vs;
      this.vs += Math.sign(dv) * Math.min(Math.abs(dv), grip * dt);
      if (this.sliding) this.vs -= Math.sign(slope) * g * Math.sin(angle) * Math.cos(angle) * dt;
      if (jump && !this.sliding) {
        this.vh = ASTRONAUT.jumpSpeed;
        this.grounded = false;
      }
    }
    if (!this.grounded) this.vh -= g * dt;

    // Along the ground: the arc position counts metres at the base radius.
    const next = this.s + (this.vs * dt * R) / (R + this.h);
    if (this.deepWaterAt(next)) {
      // The shore: stop there (swimming may come later).
      this.vs = 0;
    } else {
      this.stride += Math.abs(next - this.s) * (this.grounded ? 1 : 0);
      this.s = next;
    }

    const ground = this.groundAt(this.s);
    if (this.grounded) {
      // Follow the ground down a slope; leave it over a drop (a cliff edge, a crater rim).
      if (this.h - ground > STICK) this.grounded = false;
      else this.h = ground;
      if (!this.grounded) this.vh = 0;
    } else {
      this.h += this.vh * dt;
      if (this.h <= ground) {
        // Landing: no fall damage in milestone 1 (astronaut.md, "Danger").
        this.h = ground;
        this.vh = 0;
        this.grounded = true;
      }
    }
  }
}

/** Names for new astronauts, in order (a new person each time one dies). */
export const ASTRONAUT_NAMES: readonly string[] = [
  'Ada Okafor',
  'Leo Brandt',
  'Mira Sato',
  'Tomas Vela',
  'Ines Moreau',
  'Kai Lindqvist',
  'Noor Haddad',
  'Owen Mbeki',
  'Yuki Tanaka',
  'Rosa Albescu',
];

/** The name of astronaut number `serial` (1, 2, ...): round the list, numbered after the first time round. */
export function astronautName(serial: number): string {
  const n = ASTRONAUT_NAMES.length;
  const i = (serial - 1) % n;
  const round = Math.floor((serial - 1) / n);
  return round === 0 ? ASTRONAUT_NAMES[i] : `${ASTRONAUT_NAMES[i]} ${round + 1}`;
}

/**
 * The astronaut and where they are (astronaut.md): inside a vessel (`inside`), or on foot on
 * `astronaut.body`. While on foot the player may be controlling them (`walking`) or flying
 * something else (they stand still). Saved with the world (src/save/format.ts).
 */
export interface Crew {
  astronaut: Astronaut;
  /** The vessel they are in, or null on foot. */
  inside: Rocket | null;
  /** On foot and controlled by the player (the camera follows them). */
  walking: boolean;
  /** Accent colour of the design they last flew: the stripe on their suit. */
  accent: string;
}
