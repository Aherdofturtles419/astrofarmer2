import {
  AIR_SCALE_HEIGHT,
  ATMOSPHERE_HEIGHT,
  CRASH_SPEED_BODY,
  CRASH_SPEED_LEGS,
  GROUND_BOUNCE,
  GROUND_FRICTION,
  MAX_THRUST_ACCEL,
  MAX_TURN_RATE,
  MU,
  PAD_S,
  PLANET_RADIUS,
  RAILS_CHECK_STEP,
  ROCKET_COM,
  ROCKET_HEIGHT,
  ROCKET_INERTIA,
  SAS_DAMPING,
  SEA_LEVEL_DRAG,
  TURN_ACCEL,
} from '../config';
import { clamp, wrapAngle } from '../math/util';
import { fromSurface, groundVelocity, toSurface } from '../world/arc';
import type { Planet } from '../world/planet';
import { orbitFromState, propagate, type StateVec } from './orbit';

interface ContactPoint {
  /** Sideways offset from the rocket's axis (right is positive). */
  a: number;
  /** Height above the fin tips. */
  b: number;
  /** Fins and engine bell can take a firm landing; anything else touching down hard is a crash. */
  leg: boolean;
  /** −1 / +1 for the left and right fin tips, which must both be down to count as landed. */
  side: -1 | 0 | 1;
}

/** Points on the rocket's outline that can touch the ground. */
const CONTACTS: readonly ContactPoint[] = [
  { a: -17, b: 0, leg: true, side: -1 },
  { a: 17, b: 0, leg: true, side: 1 },
  { a: -6.6, b: 1, leg: true, side: 0 },
  { a: 6.6, b: 1, leg: true, side: 0 },
  { a: -17, b: 6, leg: true, side: 0 },
  { a: 17, b: 6, leg: true, side: 0 },
  { a: -8.5, b: 24, leg: false, side: 0 },
  { a: 8.5, b: 24, leg: false, side: 0 },
  { a: -8.5, b: 55, leg: false, side: 0 },
  { a: 8.5, b: 55, leg: false, side: 0 },
  { a: -7, b: 77, leg: false, side: 0 },
  { a: 7, b: 77, leg: false, side: 0 },
  { a: 0, b: ROCKET_HEIGHT, leg: false, side: 0 },
];

export type RocketEvent =
  | { type: 'liftoff' }
  | { type: 'touchdown'; speed: number }
  | { type: 'crash'; speed: number };

const AIR_AT_TOP = Math.exp(-ATMOSPHERE_HEIGHT / AIR_SCALE_HEIGHT);

/** Air density relative to sea level: 1 at the base radius, falling to exactly 0 at the top of the atmosphere. */
export function airDensity(altitude: number): number {
  if (altitude >= ATMOSPHERE_HEIGHT) return 0;
  return (Math.exp(-Math.max(altitude, -300) / AIR_SCALE_HEIGHT) - AIR_AT_TOP) / (1 - AIR_AT_TOP);
}

/**
 * Space-frame position of a point given in rocket coordinates (a to the right of the axis,
 * b up from the fin tips), for a rocket whose centre of mass is at (x, y), nose along `angle`.
 */
export function rocketPoint(x: number, y: number, angle: number, a: number, b: number): [number, number] {
  const sa = Math.sin(angle);
  const ca = Math.cos(angle);
  const bb = b - ROCKET_COM;
  return [x + a * sa + bb * ca, y - a * ca + bb * sa];
}

/**
 * The rocket as a single rigid body. Positions are in the space frame (see world/arc.ts),
 * relative to the planet's centre, and (x, y) is the centre of mass. Numbers are 64-bit,
 * which keeps orbits precise.
 */
export class Rocket implements StateVec {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** World angle the nose points along. */
  angle = Math.PI / 2;
  /** Spin rate in rad/s, anticlockwise positive. */
  spin = 0;
  /** 0..1, set by the controls. */
  throttle = 0;
  /** Rotation input: +1 = turn left (anticlockwise), −1 = turn right, 0 = hold attitude. */
  turn = 0;

