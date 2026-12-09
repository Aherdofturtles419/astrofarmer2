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

/**
 * Seen from near a surface, other bodies are drawn on the sky backdrop at their real apparent
 * size times this many CSS pixels per radian: the Moon (4.9° across from Earth) comes out about
 * 22 px wide, Earth from the Moon about 80 px.
 */
export const SKY_SCALE = 300;

/** Highest canvas pixel density we draw at. The S23 reports 3; 2 looks almost the same and is far cheaper. */
export const MAX_PIXEL_RATIO = 2;

// ---- The home system (design/data/bodies.csv) ----
// Every orbit goes clockwise, the way Earth spins ("east"). Where Earth and the Moon start
// (arg_periapsis_rad, mean_anomaly_at_epoch_rad) is chosen so a new game opens at sunrise at
// the launch site, with the Moon high in the western sky:
// - Earth starts at its closest point to the Sun (mean anomaly 0, like a game starting on
//   1 January), placed so the Sun is 0.08 rad (4.6°) above the launch site's eastern horizon.
// - The Moon starts at its closest point to Earth, 0.35 rad (20°) west of straight up.
/** The Sun's height above the launch site's eastern horizon at universe time 0 (rad). */
const START_SUN_HEIGHT = 0.08;
/** The Moon's direction at universe time 0, measured from straight up above the launch site, westward (rad). */
const START_MOON_WEST = 0.35;

export const SUN: BodyDef = {
  id: 'sun',
  name: 'Sun',
  orbit: null,
  body: { radius: 213_000, mu: 5.27e12, rotationPeriod: 0 },
  atmosphere: null,
  surface: { style: 'none', seed: 0, color: '#fff1c2' },
  life: null,
};

export const EARTH: BodyDef = {
  id: 'earth',
  name: 'Earth',
  // The Sun is seen from Earth in the direction opposite Earth's place on its orbit.
  orbit: { parent: 'sun', semiMajorAxis: 5_000_000, eccentricity: 0.017, argPeriapsis: Math.PI + START_SUN_HEIGHT, meanAnomalyAtEpoch: 0 },
  body: { radius: 30_000, mu: 6.3e9, rotationPeriod: 3600 },
  // Tuned so the climb to orbit takes about a minute (milestone 1 step 1). The sky's colours
  // are worked out as for real Earth air (design/data/atmospheres.csv; world/scattering.ts).
  atmosphere: {
    height: 3000,
    scaleHeight: 550,
    seaLevelTerminalSpeed: 160,
    scattering: {
      modelRadius: 6_371_000,
      modelTop: 80_000,
      gameTopAt: 66_000,
      rayleigh: [5.802e-6, 13.558e-6, 33.1e-6],
      rayleighScale: 8000,
      mie: 3e-6,
      mieScale: 1200,
      mieG: 0.8,
      ozone: [0.65e-6, 1.881e-6, 0.085e-6],
      ozonePeak: 25_000,
      ozoneWidth: 15_000,
      noonColour: [198, 232, 255],
    },
  },
  surface: { style: 'earthlike', seed: WORLD_SEED, color: '#4c8f46' },
  life: { plants: true, water: true, weather: true },
};

export const MOON: BodyDef = {
  id: 'moon',
  name: 'Moon',
  orbit: { parent: 'earth', semiMajorAxis: 221_800, eccentricity: 0.055, argPeriapsis: Math.PI / 2 + START_MOON_WEST, meanAnomalyAtEpoch: 0 },
  body: { radius: 8181, mu: 7.737e7, rotationPeriod: 'locked' },
  atmosphere: null,
  surface: { style: 'cratered', seed: 1969, color: '#a3a29e' },
  life: null,
};

export const HOME_BODIES: readonly BodyDef[] = [SUN, EARTH, MOON];

// ---- Earth, as plain numbers for the code that only draws Earth (ground, plants, clouds, sky) ----
// The physics works on any body through world/system.ts (Body) instead.
const EARTH_AIR = EARTH.atmosphere!;
export const PLANET_RADIUS = EARTH.body.radius;
/** Height where the sky turns black and air drag ends. */
export const ATMOSPHERE_HEIGHT = EARTH_AIR.height;
/** Gravitational parameter G·M. Gravity at distance r is MU / r². */
export const MU = EARTH.body.mu;
/** Gravity at the planet's base radius, in m/s² (7). */
export const SURFACE_GRAVITY = MU / (PLANET_RADIUS * PLANET_RADIUS);
export const CIRCUMFERENCE = 2 * Math.PI * PLANET_RADIUS;

// ---- Vessels (milestone 1 step 9: numbers from the parts, design/data/parts.csv) ----
/**
 * Creative mode's infinite fuel and power switch (design/systems/orbits-and-flight.md). Off by
 * default; debug.infiniteFuel() turns it on. Saved with the creative settings from step 13.
 */
