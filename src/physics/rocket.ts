import {
  DECOUPLE_SPEED,
  DRAG_REF_AREA_PER_KG,
  GROUND_BOUNCE,
  GROUND_FRICTION,
  INFINITE_FUEL_AND_POWER,
  MAX_TURN_RATE,
  PAD_S,
  RAILS_CHECK_STEP,
  SAS_DAMPING,
  TURN_ACCEL,
} from '../config';
import { clamp, wrapAngle } from '../math/util';
import { fromSurface, groundVelocity, toSurface } from '../world/arc';
import type { Body } from '../world/system';
import { Assembly } from '../vessel/assembly';
import { PROTOTYPE, type RocketDesign } from '../vessel/design';
import { orbitFromState, propagate, type StateVec } from './orbit';
import { changeFrame, nextSoiChange, soiChangeNow } from './soi';

export type RocketEvent =
  | { type: 'liftoff' }
  | { type: 'touchdown'; speed: number }
  | { type: 'crash'; speed: number }
  /** The lit engines have burnt all the fuel they can reach. */
  | { type: 'flameout' }
  /** Crossed into another body's sphere of influence; the position is now relative to `to`. */
  | { type: 'soi'; from: Body; to: Body };

/**
 * Position of a point given in vessel coordinates (a to the right of the axis, b up from the
 * design's lowest point), for a vessel whose centre of mass, at (comA, comB) in those
 * coordinates, is at (x, y), nose along `angle`.
 */
export function rocketPoint(
  x: number,
  y: number,
  angle: number,
  a: number,
  b: number,
  comA: number,
  comB: number,
): [number, number] {
  const sa = Math.sin(angle);
  const ca = Math.cos(angle);
  const aa = a - comA;
  const bb = b - comB;
  return [x + aa * sa + bb * ca, y - aa * ca + bb * sa];
}

/**
 * A vessel as a single rigid body (decision 0012): its parts (`parts`) set its mass, centre of
 * mass, inertia, thrust and the points that touch the ground, which change as fuel drains. Positions are in the space frame (see world/arc.ts) of
 * the body whose sphere of influence it is in (`body`), relative to that body's centre, and
 * (x, y) is the centre of mass. Only that body's gravity, ground and air count (patched
 * conics). Numbers are 64-bit, which keeps orbits precise.
 */
export class Rocket implements StateVec {
  /** The body whose sphere of influence the rocket is in. */
  body: Body;
  /** The vessel's name: its design's, with "debris" for pieces nobody can fly. */
  name: string;
  /** Universe time the vessel's state is at (kept by the fleet, src/sim/fleet.ts). */
  time = 0;
  /** The next stage the STAGE button fires (stage 0 is lit at rollout). */
  nextStage = 1;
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
  /** The vessel's parts, and what they add up to. */
  parts: Assembly;
  /** Creative mode: engines use no fuel. */
  infiniteFuel = INFINITE_FUEL_AND_POWER;
  /** Thrust the engines gave in the last physics step (N). */
  thrust = 0;
  /** Rotation input: +1 = turn left (anticlockwise), −1 = turn right, 0 = hold attitude. */
  turn = 0;

  touching = false;
  landed = true;
  crashed = false;
  /** How hard it hit the ground when it crashed (m/s). */
  crashSpeed = 0;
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

  constructor(body: Body, design: RocketDesign | Assembly = PROTOTYPE, name?: string) {
    this.body = body;
    if (design instanceof Assembly) {
      this.parts = design;
      this.name = name ?? 'Vessel';
    } else {
      this.parts = Assembly.fromDesign(design);
      this.name = name ?? design.name;
    }
  }

  /** Replace the vessel's parts with a fresh build of a design (full tanks). */
  rebuild(design: RocketDesign): void {
    this.parts = Assembly.fromDesign(design);
    this.name = design.name;
    this.nextStage = 1;
  }

  /** True if a crew capsule or probe core can fly it (otherwise it is debris). */
  get controllable(): boolean {
    return this.parts.controllable;
  }

  /** Stages left to fire. */
  get stagesLeft(): number {
    return Math.max(0, this.parts.lastStage - this.nextStage + 1);
  }

