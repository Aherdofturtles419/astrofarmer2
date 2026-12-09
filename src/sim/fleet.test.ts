import { describe, expect, it } from 'vitest';
import { PHYSICS_BUBBLE, PHYSICS_DT } from '../config';
import { clamp, wrapAngle } from '../math/util';
import { orbitFromState } from '../physics/orbit';
import { Rocket } from '../physics/rocket';
import { Assembly } from '../vessel/assembly';
import { MOON_ROCKET, PROTOTYPE } from '../vessel/design';
import { buildHomeSystem } from '../world/home';
import { Fleet } from './fleet';

const { earth } = buildHomeSystem();

function steer(r: Rocket, target: number): void {
  r.turn = clamp(3 * wrapAngle(target - r.angle) - 1.2 * r.spin, -1, 1);
}

/** Run the fleet as the game does at 1×: physics steps, then the fleet's bookkeeping each frame. */
function run(fleet: Fleet, t: number, seconds: number, each?: (t: number) => void): number {
  const steps = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < steps; i++) {
    each?.(t);
    t += PHYSICS_DT;
    fleet.step(PHYSICS_DT, t);
    if (i % 2 === 1) fleet.update(t);
  }
  fleet.update(t);
  return t;
}

describe('the Moon rocket design', () => {
  it('has two engine stages, enough Δv for orbit and a Moon landing, and a parachute stage', () => {
    const a = Assembly.fromDesign(MOON_ROCKET);
    const dv = a.stageDeltaV(0, 1);
    expect(dv).toHaveLength(3);
    expect(dv[2]).toBe(0);
    const total = dv[0] + dv[1];
    console.log(`Moon rocket: ${(a.mass / 1000).toFixed(1)} t, TWR ${(a.maxThrust / (a.mass * 7)).toFixed(2)}, Δv ${dv.map((d) => d.toFixed(0)).join(' + ')} = ${total.toFixed(0)} m/s`);
    expect(a.maxThrust / (a.mass * 7)).toBeGreaterThan(1.3);
    expect(total).toBeGreaterThan(1400);
    // The prototype has a single stage.
    expect(Assembly.fromDesign(PROTOTYPE).stageDeltaV(0, 1)).toHaveLength(1);
  });
});

