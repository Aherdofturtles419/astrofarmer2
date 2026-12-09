import { AIRLESS_SURFACE_SPEEDS } from '../config';
import { smoothstep } from '../math/util';
import { rocketPoint, type Rocket } from '../physics/rocket';
import { groundVelocity, toSurface } from '../world/arc';
import type { Assembly } from '../vessel/assembly';

/**
 * The rocket as it is drawn: in the surface frame, which turns with the ground
 * (see world/arc.ts). The physics keeps the rocket in the space frame; once per frame the
 * game copies it in here, turned to match the ground.
 */
export class RocketView {
  x = 0;
  y = 0;
  /** Nose direction, surface frame. */
  angle = Math.PI / 2;
  /** Velocity relative to the ground and the air (surface frame): for smoke and debris. */
  vx = 0;
  vy = 0;
  /**
   * The velocity the dial shows, as in KSP: relative to the ground while in the air, and
   * relative to the stars (the orbit) above it. Turned into the surface frame.
   */
  navVx = 0;
  navVy = 0;
  /** True when navVx/navVy are the orbital velocity. */
  navOrbital = false;
  throttle = 0;
  altitude = 0;
  /** Air density at the rocket, relative to sea level (0 in space and on airless bodies). */
  air = 0;
  /** 0 in thick air, 1 in vacuum: how wide the exhaust flame spreads. */
  vacuum = 1;
  crashed = false;
  landed = true;
  /** The vessel's parts (shared with the physics, not copied: drawing only reads them). */
  parts!: Assembly;
  /** Thrust in the last physics step as a share of the most the lit engines can give (0..1). */
  thrustShare = 0;

  /** Copy the rocket's state, turned by how far its body's ground has turned now. */
  update(r: Rocket, turn: number): void {
    const body = r.body;
    [this.x, this.y] = toSurface(r.x, r.y, turn);
    this.angle = r.angle + turn;
    const [gx, gy] = groundVelocity(r.x, r.y, body.turnRate);
    [this.vx, this.vy] = toSurface(r.vx - gx, r.vy - gy, turn);
    const air = body.air;
    this.air = air ? air.density(r.altitude) : 0;
    this.vacuum = air ? smoothstep(0.4 * air.height, air.height, r.altitude) : 1;
    // Speeds against the ground low down, against the stars higher up: the top of the air, or
    // on an airless body a set fraction of its radius (where landing begins).
    const switchAt = air ? air.height : AIRLESS_SURFACE_SPEEDS * body.radius;
    this.navOrbital = r.altitude > switchAt;
    if (this.navOrbital) [this.navVx, this.navVy] = toSurface(r.vx, r.vy, turn);
    else [this.navVx, this.navVy] = [this.vx, this.vy];
    this.throttle = r.throttle;
    this.parts = r.parts;
    const max = r.parts.maxThrust;
    this.thrustShare = max > 0 ? r.thrust / max : 0;
    this.altitude = r.altitude;
    this.crashed = r.crashed;
    this.landed = r.landed;
  }

  get radius(): number {
    return Math.hypot(this.x, this.y);
  }

  /** The vessel's height from its lowest point to its top (m). */
  get height(): number {
    return this.parts.height;
  }

  /** World angle of "up" (away from the planet) at the rocket. */
  get localUp(): number {
    return Math.atan2(this.y, this.x);
  }

  /** Surface-frame position of a point given in rocket coordinates (a to the right, b up from the fin tips). */
  pointAt(a: number, b: number): [number, number] {
    return rocketPoint(this.x, this.y, this.angle, a, b, this.parts.comA, this.parts.comB);
  }
}
