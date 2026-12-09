// Every tunable number for the prototype lives here.
//
// One world unit is one metre. The scale is "cheated": the rocket, trees and
// buildings are real-sized, but Earth is only 30 km in radius, so the climb to
// orbit takes about a minute and a low orbit about 8 minutes
// (design/foundations/scale-and-units.md).

import type { BodyDef } from './world/body';

/** Seed for the procedural world: the same seed always builds the same planet. */
export const WORLD_SEED = 7;

/** Samsung Galaxy S23 in portrait: 1080×2340 physical pixels, shown as 360×780 CSS pixels at 3× density. */
export const PHONE_WIDTH = 360;
export const PHONE_HEIGHT = 780;

/** Highest canvas pixel density we draw at. The S23 reports 3; 2 looks almost the same and is far cheaper. */
export const MAX_PIXEL_RATIO = 2;

// ---- The home system (design/data/bodies.csv) ----
// Where Earth and the Moon start on their orbits (the angles) is chosen in milestone 1
// step 4, so a new game opens at sunrise with the Moon up; 0 for now.

export const SUN: BodyDef = {
  id: 'sun',
  name: 'Sun',
  orbit: null,
  body: { radius: 213_000, mu: 5.27e12, rotationPeriod: 0 },
  atmosphere: null,
  surface: { style: 'none', seed: 0 },
  life: null,
};

export const EARTH: BodyDef = {
  id: 'earth',
  name: 'Earth',
  orbit: { parent: 'sun', semiMajorAxis: 5_000_000, eccentricity: 0.017, argPeriapsis: 0, meanAnomalyAtEpoch: 0 },
  body: { radius: 30_000, mu: 6.3e9, rotationPeriod: 3600 },
  // Tuned so the climb to orbit takes about a minute (milestone 1 step 1).
  atmosphere: { height: 3000, scaleHeight: 550, seaLevelTerminalSpeed: 160 },
  surface: { style: 'earthlike', seed: WORLD_SEED },
  life: { plants: true, water: true, weather: true },
};

export const MOON: BodyDef = {
  id: 'moon',
  name: 'Moon',
  orbit: { parent: 'earth', semiMajorAxis: 221_800, eccentricity: 0.055, argPeriapsis: 0, meanAnomalyAtEpoch: 0 },
  body: { radius: 8181, mu: 7.737e7, rotationPeriod: 'locked' },
  atmosphere: null,
  surface: { style: 'cratered', seed: 1969 },
  life: null,
};

export const HOME_BODIES: readonly BodyDef[] = [SUN, EARTH, MOON];

// ---- Earth, as plain numbers for the code that only knows one planet ----
const EARTH_AIR = EARTH.atmosphere!;
export const PLANET_RADIUS = EARTH.body.radius;
/** Height where the sky turns black and air drag ends. */
export const ATMOSPHERE_HEIGHT = EARTH_AIR.height;
/** Gravitational parameter G·M. Gravity at distance r is MU / r². */
export const MU = EARTH.body.mu;
/** Gravity at the planet's base radius, in m/s² (7). */
export const SURFACE_GRAVITY = MU / (PLANET_RADIUS * PLANET_RADIUS);
export const CIRCUMFERENCE = 2 * Math.PI * PLANET_RADIUS;

// ---- Air ----
export const AIR_SCALE_HEIGHT = EARTH_AIR.scaleHeight;
/** Drag strength at sea level, chosen so a falling rocket tops out at the body's terminal speed. */
export const SEA_LEVEL_DRAG = SURFACE_GRAVITY / EARTH_AIR.seaLevelTerminalSpeed ** 2;

// ---- Rocket ----
export const THRUST_TO_WEIGHT = 2;
export const MAX_THRUST_ACCEL = THRUST_TO_WEIGHT * SURFACE_GRAVITY;
/** From the fin tips to the top of the escape tower. */
export const ROCKET_HEIGHT = 105;
/** Centre of mass, measured up from the fin tips. */
export const ROCKET_COM = 38;
/** Moment of inertia divided by mass (m²). Bigger = slower to start and stop spinning. */
export const ROCKET_INERTIA = 1100;
/** Spin acceleration while a rotate control is held (rad/s²). */
export const TURN_ACCEL = 3;
export const MAX_TURN_RATE = 1.2;
/** How quickly the autopilot stops the spin once rotate controls are released (per second). */
export const SAS_DAMPING = 5;
/** Throttle change per second while a throttle key is held. */
export const KEY_THROTTLE_RATE = 0.8;

// ---- Ground contact ----
/** Landing faster than this on the fins explodes the rocket (m/s). */
export const CRASH_SPEED_LEGS = 11;
/** Any other part of the rocket hitting the ground faster than this explodes it. */
export const CRASH_SPEED_BODY = 3;
export const GROUND_FRICTION = 0.9;
export const GROUND_BOUNCE = 0.05;
/** Seconds after an explosion before the rocket is back on the pad. */
export const RESET_DELAY = 3;

/** Fixed physics step: the simulation runs at 120 steps per second whatever the frame rate. */
export const PHYSICS_DT = 1 / 120;

// ---- Creative-mode time tools (design/data/time-warp.csv) ----
/** On-rails warp speeds: only while coasting on rails or landed. */
export const RAILS_WARP_LEVELS: readonly number[] = [1, 5, 10, 50, 100, 1000];
/** Physics warp speeds: while under power or in the air (2–4 physics steps per real step). */
export const PHYSICS_WARP_LEVELS: readonly number[] = [1, 2, 3, 4];
/** Time skip presets in seconds: +10 min, +1 h, +6 h, +1 day. */
export const SKIP_PRESETS: readonly number[] = [600, 3600, 21600, 86400];
/** While warping on rails, the path is checked this often (s) for dipping into the air. */
export const RAILS_CHECK_STEP = 2;

// ---- Earth's terrain (design/data/terrain.csv, placeholders to tune) ----
/** Broad rolling land on top of the prototype's hills: about this many metres per rise. */
export const RELIEF_FEATURE = 7000;
/** Height of the broad rolling land, up or down from sea level (m). */
export const RELIEF_HEIGHT = 160;
/** The broad land is flat within this distance of the launch site, then rises over RELIEF_FADE. */
export const RELIEF_FLAT_RADIUS = 2500;
export const RELIEF_FADE = 4000;
/** Most lakes on Earth, and the least distance between two of them (m). */
export const LAKE_COUNT = 60;
export const LAKE_SPACING = 750;

// ---- Launch site (hand-made; positions are arc lengths along the surface from the top of the planet) ----
export const PAD_S = -40;
export const VAB_S = -330;
export const SITE_CENTER_S = -190;
export const SITE_HALF_WIDTH = 270;
/** No trees between these arc positions (the concept art had 105 on the right; 42 puts a forest edge in the first view). */
export const TREE_GAP: readonly [number, number] = [-490, 42];
/** No grass blades between these arc positions (roads and concrete). */
export const NO_GRASS: readonly [number, number] = [-452, 24];
/** The rocket stands on the pad's mount, this high above the ground. */
export const PAD_MOUNT_TOP = 10;
export const PAD_MOUNT_HALF = 22;
export const PAD_SLAB_TOP = 3.2;
export const PAD_SLAB_HALF = 64;