  touching = false;
  landed = true;
  crashed = false;
  /** True while coasting in space, when the position comes straight from Kepler's laws. */
  onRails = false;
  /** Things that happened since the game last read them. */
  readonly events: RocketEvent[] = [];

  private railStart: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
  private railTime = 0;
  private railChi: number | undefined;
  private readonly railOut: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
  private airTime = 0;
  private tippedTime = 0;
  private contactImpact = 0;

  get radius(): number {
    return Math.hypot(this.x, this.y);
  }

  /** Height of the centre of mass above the planet's base radius ("sea level"). */
  get altitude(): number {
    return this.radius - PLANET_RADIUS;
  }

  /** World angle of "up" (away from the planet) at the rocket. */
  get localUp(): number {
    return Math.atan2(this.y, this.x);
  }

  /** Space-frame position of a point given in rocket coordinates (a to the right, b up from the fin tips). */
  pointAt(a: number, b: number): [number, number] {
    return rocketPoint(this.x, this.y, this.angle, a, b);
  }

  /** Stand the rocket on the pad as it is at universe time `time` (the ground turns). */
  placeOnPad(planet: Planet, time = 0): void {
    const phi = PAD_S / PLANET_RADIUS;
    // Put the fin tips (offset sideways from the axis) a hair into the mount,
    // so the very first physics step already feels the ground.
    const ground = PLANET_RADIUS + planet.groundHeight(PAD_S) - 0.005;
    const fin = CONTACTS[0].a;
    const r = Math.sqrt(ground * ground - fin * fin) + ROCKET_COM;
    const turn = planet.turnAt(time);
    [this.x, this.y] = fromSurface(r * Math.sin(phi), r * Math.cos(phi), turn);
    [this.vx, this.vy] = groundVelocity(this.x, this.y, planet.turnRate);
    this.angle = Math.PI / 2 - phi - turn;
    // Turning with the ground: clockwise, which is negative in the anticlockwise-positive convention.
    this.spin = -planet.turnRate;
    this.throttle = 0;
    this.turn = 0;
    this.touching = true;
    this.landed = true;
    this.crashed = false;
    this.onRails = false;
    this.airTime = 0;
    this.tippedTime = 0;
    this.contactImpact = 0;
    this.events.length = 0;
  }

  /**
   * Turn with the ground for `seconds`, as a landed rocket does: the whole pose turns
   * clockwise round the planet's centre. Exact for any length of time.
   */
  private ride(seconds: number, planet: Planet): void {
    const d = planet.turnRate * seconds;
    [this.x, this.y] = fromSurface(this.x, this.y, d);
    [this.vx, this.vy] = groundVelocity(this.x, this.y, planet.turnRate);
    this.angle -= d;
    this.spin = -planet.turnRate;
  }

  /**
   * Advance the simulation by one fixed time step. `time` is the universe time at the end of
   * the step, which says how far the ground has turned.
   */
  step(dt: number, planet: Planet, time: number): void {
    if (this.crashed) return;
    // Standing still on the ground with not enough thrust to lift off: just turn with the ground.
    if (this.landed && this.throttle * MAX_THRUST_ACCEL < this.weight * 0.98) {
      this.ride(dt, planet);
      this.onRails = false;
      return;
    }
    this.updateSpin(dt);
    const r = this.radius;
    const coasting = this.throttle <= 0 && !this.touching && r > PLANET_RADIUS + ATMOSPHERE_HEIGHT + 1;
    if (coasting) {
      if (!this.onRails) this.startRails();
      this.railTime += dt;
      if (this.followRails()) {
        this.angle += this.spin * dt;
        return;
      }
    }
    this.onRails = false;
    this.integrate(dt, r, planet.turnRate);
    this.collide(dt, planet, planet.turnAt(time));
  }

  /** Gravity at the rocket, in m/s². */
  private get weight(): number {
    const r = this.radius;
    return MU / (r * r);
  }

  /** True when time can jump ahead without stepping the physics: coasting on rails or landed, engine off. */
  get canJump(): boolean {
    return !this.crashed && this.throttle <= 0 && (this.onRails || this.landed);
  }