  /**
   * Fire the next stage: light its engines and fire its decouplers. Each decoupler takes
   * everything hanging below or beside it away as a new vessel, pushed apart along the line
   * between the two pieces' centres of mass at DECOUPLE_SPEED. Returns the new vessels (none
   * for a stage without decouplers). Deterministic: no randomness, so the same staging always
   * gives the same pieces (they are world content).
   */
  fireStage(): Rocket[] {
    const n = this.nextStage;
    if (this.crashed || n > this.parts.lastStage) return [];
    this.nextStage++;
    for (const p of this.parts.parts) if (p.stage === n && p.def.kind === 'engine') p.lit = true;
    const pieces: Rocket[] = [];
    for (;;) {
      const parts = this.parts.parts;
      const k = parts.findIndex((p) => p.stage === n && (p.def.kind === 'decoupler' || p.def.kind === 'sideDecoupler'));
      if (k < 0) break;
      const take = this.parts.hanging(k);
      if (take.length === parts.length) {
        // A decoupler at the very top holds nothing above it: it just falls away with everything.
        parts[k].stage = -1;
        continue;
      }
      pieces.push(this.separate(take));
    }
    // The vessel's own engines may have changed (lit, or dropped with a stage).
    this.parts.refresh();
    return pieces;
  }

  /** Split off the parts at these positions as a new vessel. The one that can be flown keeps this name. */
  private separate(take: number[]): Rocket {
    const before = { x: this.x, y: this.y, a: this.parts.comA, b: this.parts.comB };
    const gone = this.parts.split(take);
    // This vessel keeps its parts where they are; its centre of mass moves among them.
    const da = this.parts.comA - before.a;
    const db = this.parts.comB - before.b;
    const sa = Math.sin(this.angle);
    const ca = Math.cos(this.angle);
    this.x = before.x + da * sa + db * ca;
    this.y = before.y - da * ca + db * sa;
    const [px, py] = rocketPoint(before.x, before.y, this.angle, gone.comA, gone.comB, before.a, before.b);
    const piece = new Rocket(this.body, gone, gone.controllable ? this.name : `${this.name} debris`);
    piece.x = px;
    piece.y = py;
    // Both pieces carry on with the velocity of their own point of the spinning vessel...
    const w = this.spin;
    piece.vx = this.vx - w * (py - before.y);
    piece.vy = this.vy + w * (px - before.x);
    const vx = this.vx - w * (this.y - before.y);
    const vy = this.vy + w * (this.x - before.x);
    // ...pushed apart along the line between them, the lighter piece faster.
    let nx = px - this.x;
    let ny = py - this.y;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const m1 = this.parts.mass;
    const m2 = gone.mass;
    const k1 = (DECOUPLE_SPEED * m2) / (m1 + m2);
    const k2 = (DECOUPLE_SPEED * m1) / (m1 + m2);
    this.vx = vx - nx * k1;
    this.vy = vy - ny * k1;
    piece.vx += nx * k2;
    piece.vy += ny * k2;
    piece.angle = this.angle;
    piece.spin = this.spin;
    piece.time = this.time;
    piece.touching = this.touching;
    piece.landed = false;
    this.landed = false;
    piece.nextStage = this.nextStage;
    piece.infiniteFuel = this.infiniteFuel;
    // On rails the two pieces now follow new orbits.
    if (this.onRails) {
      this.onRails = false;
    }
    return piece;
  }

  /** True when the throttle is up and a lit engine has fuel: the engines are pushing. */
  get thrusting(): boolean {
    return this.throttle > 0 && this.parts.maxThrust > 0 && (this.infiniteFuel || !this.parts.outOfFuel);
  }

  /** Acceleration the engines give at the current throttle (m/s²), 0 with no fuel. */
  get thrustAccel(): number {
    return this.thrusting ? (this.throttle * this.parts.maxThrust) / this.parts.mass : 0;
  }

  get radius(): number {
    return Math.hypot(this.x, this.y);
  }

  /** Height of the centre of mass above the body's base radius ("sea level"). */
  get altitude(): number {
    return this.radius - this.body.radius;
  }

  /** World angle of "up" (away from the body) at the rocket. */
  get localUp(): number {
    return Math.atan2(this.y, this.x);
  }