describe('staging', () => {
  it('drops the first stage as debris, which falls and is destroyed while the rest flies to orbit', () => {
    const rocket = new Rocket(earth, MOON_ROCKET);
    rocket.placeOnPad(earth);
    const fleet = new Fleet(rocket);
    let phase: 'ascent' | 'coast' | 'circularise' | 'done' = 'ascent';
    let staged = false;
    let debris: Rocket | null = null;
    let destroyedAt = -1;
    let t = run(fleet, 0, 400, (now) => {
      const r = fleet.active;
      for (const e of r.events) {
        if (e.type === 'flameout' && !staged) {
          // First stage empty: fire stage 1 (drop it, light the vacuum engine).
          staged = fleet.stage();
          debris = fleet.vessels.find((v) => v !== r) ?? null;
        }
      }
      r.events.length = 0;
      for (const e of fleet.events) if (e.type === 'destroyed' && e.vessel === debris) destroyedAt = now;
      fleet.events.length = 0;
      const up = r.localUp;
      const o = orbitFromState(r, earth.mu);
      const vr = (r.x * r.vx + r.y * r.vy) / r.radius;
      const accel = r.parts.maxThrust / r.parts.mass;
      if (phase === 'ascent') {
        steer(r, up - Math.min(1, Math.max(0, (r.altitude - 300) / 1700)) * 1.3);
        r.throttle = 1;
        if (o.apoapsis - earth.radius > 4000) phase = 'coast';
      } else if (phase === 'coast') {
        steer(r, up - Math.PI / 2);
        r.throttle = 0;
        const vh = Math.abs(r.x * r.vy - r.y * r.vx) / r.radius;
        const burn = Math.max(0, Math.sqrt(earth.mu / o.apoapsis) - vh) / Math.max(accel, 0.1);
        if (vr < 0.5 * (earth.mu / r.radius ** 2) * burn + 1 && r.altitude > 2400) phase = 'circularise';
      } else if (phase === 'circularise') {
        steer(r, up - Math.PI / 2 + Math.min(0.5, Math.max(0, -vr * 0.03)));
        r.throttle = 1;
        if (o.periapsis - earth.radius > 3200) phase = 'done';
      } else {
        r.throttle = 0;
        r.turn = 0;
      }
    });
    const r = fleet.active;
    expect(staged).toBe(true);
    expect(debris).not.toBeNull();
    expect(debris!.name).toBe('Moon rocket debris');
    expect(fleet.isDebris(debris!)).toBe(true);
    expect(r.name).toBe('Moon rocket');
    expect(phase).toBe('done');
    expect(r.crashed).toBe(false);
    // The debris fell back and crashed, out of sight: worked out at once when it left the bubble.
    t = run(fleet, t, 300);
    expect(destroyedAt).toBeGreaterThan(0);
    expect(fleet.vessels).toEqual([r]);
    const left = r.parts.stageDeltaV(0, r.nextStage).reduce((s, d) => s + d, 0);
    console.log(`two-stage flight: orbit with ${left.toFixed(0)} m/s left; the first stage crashed at T+${destroyedAt.toFixed(0)} s`);
    expect(left).toBeGreaterThan(550);
  });

  it('splits the pieces exactly where they were, moving apart', () => {
    const r = new Rocket(earth, MOON_ROCKET);
    r.placeOnPad(earth);
    // In flight, turning a little.
    r.landed = false;
    r.touching = false;
    r.x *= 1.2;
    r.y *= 1.2;
    r.spin = 0.1;
    const top = r.pointAt(0, r.parts.top);
    const pieces = r.fireStage();
    expect(pieces).toHaveLength(1);
    const low = pieces[0];
    // The capsule's tip is where it was.
    const after = r.pointAt(0, r.parts.top);
    expect(Math.hypot(after[0] - top[0], after[1] - top[1])).toBeLessThan(1e-9);
    // The two pieces separate: the upper one moves forward relative to the lower one.
    const rel = (r.vx - low.vx) * Math.cos(r.angle) + (r.vy - low.vy) * Math.sin(r.angle);
    expect(rel).toBeGreaterThan(1);
    expect(low.parts.controllable).toBe(false);
    expect(r.parts.engines.map((e) => e.def.id)).toEqual(['engine_vacuum_medium']);
  });
});

describe('the physics bubble', () => {
  it('steps nearby flying vessels, and finishes far ones at once', () => {
    const a = new Rocket(earth);
    a.placeOnPad(earth);
    const fleet = new Fleet(a);
    // A second vessel 500 m up, straight above the pad, falling: inside the bubble.
    const near = new Rocket(earth);
    near.placeOnPad(earth);
    const k = (near.radius + 500) / near.radius;
    near.x *= k;
    near.y *= k;
    near.landed = false;
    near.touching = false;
    fleet.add(near);
    expect(fleet.inBubble(near)).toBe(true);
    run(fleet, 0, 2);
    expect(fleet.stateOf(near)).toBe('flying');
    // Another, far round the planet and 2 km up: outside, so its fall is worked out at once.
    const far = new Rocket(earth);
    far.standAt(earth, 6000, 0);
    const kf = (far.radius + 2000) / far.radius;
    far.x *= kf;
    far.y *= kf;
    far.landed = false;
    far.touching = false;
    far.time = 2;
    fleet.add(far);
    expect(fleet.inBubble(far)).toBe(false);
    expect(Math.hypot(far.x - a.x, far.y - a.y)).toBeGreaterThan(PHYSICS_BUBBLE);
    fleet.update(3);
    expect(fleet.stateOf(far)).toBe('pending');
    // Falling 2 km takes a while; when universe time gets there, it is gone.
    expect(far.time).toBeGreaterThan(10);
    fleet.update(far.time + 0.01);
    expect(fleet.vessels.includes(far)).toBe(false);
  });
});