export const INFINITE_FUEL_AND_POWER = false;
/**
 * Air drag on a vessel grows with its drag area per kilogram (src/vessel/assembly.ts). The
 * body's terminal speed in design/data/atmospheres.csv (160 m/s on Earth) is for a vessel with
 * this much area per kilogram: the prototype design, full, at launch.
 */
export const DRAG_REF_AREA_PER_KG = 4.9e-5;
/** Speed at which a firing decoupler pushes the two pieces apart (m/s), shared by their masses. */
export const DECOUPLE_SPEED = 1.5;
/** A pointed part on top (nose cone, capsule) cuts the frontal area the air pushes on to this share. */
export const DRAG_NOSE_FACTOR = 0.5;
/**
 * Turning (milestone 1 step 11): the torque comes from parts (reaction wheels, fins, gimbaled
 * engines); these only shape how the controls use it. Fastest spin the rotate buttons or SAS ask
 * for (rad/s).
 */
export const MAX_TURN_RATE = 1.2;
/** How quickly the controls try to reach the spin rate they want (s): smaller is snappier. */
export const CONTROL_TAU = 0.1;
/** SAS brakes using this share of the vessel's turning force, keeping the rest in hand, so it stops on target. */
export const SAS_BRAKE = 0.6;
/** Close to its target, SAS asks for this spin rate per radian left to turn (1/s). */
export const SAS_GAIN = 2;
/** Air density at sea level (kg/m³) where the body's air has relative density 1: for the push on fins. */
export const SEA_LEVEL_DENSITY = 1.2;
/** How often a vessel with solar panels looks where the Sun is (s of universe time). */
export const SUN_CHECK_INTERVAL = 0.5;
/** Throttle change per second while a throttle key is held. */
export const KEY_THROTTLE_RATE = 0.8;

// ---- Ground contact ----
export const GROUND_FRICTION = 0.9;
export const GROUND_BOUNCE = 0.05;
/**
 * Water (milestone 1 step 12): a lake's surface holds a vessel up like ground (floating counts as
 * landed), but gives: parts survive hitting it this many times faster than their crash speed.
 */
export const WATER_CRASH_FACTOR = 2;
/** Water drags much less than ground on a vessel sliding across it. */
export const WATER_FRICTION = 0.3;
/** A parachute takes this long to open fully (s); it tears if opened faster than its tear speed. */
export const CHUTE_OPEN_TIME = 2;
/** Open parachutes swing the vessel to hang below them, turning it at most this fast (rad/s²). */
export const CHUTE_MAX_SPIN_ACCEL = 3;
/** Seconds after an explosion before the rocket is back on the pad. */
export const RESET_DELAY = 3;

/**
 * On a body with no air, a coasting vessel goes on rails this far above the body's tallest
 * ground (m): clear of the rocket's own height (design/data/simulation.csv).
 */
export const RAILS_CLEARANCE = 150;

/**
 * On a body with no air, the speed readouts and the direction-of-travel ring are measured
 * against the ground below this height, as a fraction of the body's radius (on the Moon about
 * 1.2 km), and against the stars above it. On bodies with air the switch is the top of the air.
 */
export const AIRLESS_SURFACE_SPEEDS = 0.15;

/**
 * Vessels within this distance of the active vessel get step-by-step physics too (m); flying
 * vessels further away finish their flight at once (design/data/simulation.csv).
 */
export const PHYSICS_BUBBLE = 2500;
/** Hold the STAGE button this long to fire the next stage (s; design/data/simulation.csv). */
export const STAGE_HOLD_TIME = 0.5;
/** A vessel standing this close to the middle of the pad (m) is on the pad: a new rollout recovers it. */
export const PAD_RANGE = 40;
/** A vessel flying unwatched shuts its engines down after this much universe time (s). */
export const BACKGROUND_FLIGHT_LIMIT = 600;
/** An unwatched flight is followed for at most this long (s); a flight that still hasn't ended stops there. */
export const BACKGROUND_FLIGHT_MAX = 7200;
/** Autosave this often while playing (s; autosave_interval in design/data/simulation.csv). */
export const AUTOSAVE_INTERVAL = 30;
/**
 * A gap this long between two frames (s) is time away (a hidden tab, a phone screen off, a
 * computer asleep): catch-up runs for it (away_gap in design/data/simulation.csv).
 */
export const AWAY_GAP = 2;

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

// ---- The map and the predicted path (design/data/map.csv) ----
/** How many sphere-of-influence patches the predicted path shows ahead. */
export const MAX_PATCHES = 3;
/** A body's ghost appears when the path passes within this many of its sphere-of-influence radii of its orbital path. */
export const GHOST_NEAR_ORBIT = 2;
/** A maneuver node's burn is done when less than this is left to burn (m/s). */
export const NODE_DONE = 0.5;
/** Dragging a node's handle 40 px out changes its Δv this fast (m/s per second); the rate grows with the square of the pull, up to 9×. */
export const NODE_DV_RATE = 4;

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

