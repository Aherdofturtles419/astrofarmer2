// Sunlight: where the Sun is from any point, how much of its disc is hidden, and how lit
// other bodies look from there (design/systems/star-systems.md, "Sunlight").
//
// Browser-free (simulation code, decision 0007): solar panels (step 11) and the catch-up's
// "charged at the orbit's average sunlight" will use the same answers as the drawing does.
//
// Everything here works in a body's *space frame* (centred on the body, fixed against the
// stars; see system.ts). All space frames point the same way, so a direction worked out in one
// is the same direction in any other. Only positions need converting between them.
//
// The game is flat (2D), so the Sun, the Moon and the horizon all sit on one line across the
// sky. A disc hiding part of the Sun is drawn as one circle over another, so "how much of the
// Sun is hidden" is the overlapping area of two circles, measured in angles. The body you
// stand on counts as one more circle: a huge one (90° across from the ground) whose edge is
// the horizon. One formula covers sunrise, sunset, the night and eclipses.
//
// Python comparison: these are plain functions returning small objects, like functions
// returning a dataclass or a NamedTuple.

import type { Body, StarSystem } from './system';

/** What the Sun looks like from one point. */
export interface Sunlight {
  /** Unit vector towards the Sun (any space frame: they all point the same way). */
  dirX: number;
  dirY: number;
  /** The Sun's height above the local horizontal (rad): positive by day, negative at night. */
  elevation: number;
  /** Half the Sun's apparent width (rad). */
  angularRadius: number;
  /** Fraction of the Sun's disc that can be seen (0..1): the horizon and every eclipse taken off. */
  visible: number;
  /** Fraction of the Sun's disc hidden by other bodies only (0..1): the eclipse on its own. */
  eclipse: number;
}

/**
 * Fraction of a disc of angular radius `r1` covered by a disc of radius `r2` whose centre is
 * `sep` away (all in radians, treated as flat for small angles). The area of the lens where
 * the two circles overlap, over the area of the first.
 */
export function discCover(r1: number, r2: number, sep: number): number {
  if (r1 <= 0) return 0;
  if (sep >= r1 + r2) return 0;
  if (sep <= Math.abs(r2 - r1)) return r2 >= r1 ? 1 : (r2 * r2) / (r1 * r1);
  const d = sep;
  const a1 = r1 * r1 * Math.acos(clamp1((d * d + r1 * r1 - r2 * r2) / (2 * d * r1)));
  const a2 = r2 * r2 * Math.acos(clamp1((d * d + r2 * r2 - r1 * r1) / (2 * d * r2)));
  const k = Math.max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
  return Math.min(1, Math.max(0, (a1 + a2 - 0.5 * Math.sqrt(k)) / (Math.PI * r1 * r1)));
}