  /**
   * Jump `seconds` ahead without stepping the physics (on-rails warp and time skip). On rails
   * the position comes straight from Kepler's laws, so any jump costs the same. If the path dips
   * into the air, the jump stops just above it, so the physics takes over from there. Returns
   * the seconds actually jumped.
   */
  jump(seconds: number, planet: Planet): number {
    if (!this.canJump || seconds <= 0) return 0;
    if (this.landed) {
      this.ride(seconds, planet);
      return seconds;
    }
    this.spin = 0; // as in KSP, warping stops the vessel turning
    const floor = PLANET_RADIUS + ATMOSPHERE_HEIGHT + 1;
    const stopAt = floor + 5;
    if (orbitFromState(this, MU).periapsis > stopAt) {
      this.railTime += seconds;
      return this.followRails() ? seconds : 0;
    }
    // The path dips into the air: check it every few seconds and stop on the way in.
    let done = 0;
    while (done < seconds) {
      const dt = Math.min(RAILS_CHECK_STEP, seconds - done);
      const before = this.railTime;
      this.railTime += dt;
      if (!this.followRails()) return done;
      if (this.radius < stopAt) {
        // Bisect for the moment the path crosses stopAt on the way down.
        let lo = before;
        let hi = this.railTime;
        for (let i = 0; i < 40; i++) {
          const mid = (lo + hi) / 2;
          this.railTime = mid;
          this.followRails();
          if (this.radius < stopAt) hi = mid;
          else lo = mid;
        }
        this.railTime = lo;
        this.followRails();
        return done + (lo - before);
      }
      done += dt;
    }
    return done;
  }

  private updateSpin(dt: number): void {
    if (this.touching) return; // reaction wheels can't twist a rocket that is standing on the ground
    if (this.turn !== 0) {
      this.spin = clamp(this.spin + this.turn * TURN_ACCEL * dt, -MAX_TURN_RATE, MAX_TURN_RATE);
    } else {
      this.spin *= Math.exp(-SAS_DAMPING * dt);
      if (Math.abs(this.spin) < 1e-4) this.spin = 0;
    }
  }

  private startRails(): void {
    this.onRails = true;
    this.railTime = 0;
    this.railChi = undefined;
    this.railStart = { x: this.x, y: this.y, vx: this.vx, vy: this.vy };
  }

  private followRails(): boolean {
    const chi = propagate(this.railStart, this.railTime, MU, this.railOut, this.railChi);
    if (chi === null) return false;
    this.railChi = chi;
    this.x = this.railOut.x;
    this.y = this.railOut.y;
    this.vx = this.railOut.vx;
    this.vy = this.railOut.vy;
    return true;
  }

  /**
   * Gravity, thrust and drag, integrated with semi-implicit Euler (stable for orbits). The air
   * turns with the ground, so drag works against the rocket's speed through the moving air.
   */
  private integrate(dt: number, r: number, turnRate: number): void {
    const g = MU / (r * r * r);
    let ax = -g * this.x;
    let ay = -g * this.y;
    const thrust = this.throttle * MAX_THRUST_ACCEL;
    ax += thrust * Math.cos(this.angle);
    ay += thrust * Math.sin(this.angle);
    const rho = airDensity(r - PLANET_RADIUS);
    if (rho > 0) {
      const [wx, wy] = groundVelocity(this.x, this.y, turnRate);
      const ux = this.vx - wx;
      const uy = this.vy - wy;
      const k = SEA_LEVEL_DRAG * rho * Math.hypot(ux, uy);
      ax -= k * ux;
      ay -= k * uy;
    }
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.spin * dt;
  }

