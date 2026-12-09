import { ATMOSPHERE_HEIGHT } from '../config';
import { rocketPoint, type Rocket } from '../physics/rocket';
import { groundVelocity, toSurface } from '../world/arc';
import type { Planet } from '../world/planet';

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
  crashed = false;
  landed = true;

  /** Copy the rocket's state, turned by how far the ground has turned now. */
  update(r: Rocket, planet: Planet, turn: number): void {
    [this.x, this.y] = toSurface(r.x, r.y, turn);
    this.angle = r.angle + turn;
    const [gx, gy] = groundVelocity(r.x, r.y, planet.turnRate);
    [this.vx, this.vy] = toSurface(r.vx - gx, r.vy - gy, turn);
    this.navOrbital = r.altitude > ATMOSPHERE_HEIGHT;
    if (this.navOrbital) [this.navVx, this.navVy] = toSurface(r.vx, r.vy, turn);
    else [this.navVx, this.navVy] = [this.vx, this.vy];
    this.throttle = r.throttle;
    this.altitude = r.altitude;
    this.crashed = r.crashed;
    this.landed = r.landed;
  }

  get radius(): number {
    return Math.hypot(this.x, this.y);
  }

  /** World angle of "up" (away from the planet) at the rocket. */
  get localUp(): number {
    return Math.atan2(this.y, this.x);
  }

  /** Surface-frame position of a point given in rocket coordinates (a to the right, b up from the fin tips). */
  pointAt(a: number, b: number): [number, number] {
    return rocketPoint(this.x, this.y, this.angle, a, b);
  }
}
