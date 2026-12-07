// Every tunable number for the prototype lives here.
//
// One world unit is about one metre. The scale is "cheated" like the concept
// art: the rocket, trees and buildings are roughly real-sized, but the planet
// is tiny, so a trip to orbit takes under a minute and an orbit about 2.5.

/** Seed for the procedural world: the same seed always builds the same planet. */
export const WORLD_SEED = 7;

/** Samsung Galaxy S23 in portrait: 1080×2340 physical pixels, shown as 360×780 CSS pixels at 3× density. */
export const PHONE_WIDTH = 360;
export const PHONE_HEIGHT = 780;

/** Highest canvas pixel density we draw at. The S23 reports 3; 2 looks almost the same and is far cheaper. */
export const MAX_PIXEL_RATIO = 2;

// ---- Planet ----
export const PLANET_RADIUS = 2200;
/** Height where the sky turns black and air drag ends. */
export const ATMOSPHERE_HEIGHT = 380;
/** Gravity at the planet's base radius, in m/s². */
export const SURFACE_GRAVITY = 7;
/** Gravitational parameter G·M. Gravity at distance r is MU / r². */
export const MU = SURFACE_GRAVITY * PLANET_RADIUS * PLANET_RADIUS;
export const CIRCUMFERENCE = 2 * Math.PI * PLANET_RADIUS;

// ---- Air ----
export const AIR_SCALE_HEIGHT = 70;
/** Drag strength at sea level, chosen so a falling rocket tops out near 70 m/s. */
export const SEA_LEVEL_DRAG = SURFACE_GRAVITY / (70 * 70);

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