  /** Space-frame position of a point given in rocket coordinates (a to the right, b up from the fin tips). */
  pointAt(a: number, b: number): [number, number] {
    return rocketPoint(this.x, this.y, this.angle, a, b, this.parts.comA, this.parts.comB);
  }

  /** Stand the rocket on Earth's launch pad as it is at universe time `time` (the ground turns). */
  placeOnPad(earth: Body, time = 0): void {
    this.standAt(earth, PAD_S, time);
  }

  /** Stand the rocket upright on the ground of `body` at arc position s, at universe time `time`. */
  standAt(body: Body, s: number, time = 0): void {
    this.body = body;
    const R = body.radius;
    const phi = s / R;
    // Put the lowest points (offset sideways from the axis) a hair into the ground,
    // so the very first physics step already feels it.
    const ground = R + body.terrain.groundHeight(s) - 0.005;
    const parts = this.parts;
    const foot = Math.max(...parts.contacts.filter((c) => c.b <= parts.bottom + 1e-6).map((c) => Math.abs(c.a - parts.comA)));
    const r = Math.sqrt(ground * ground - foot * foot) + parts.comB - parts.bottom;
    const turn = body.turnAt(time);
    [this.x, this.y] = fromSurface(r * Math.sin(phi), r * Math.cos(phi), turn);
    [this.vx, this.vy] = groundVelocity(this.x, this.y, body.turnRate);
    this.angle = Math.PI / 2 - phi - turn;
    // Turning with the ground: clockwise, which is negative in the anticlockwise-positive convention.
    this.spin = -body.turnRate;
    this.throttle = 0;
    this.thrust = 0;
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
   * clockwise round the body's centre. Exact for any length of time.
   */
  private ride(seconds: number): void {
    const rate = this.body.turnRate;
    const d = rate * seconds;
    [this.x, this.y] = fromSurface(this.x, this.y, d);
    [this.vx, this.vy] = groundVelocity(this.x, this.y, rate);
    this.angle -= d;
    this.spin = -rate;
  }

  /** Distance from the body's centre above which the rocket can coast on rails. */
  private get railsFloor(): number {
    return this.body.radius + this.body.railsHeight + 1;
  }

  /**
   * Advance the simulation by one fixed time step. `time` is the universe time at the end of
   * the step, which says how far the ground has turned and where the moons are.
   */
  step(dt: number, time: number): void {
    this.thrust = 0;
    // A wreck lies where it fell and turns with the ground.
    if (this.crashed) {
      this.ride(dt);
      return;
    }
    // Standing still on the ground with not enough thrust to lift off: just turn with the ground.
    if (this.landed && this.thrustAccel < this.weight * 0.98) {
      // An engine running on the ground still burns fuel.
      if (this.thrusting) this.burn(this.body.air ? this.body.air.density(this.altitude) : 0, dt);
      this.ride(dt);
      this.onRails = false;
      return;
    }
    this.updateSpin(dt);
    const r = this.radius;
    const coasting = !this.thrusting && !this.touching && r > this.railsFloor;
    if (coasting) {
      if (!this.onRails) this.startRails();
      this.railTime += dt;
      if (this.followRails()) {
        this.angle += this.spin * dt;
        this.checkSoi(time);
        return;
      }
    }
    this.onRails = false;
    this.integrate(dt, r);
    this.collide(dt, this.body.turnAt(time));
    this.checkSoi(time);
  }

  /** Gravity at the rocket, in m/s². */
  private get weight(): number {
    const r = this.radius;
    return this.body.mu / (r * r);
  }

  /** Move into another sphere of influence if the rocket has crossed into one. */
  private checkSoi(time: number): void {
    if (this.crashed || this.landed) return;
    const to = soiChangeNow(this.body, this, time);
    if (to) this.switchSoi(to, time);
  }

  /** Re-express the rocket relative to another body (patched conics), at universe time `time`. */
  private switchSoi(to: Body, time: number): void {
    const from = this.body;
    changeFrame(this, from, to, time);
    this.body = to;
    // The frames are all fixed against the stars, so the nose direction and spin stay as they are.
    if (this.onRails) this.startRails();
    this.events.push({ type: 'soi', from, to });
  }

  /** True when time can jump ahead without stepping the physics: coasting on rails or landed, engine off. */
  get canJump(): boolean {
    return !this.crashed && !this.thrusting && (this.onRails || this.landed);
  }

  /**
   * Jump `seconds` ahead from universe time `time` without stepping the physics (on-rails warp
   * and time skip). On rails the position comes straight from Kepler's laws, so any jump costs
   * the same. The jump follows the path from one sphere of influence into the next. If the path
   * dips into the air (or, on an airless body, close to the ground), the jump stops just above
   * it, so the physics takes over from there. Returns the seconds actually jumped.
   */
  jump(seconds: number, time: number): number {
    if (!this.canJump || seconds <= 0) return 0;
    if (this.landed) {
      this.ride(seconds);
      return seconds;
    }
    this.spin = 0; // as in KSP, warping stops the vessel turning
    let done = 0;
    for (let patches = 0; patches < 100 && done < seconds; patches++) {
      if (!this.onRails) this.startRails();
      const t = time + done;
      const change = nextSoiChange(this.body, this, t, time + seconds);
      const span = change ? change.time - t : seconds - done;
      const got = this.coastFor(span);
      done += got;
      if (got < span - 1e-9) return done; // stopped above the air or the ground
      if (!change) break;
      this.switchSoi(change.to, change.time);
    }
    return Math.min(done, seconds);
  }

  /** Coast on rails for up to `seconds` in the current sphere of influence, stopping above the air. */
  private coastFor(seconds: number): number {
    if (seconds <= 0) return 0;
    const stopAt = this.railsFloor + 5;
    if (orbitFromState(this, this.body.mu).periapsis > stopAt) {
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
      if (this.radius < stopAt && this.x * this.vx + this.y * this.vy < 0) {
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
    if (!this.controllable) return; // nothing aboard to steer it or hold it still: it tumbles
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
    const chi = propagate(this.railStart, this.railTime, this.body.mu, this.railOut, this.railChi);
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
   * The engines burn fuel, which makes the vessel lighter and moves its centre of mass.
   */
  private integrate(dt: number, r: number): void {
    const body = this.body;
    const g = body.mu / (r * r * r);
    let ax = -g * this.x;
    let ay = -g * this.y;
    const air = body.air;
    const rho = air ? air.density(r - body.radius) : 0;
    this.burn(rho, dt);
    const parts = this.parts;
    const thrust = this.thrust / parts.mass;
    ax += thrust * Math.cos(this.angle);
    ay += thrust * Math.sin(this.angle);
    if (air && rho > 0) {
      const [wx, wy] = groundVelocity(this.x, this.y, body.turnRate);
      const ux = this.vx - wx;
      const uy = this.vy - wy;
      // Lighter vessels with more area are slowed more (prototype design full = the body's terminal speed).
      const shape = parts.dragArea / parts.mass / DRAG_REF_AREA_PER_KG;
      const k = air.seaLevelDrag * shape * rho * Math.hypot(ux, uy);
      ax -= k * ux;
      ay -= k * uy;
    }
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.spin * dt;
  }

  /** Run the engines for one step at air density `rho`, and update the mass and centre of mass. */
  private burn(rho: number, dt: number): void {
    const parts = this.parts;
    const before = !parts.outOfFuel;
    const { thrust, used } = parts.burn(this.throttle, rho, dt, this.infiniteFuel);
    this.thrust = thrust;
    if (used > 0) this.refreshParts();
    if (before && parts.outOfFuel && !this.infiniteFuel) this.events.push({ type: 'flameout' });
  }

  /**
   * Recompute the parts' numbers after they changed (fuel used, parts lost). The parts stay where
   * they are; the centre of mass, which (x, y) follows, moves among them.
   */
  refreshParts(): void {
    const parts = this.parts;
    const a0 = parts.comA;
    const b0 = parts.comB;
    parts.refresh();
    const da = parts.comA - a0;
    const db = parts.comB - b0;
    if (da === 0 && db === 0) return;
    const sa = Math.sin(this.angle);
    const ca = Math.cos(this.angle);
    this.x += da * sa + db * ca;
    this.y += -da * ca + db * sa;
  }

  /**
   * Push the rocket out of the ground, apply bounce and friction, and decide landed / crashed.
   * The ground has turned clockwise by `turn` and moves at the body's turn rate, so contact
   * speeds are measured against the moving ground.
   */
  private collide(dt: number, turn: number): void {
    const R = this.body.radius;
    const ground = this.body.terrain;
    const w = this.body.turnRate;
    const sa = Math.sin(this.angle);
    const ca = Math.cos(this.angle);
    let touching = false;
    let left = false;
    let right = false;
    const parts = this.parts;
    const I = parts.inertia;
    const ca0 = parts.comA;
    const cb0 = parts.comB;
    // How far past its crash speed the hardest-hit part was hit (> 1 breaks it).
    let worst = 0;
    let worstSpeed = 0;
    let impact = 0;
    let deepest = 0;
    let pushX = 0;
    let pushY = 0;

    for (let iter = 0; iter < 4; iter++) {
      for (const c of parts.contacts) {
        const a = c.a - ca0;
        const b = c.b - cb0;
        const ox = a * sa + b * ca;
        const oy = -a * ca + b * sa;
        const px = this.x + ox;
        const py = this.y + oy;
        const pr = Math.hypot(px, py);
        if (pr > R + ground.maxHeight + 1) continue;
        const [qx, qy] = toSurface(px, py, turn);
        const s = Math.atan2(qx, qy) * R;
        const pen = R + ground.groundHeight(s) - pr;
        if (pen <= 0) continue;
        if (iter === 0) {
          touching = true;
          // Standing needs points down on both sides of the centre of mass.
          if (a < -0.2) left = true;
          else if (a > 0.2) right = true;
          if (pen > deepest) {
            deepest = pen;
            pushX = px / pr;
            pushY = py / pr;
          }
        }
        const [snx, sny] = ground.normal(s);
        const [nx, ny] = fromSurface(snx, sny, turn);
        // Velocity of the contact point relative to the ground under it (which moves at w × r).
        const gx = w * py;
        const gy = -w * px;
        const vn = (this.vx - this.spin * oy - gx) * nx + (this.vy + this.spin * ox - gy) * ny;
        if (vn >= 0) continue;
        if (iter === 0) {
          impact = Math.max(impact, -vn);
          const over = -vn / parts.parts[c.part].def.crashSpeed;
          if (over > worst) {
            worst = over;
            worstSpeed = -vn;
          }
        }
        // Normal impulse: stop the point moving into the ground (with a tiny bounce).
        const rn = ox * ny - oy * nx;
        const jn = (-(1 + GROUND_BOUNCE) * vn) / (1 + (rn * rn) / I);
        this.vx += jn * nx;
        this.vy += jn * ny;
        this.spin += (jn * rn) / I;
        // Friction impulse along the ground, limited by how hard the point is pressed down.
        const tx = -ny;
        const ty = nx;
        const vt = (this.vx - this.spin * oy - gx) * tx + (this.vy + this.spin * ox - gy) * ty;
        const rt = ox * ty - oy * tx;
        const jt = clamp(-vt / (1 + (rt * rt) / I), -GROUND_FRICTION * jn, GROUND_FRICTION * jn);
        this.vx += jt * tx;
        this.vy += jt * ty;
        this.spin += (jt * rt) / I;
      }
    }
    if (deepest > 0) {
      this.x += pushX * deepest;
      this.y += pushY * deepest;
    }

    if (worst > 1) {
      this.crash(worstSpeed);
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
    this.contactImpact = touching ? Math.max(this.contactImpact, impact) : 0;

    // Settled = standing on both sides, still compared with the ground, without enough thrust to rise.
    const [gx, gy] = groundVelocity(this.x, this.y, w);
    const settled =
      touching &&
      left &&
      right &&
      Math.hypot(this.vx - gx, this.vy - gy) < 0.6 &&
      Math.abs(this.spin + w) < 0.05 &&
      this.thrustAccel < this.weight * 0.98;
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
    this.crashSpeed = speed;
    this.onRails = false;
    this.throttle = 0;
    this.thrust = 0;
    this.events.push({ type: 'crash', speed });
  }
}
