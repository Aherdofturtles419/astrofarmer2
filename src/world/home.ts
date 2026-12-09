// The home system (the Sun, Earth and the Moon), ready to fly in: the bodies on their rails
// with Earth's terrain attached. Browser-free (simulation code, decision 0007).

import { HOME_BODIES, WORLD_SEED } from '../config';
import { Planet } from './planet';
import { StarSystem, type Body } from './system';

export interface HomeSystem {
  system: StarSystem;
  sun: Body;
  earth: Body;
  moon: Body;
  /** Earth's terrain, lakes and plants' ground (also earth.terrain). */
  planet: Planet;
}

/** Build the home system. Building Earth's terrain takes about a quarter of a second. */
export function buildHomeSystem(planet = new Planet(WORLD_SEED)): HomeSystem {
  const system = new StarSystem(HOME_BODIES);
  const earth = system.get('earth');
  earth.terrain = planet;
  return { system, sun: system.get('sun'), earth, moon: system.get('moon'), planet };
}
