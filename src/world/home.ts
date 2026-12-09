// The home system (the Sun, Earth and the Moon), ready to fly in: the bodies on their rails
// with Earth's terrain attached. Browser-free (simulation code, decision 0007).

import { HOME_BODIES, WORLD_SEED } from '../config';
import { MoonTerrain } from './moonTerrain';
import { Planet } from './planet';
import { StarSystem, type Body } from './system';

export interface HomeSystem {
  system: StarSystem;
  sun: Body;
  earth: Body;
  moon: Body;
  /** Earth's terrain, lakes and plants' ground (also earth.terrain). */
  planet: Planet;
  /** The Moon's craters, maria and mountains (also moon.terrain). */
  moonTerrain: MoonTerrain;
}

let moonCache: MoonTerrain | null = null;

/**
 * Build the home system. Building Earth's terrain takes about a quarter of a second; the Moon's
 * is built once and shared (it never changes: a fixed seed, nothing on it moves).
 */
export function buildHomeSystem(planet = new Planet(WORLD_SEED)): HomeSystem {
  const system = new StarSystem(HOME_BODIES);
  const earth = system.get('earth');
  earth.terrain = planet;
  const moon = system.get('moon');
  moonCache ??= new MoonTerrain(moon.radius, moon.def.surface.seed);
  moon.terrain = moonCache;
  return { system, sun: system.get('sun'), earth, moon, planet, moonTerrain: moonCache };
}
