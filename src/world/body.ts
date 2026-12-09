// One description per body (star, planet or moon), in the five groups of
// design/systems/planets-and-terrain.md: orbit, body, atmosphere, surface, life.
// Hand-made, real and generated bodies all use this one type, so code never cares
// where a body came from. The numbers for the home system are in src/config.ts
// (HOME_BODIES), copied from design/data/bodies.csv.
//
// Python comparison: an `interface` is like a typing.TypedDict or a frozen
// @dataclass with no methods; it only describes the shape of a plain object.

import type { ScatteringSettings } from './scattering';

/** Where the body goes round its parent: an ellipse worked out from universe time. */
export interface BodyOrbit {
  /** id of the body it goes round. */
  parent: string;
  /** Half the long axis of the ellipse (m). */
  semiMajorAxis: number;
  eccentricity: number;
  /**
   * World angle of the closest point (periapsis), anticlockwise from +x (rad). Every orbit is
   * travelled clockwise, the way Earth spins.
   */
  argPeriapsis: number;
  /** Mean anomaly at universe time 0: where along the ellipse the body starts (rad). */
  meanAnomalyAtEpoch: number;
}

/** Size, gravity and spin. */
export interface BodyShape {
  radius: number;
  /** Gravitational parameter G·M (m³/s²). Gravity at distance r is mu / r². */
  mu: number;
  /**
   * Seconds per turn. Positive turns clockwise on screen, the way rockets lean after launch
   * ("east"). 'locked' = tidally locked: one turn per orbit, the same face to the parent.
   * 0 = does not turn.
   */
  rotationPeriod: number | 'locked';
}

export interface BodyAtmosphere {
  /** How the air colours the sky and sunlight (design/data/atmospheres.csv). */
  scattering?: ScatteringSettings;
  /** Height above the base radius where the air ends (m). */
  height: number;
  /** Height over which the air thins by a factor of e (m). */
  scaleHeight: number;
  /** Speed at which a falling prototype rocket stops speeding up at sea level (m/s): sets the drag. */
  seaLevelTerminalSpeed: number;
}

export type TerrainStyle = 'earthlike' | 'cratered' | 'none';

export interface BodySurface {
  style: TerrainStyle;
  seed: number;
  /** The body's overall colour, for drawing it as a disc (on the map, or small in the sky). */
  color: string;
}

/** Plants, water and weather. Filled in later by the ecosystem; for now just on or off. */
export interface BodyLife {
  plants: boolean;
  water: boolean;
  weather: boolean;
}

export interface BodyDef {
  id: string;
  name: string;
  /** null for the star the system is built round. */
  orbit: BodyOrbit | null;
  body: BodyShape;
  atmosphere: BodyAtmosphere | null;
  surface: BodySurface;
  life: BodyLife | null;
}

/** Surface gravity at the base radius (m/s²). */
export function surfaceGravity(b: BodyDef): number {
  return b.body.mu / (b.body.radius * b.body.radius);
}

/** Seconds per orbit round the parent (Infinity for a body with no orbit). */
export function orbitalPeriod(b: BodyDef, parent: BodyDef | undefined): number {
  if (!b.orbit || !parent) return Infinity;
  const a = b.orbit.semiMajorAxis;
  return 2 * Math.PI * Math.sqrt((a * a * a) / parent.body.mu);
}