// ---- The astronaut (design/data/astronaut.csv, design/data/sizes.csv; placeholders to tune) ----
export const ASTRONAUT = {
  /** Height (m). */
  height: 1.8,
  /** Walking and running speed along the ground (m/s). */
  walkSpeed: 3,
  runSpeed: 6,
  /** Upward speed of a jump (m/s): the same push on every body. */
  jumpSpeed: 3.7,
  /** Steepest ground the astronaut can stand on (rad, 40°): steeper and they slide back. */
  maxSlope: (40 * Math.PI) / 180,
  /** Speeding up, braking and turning are limited to this many times the local gravity. */
  grip: 1,
  /** A landed vessel can be boarded from this far beyond its widest part (m, along the ground). */
  boardReach: 3,
  /** Where a new astronaut appears: this far from the VAB's middle towards the pad (m), in front of the building. */
  spawnFromVab: 40,
  /** The ENTER VAB button shows within this distance of the VAB's middle (m): in front of the building. */
  vabReach: 64,
  /** Water at least this deep stops the astronaut at the shore (m): the shallow edge of a lake doesn't. */
  deepWater: 0.4,
} as const;
/** On foot, the screen shows this many metres top to bottom (before the player zooms): the astronaut about 45 px tall. */
export const WALK_VIEW = 32;
/**
 * Flight auto-zoom (ui-mobile.md, "Camera"): the screen shows this many seconds of travel at the
 * vessel's speed over the ground, on top of what its height above the ground needs, so the view
 * eases out as it speeds up and back in as it slows to land.
 */
export const CAMERA_SPEED_VIEW = 2;
/**
 * A new game opens on a wide shot of the launch site, VAB and pad together, held this long (s),
 * then eases in to the astronaut over CAMERA_INTRO_EASE seconds (any walk or pinch ends it at once).
 */
export const CAMERA_INTRO_HOLD = 2.5;
export const CAMERA_INTRO_EASE = 2.5;
/** On foot, a walk button pressed again within this many seconds of the last press runs (s). */
export const RUN_DOUBLE_TAP = 0.35;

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

// ---- The Moon's surface (milestone 1 step 6; design/data/terrain.csv) ----
export const MOON_TERRAIN = {
  /** Share of the circumference under flat dark maria. */
  mariaShare: 0.3,
  /**
   * The maria lie at the base radius, so altitudes on the Moon read from the mare plains (its
   * "sea level"); the highlands rise this far above them on average (m).
   */
  highlandLevel: 120,
  /** Width of the soft edge where a mare meets the highlands (m). */
  mariaEdge: 900,
  /** The tallest ground anywhere (m): mountains and rims are squeezed softly to stay under it. */
  mountainHeightMax: 600,
  /** Highland rolling ground (m) and the mountain ranges on top of it (m). */
  highlandRelief: 110,
  mountainRelief: 650,
  craterDiameterMin: 5,
  craterDiameterMax: 2000,
  /** Craters at or above this size are shallow, with flat floors (and central peaks from 800 m). */
  craterLargeFrom: 500,
  craterDepthRatioSmall: 0.2,
  craterDepthRatioLarge: 0.1,
  /**
   * How crowded the craters are: each doubling of size covers this share of the circumference
   * in the highlands (so there are twice as many of each size as of the one twice as big, along
   * a line: the power law), and this share in the maria, where only small ones are.
   */
  craterCoverHighlands: 0.5,
  craterCoverMaria: 0.14,
  /** The maria are younger: only craters up to this size (m), plus a few big young ones. */
  mariaCraterMax: 150,
  /** Depth of the dust layer (m), and the colours from terrain.csv. */
  regolithDepth: 5,
  colorHighlands: '#a3a29e',
  colorMaria: '#6b6b69',
  colorBedrock: '#4a4a48',
} as const;

// ---- Light (milestone 1 step 7; design/data/light.csv) ----
// Light is a colour multiplier: [1, 1, 1] is noon on Earth, the colours the concept art paints.
export const LIGHT = {
  /** Share of noon light that comes straight from the Sun; the rest is light from the blue sky. */
  directShare: 0.75,
  skyShare: 0.25,
  /**
   * Above this Sun angle (rad, about 3°) things get the full direct light. The air already dims
   * and reddens low sunlight (the scattering table), so this only softens the last moments of
   * sunset; with the simple colours it would need to be larger (about 0.25).
   */
  fullDayAngle: 0.05,
  /** The dim blue night light everywhere, so night stays playable. */
  night: [0.16, 0.19, 0.34] as const,
  /** Added by a full Moon overhead as seen from Earth (scaled by how much is lit, and how big it looks). */
  moonlight: [0.11, 0.13, 0.17] as const,
  /** The Moon's apparent half-width from Earth's surface (rad): the size the moonlight above is for. */
  moonAngularRadius: 0.0427,
  /** Earth seen from the Moon looks ~11× bigger in area than the Moon from Earth; its light is capped at this many full Moons. */
  moonlightMax: 2.5,
} as const;
