// The ground of a body, as the physics sees it: a height for every arc position.
// Browser-free (simulation code, decision 0007).
//
// Arc position s is the distance along the surface at the base radius, measured clockwise
// from the top of the body in its surface frame (see arc.ts). Each body has its own.

/** What a body's ground looks like to the physics. Earth's is `Planet`; the Moon's is `MoonTerrain`. */
export interface Terrain {
  /** Highest and lowest heights above the base radius anywhere on the body. */
  readonly maxHeight: number;
  readonly minHeight: number;
  /** Height of the natural ground above the base radius at arc position s. */
  height(s: number): number;
  /** Height of whatever a vessel would stand on at s (the ground, plus a launch pad on Earth). */
  groundHeight(s: number): number;
  /** Outward-facing unit normal of the ground at s, in the surface frame. */
  normal(s: number): [number, number];
  /**
   * Height of what someone on foot stands on at s, if it differs from the natural ground: on
   * Earth, the launch pad's slab (but not the mount the rocket stands on: they walk past that).
   */
  floorHeight?(s: number): number;
  /** Height of the water surface above the base radius at s, if there is water there (a lake). */
  waterLevel?(s: number): number | null;
}

/**
 * Outward unit normal of a ground given by `height`, on a body of base radius `radius`
 * (surface frame), from the slope over ±1 m.
 */
export function slopeNormal(height: (s: number) => number, radius: number, s: number): [number, number] {
  const slope = (height(s + 1) - height(s - 1)) / 2;
  const phi = s / radius;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const k = (radius + height(s)) / radius;
  // Tangent pointing towards increasing s, then turned a quarter turn to point outwards.
  const tx = slope * sin + k * cos;
  const ty = slope * cos - k * sin;
  const len = Math.hypot(tx, ty);
  return [-ty / len, tx / len];
}

/** A perfectly smooth ball: height 0 everywhere. */
export class SmoothSphere implements Terrain {
  readonly maxHeight = 0;
  readonly minHeight = 0;
  private readonly radius: number;

  constructor(radius: number) {
    this.radius = radius;
  }

  height(): number {
    return 0;
  }

  groundHeight(): number {
    return 0;
  }

  normal(s: number): [number, number] {
    const phi = s / this.radius;
    return [Math.sin(phi), Math.cos(phi)];
  }
}