  /**
   * Push the rocket out of the ground, apply bounce and friction, and decide landed / crashed.
   * The ground has turned clockwise by `turn` and moves at planet.turnRate, so contact speeds
   * are measured against the moving ground.
   */
  private collide(dt: number, planet: Planet, turn: number): void {
    const w = planet.turnRate;
    const sa = Math.sin(this.angle);
    const ca = Math.cos(this.angle);
    let touching = false;
    let left = false;
    let right = false;
    let legImpact = 0;
    let bodyImpact = 0;
    let deepest = 0;
    let pushX = 0;
    let pushY = 0;

    for (let iter = 0; iter < 4; iter++) {
      for (const c of CONTACTS) {
        const b = c.b - ROCKET_COM;
        const ox = c.a * sa + b * ca;
        const oy = -c.a * ca + b * sa;
        const px = this.x + ox;
        const py = this.y + oy;
        const pr = Math.hypot(px, py);
        if (pr > PLANET_RADIUS + planet.maxHeight + 1) continue;
        const [qx, qy] = toSurface(px, py, turn);
        const s = Math.atan2(qx, qy) * PLANET_RADIUS;
        const pen = PLANET_RADIUS + planet.groundHeight(s) - pr;
        if (pen <= 0) continue;
        if (iter === 0) {
          touching = true;
          if (c.side < 0) left = true;
          else if (c.side > 0) right = true;
          if (pen > deepest) {
            deepest = pen;
            pushX = px / pr;
            pushY = py / pr;
          }
        }
        const [snx, sny] = planet.normal(s);
        const [nx, ny] = fromSurface(snx, sny, turn);
        // Velocity of the contact point relative to the ground under it (which moves at w × r).
        const gx = w * py;
        const gy = -w * px;
        const vn = (this.vx - this.spin * oy - gx) * nx + (this.vy + this.spin * ox - gy) * ny;
        if (vn >= 0) continue;
        if (iter === 0) {
          if (c.leg) legImpact = Math.max(legImpact, -vn);
          else bodyImpact = Math.max(bodyImpact, -vn);
        }
        // Normal impulse: stop the point moving into the ground (with a tiny bounce).
        const rn = ox * ny - oy * nx;
        const jn = (-(1 + GROUND_BOUNCE) * vn) / (1 + (rn * rn) / ROCKET_INERTIA);
        this.vx += jn * nx;
        this.vy += jn * ny;
        this.spin += (jn * rn) / ROCKET_INERTIA;
        // Friction impulse along the ground, limited by how hard the point is pressed down.
        const tx = -ny;
        const ty = nx;
        const vt = (this.vx - this.spin * oy - gx) * tx + (this.vy + this.spin * ox - gy) * ty;
        const rt = ox * ty - oy * tx;
        const jt = clamp(-vt / (1 + (rt * rt) / ROCKET_INERTIA), -GROUND_FRICTION * jn, GROUND_FRICTION * jn);
        this.vx += jt * tx;
        this.vy += jt * ty;
        this.spin += (jt * rt) / ROCKET_INERTIA;
      }
    }
    if (deepest > 0) {
      this.x += pushX * deepest;
      this.y += pushY * deepest;
    }

    if (legImpact > CRASH_SPEED_LEGS || bodyImpact > CRASH_SPEED_BODY) {
      this.crash(Math.max(legImpact, bodyImpact));
      return;
    }

    // Lying on its side for a moment counts as a crash too.
    const tilt = Math.abs(wrapAngle(this.angle - this.localUp));
    if (touching && tilt > 1.3) {
      this.tippedTime += dt;
      if (this.tippedTime > 0.6) {
        this.crash(Math.hypot(this.vx, this.vy));
        return;
      }
    } else {
      this.tippedTime = 0;
    }

    this.airTime = touching ? 0 : this.airTime + dt;
    this.contactImpact = touching ? Math.max(this.contactImpact, legImpact) : 0;

    // Settled = standing on both fins, still compared with the ground, without enough thrust to rise.
    const [gx, gy] = groundVelocity(this.x, this.y, w);
    const settled =
      touching &&
      left &&
      right &&
      Math.hypot(this.vx - gx, this.vy - gy) < 0.6 &&
      Math.abs(this.spin + w) < 0.05 &&
      this.throttle * MAX_THRUST_ACCEL < this.weight * 0.98;
    if (settled) {
      this.vx = gx;
      this.vy = gy;
      this.spin = -w;
      if (!this.landed) {
        this.landed = true;
        this.events.push({ type: 'touchdown', speed: this.contactImpact });
      }
    } else if (this.landed && this.airTime > 0.25) {
      this.landed = false;
      this.events.push({ type: 'liftoff' });
    }
    this.touching = touching;
  }

  private crash(speed: number): void {
    this.crashed = true;
    this.onRails = false;
    this.throttle = 0;
    this.events.push({ type: 'crash', speed });
  }
}