function clamp1(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

/** Angle between two unit vectors (rad). */
function angleBetween(ax: number, ay: number, bx: number, by: number): number {
  // atan2 of the cross and dot products stays precise for tiny angles, unlike acos.
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
}

/** Where one body is, relative to the probe's body, cached for one moment. */
interface Placed {
  body: Body;
  x: number;
  y: number;
}

/**
 * The sky of one body at one moment: where the Sun and every other body are, worked out once,
 * so many points can be asked about cheaply (the drawing asks about a hundred per frame).
 *
 * Python comparison: like a small class whose __init__ does the expensive part and whose
 * methods reuse it.
 */
export class SkyProbe {
  readonly system: StarSystem;
  readonly body: Body;
  readonly time: number;
  /** The star, relative to the body's centre. */
  private readonly sunX: number;
  private readonly sunY: number;
  /** Every other body except the star, relative to the body's centre. */
  readonly others: readonly Placed[];

  constructor(system: StarSystem, body: Body, t: number) {
    this.system = system;
    this.body = body;
    this.time = t;
    const s = system.star.relativeTo(body, t);
    this.sunX = s.x;
    this.sunY = s.y;
    const others: Placed[] = [];
    for (const b of system.bodies) {
      if (b === system.star || b === body) continue;
      const p = b.relativeTo(body, t);
      others.push({ body: b, x: p.x, y: p.y });
    }
    this.others = others;
  }

  /**
   * The Sun as seen from point (x, y) in the body's space frame.
   *
   * A point at the body's centre (x = y = 0) ignores the body itself: that is "is this body in
   * another one's shadow?", used for a lunar eclipse.
   */
  sun(x: number, y: number): Sunlight {
    const star = this.system.star;
    let dx = this.sunX - x;
    let dy = this.sunY - y;
    const dist = Math.hypot(dx, dy) || 1;
    dx /= dist;
    dy /= dist;
    const angularRadius = Math.asin(Math.min(1, star.radius / dist));
    const r = Math.hypot(x, y);
    // Height above the local horizontal: the sine of the elevation is the "up" part of the direction.
    const elevation = r > 0 ? Math.asin(clamp1((x * dx + y * dy) / r)) : Math.PI / 2;
    if (this.body === star) return { dirX: dx, dirY: dy, elevation, angularRadius, visible: 1, eclipse: 0 };

    // The ground under the point: a disc towards the body's centre. Its edge is the horizon,
    // which dips below the horizontal as the point gets higher.
    let horizonVisible = 1;
    if (r > 0) {
      const own = Math.asin(Math.min(1, this.body.radius / r));
      horizonVisible = 1 - discCover(angularRadius, own, angleBetween(dx, dy, -x / r, -y / r));
    }

    // Every other body nearer than the Sun can pass in front of it.
    let eclipseVisible = 1;
    for (const o of this.others) {
      const ox = o.x - x;
      const oy = o.y - y;
      const d = Math.hypot(ox, oy);
      if (d >= dist || d <= o.body.radius) continue;
      const cover = discCover(angularRadius, Math.asin(o.body.radius / d), angleBetween(dx, dy, ox / d, oy / d));
      eclipseVisible *= 1 - cover;
    }
    return { dirX: dx, dirY: dy, elevation, angularRadius, visible: horizonVisible * eclipseVisible, eclipse: 1 - eclipseVisible };
  }

  /**
   * Height of another body above the horizontal at point (x, y) (rad), and its apparent
   * angular radius.
   */
  heightOf(o: Placed, x: number, y: number): { elevation: number; angularRadius: number } {
    const ox = o.x - x;
    const oy = o.y - y;
    const d = Math.hypot(ox, oy) || 1;
    const r = Math.hypot(x, y) || 1;
    return {
      elevation: Math.asin(clamp1((x * ox + y * oy) / (r * d))),
      angularRadius: Math.asin(Math.min(1, o.body.radius / d)),
    };
  }
}

/** The Sun as seen from point (x, y) in `body`'s space frame at universe time t (see SkyProbe.sun). */
export function sunlightAt(system: StarSystem, body: Body, x: number, y: number, t: number): Sunlight {
  return new SkyProbe(system, body, t).sun(x, y);
}

/** How a body looks from a point: its phase and whether it is itself in shadow. */
export interface BodyLook {
  /** Angle Sun – body – viewer (rad): 0 = full (lit face towards the viewer), π = new. */
  phaseAngle: number;
  /** Fraction of the disc that looks lit (0..1): (1 + cos phase) / 2. */
  litFraction: number;
  /** Fraction of the Sun that reaches the body (1, or less in a lunar eclipse). */
  sunlit: number;
  /** Unit vector from the body towards the Sun (any space frame). */
  sunX: number;
  sunY: number;
}

/**
 * How `target` looks from point (x, y) in `frame`'s space frame at time t: its phase from the
 * angle between the Sun and the viewer as seen from the target.
 */
export function bodyLook(system: StarSystem, target: Body, frame: Body, x: number, y: number, t: number): BodyLook {
  const sun = sunlightAt(system, target, 0, 0, t);
  const p = target.relativeTo(frame, t);
  // From the target towards the viewer.
  let vx = x - p.x;
  let vy = y - p.y;
  const vd = Math.hypot(vx, vy) || 1;
  vx /= vd;
  vy /= vd;
  const phaseAngle = angleBetween(sun.dirX, sun.dirY, vx, vy);
  return {
    phaseAngle,
    litFraction: (1 + Math.cos(phaseAngle)) / 2,
    sunlit: sun.visible,
    sunX: sun.dirX,
    sunY: sun.dirY,
  };
}
