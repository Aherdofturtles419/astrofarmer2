// Sky and sunlight colours from light scattering, worked out once into a small table
// (design/systems/climate-and-weather.md, "Sky and sunset colours"; the spike in
// design/spikes/sky-colour-table.md).
//
// Browser-free: plain arrays of numbers. Building the table takes a few tens of milliseconds;
// each frame then only looks colours up.
//
// The physics, in short. Sunlight crossing the air is scattered by the air molecules
// (Rayleigh: blue far more than red, which is why the sky is blue) and by haze (Mie: all
// colours alike, mostly forwards), and a little absorbed by ozone. Low sunlight crosses much
// more air, so it loses its blue and arrives orange or red: the sunset. To find the colour of
// the sky at one point we walk along the line of sight in small steps; at each step we add the
// sunlight scattered towards us, dimmed by the air it crossed on the way in and on the way out.
//
// Two choices fit it to this game:
// - **Real size for the colours.** The game's Earth is 30 km round with 3 km of air, which
//   would give pale, washed-out sunsets (the light only crosses a little air). The colours are
//   worked out as for a real-size planet (data/atmospheres.csv), and the game's air height
//   is mapped onto it: the top of the game's air is ~66 km up in the colour model.
// - **What "the sky colour" means in a side view.** The screen shows the air around the
//   planet from the side. Each point of sky is drawn as what you would see looking
//   horizontally into the screen from there, which is always at right angles to the Sun
//   (everything is in the plane of the screen). Near the ground that view crosses a lot of air
//   (pale, like the horizon), higher up less (deep blue), then black.
//
// The result is calibrated once so that noon at the ground is the concept art's colour; the
// changes with height and with the Sun's angle are left to the physics.
//
// Python comparison: the tables are flat Float32Arrays, like a numpy array of shape
// (heights, angles, 3) flattened; `index * 3 + channel` finds a value.

import { clamp, type RGB } from '../math/util';
import { LIGHT } from '../config';
import type { AirColours } from './light';

/** Scattering settings for one atmosphere (data/atmospheres.csv). */
export interface ScatteringSettings {
  /** Planet radius and air depth of the colour model (m): real size, not the game's. */
  modelRadius: number;
  modelTop: number;
  /** Height in the colour model (m) that the top of the game's air maps to. */
  gameTopAt: number;
  /** Rayleigh (molecules) scattering per metre at the ground, for red, green and blue, and its scale height (m). */
  rayleigh: RGB;
  rayleighScale: number;
  /** Mie (haze) scattering per metre at the ground, its scale height (m) and how forward it scatters (0..1). */
  mie: number;
  mieScale: number;
  mieG: number;
  /** Ozone absorption per metre at its peak, the peak's height and half-width (m). */
  ozone: RGB;
  ozonePeak: number;
  ozoneWidth: number;
  /** The sky's colour at the ground at noon (0..255): the calibration. */
  noonColour: RGB;
}

/** Heights in the table, from the ground (0) to the top of the air (1). */
const NF = 48;
/** Sun angles in the table: from ANGLE_MIN to straight up, measured from the geometric horizon. */
const NA = 128;
const ANGLE_MIN = -0.45;
const ANGLE_MAX = Math.PI / 2;
/** Steps along the line of sight, and towards the Sun from each step. */
const VIEW_STEPS = 16;
const SUN_STEPS = 8;
/** Display gamma (screens show values to the power 2.2). */
const GAMMA = 1 / 2.2;

/**
 * The colour table for one atmosphere. Answers AirColours (sunlight and skylight on things)
 * and, for the sky itself, the colour and opacity of each point of air.
 */
export class SkyTable implements AirColours {
  /** Sky colour (0..1, ready to show) at [height index][angle index]. */
  readonly sky = new Float32Array(NF * NA * 3);
  /** Sunlight after crossing the air (1 = noon at the ground), same layout. */
  readonly sun = new Float32Array(NF * NA * 3);
  /** Light from the whole sky on something facing up (1 = noon at the ground), by angle only. */
  readonly skyGlow = new Float32Array(NA * 3);
  /** How long building the table took (ms), for the spike notes. */
  readonly buildMs: number;
  private readonly settings: ScatteringSettings;
  /** The game body's radius and air height, for the horizon dip. */
  private readonly radius: number;
  private readonly airHeight: number;

  constructor(settings: ScatteringSettings, radius: number, airHeight: number) {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.settings = settings;
    this.radius = radius;
    this.airHeight = airHeight;
    this.build();
    this.buildMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
  }

  // ---- Looking colours up ----

  /**
   * The sun angle the table is indexed by: the Sun's height above the *geometric* horizon
   * (the elevation plus how far the horizon dips below the horizontal at this height). Then a
   * rocket at the top of the air, which sees the Sun after it has set below the ground, gets
   * the colours of the top of the real air at the same moment, not of the night.
   */
  private angleIndex(f: number, e: number): number {
    const dip = Math.acos(this.radius / (this.radius + f * this.airHeight));
    return clamp(((e + dip - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * (NA - 1), 0, NA - 1);
  }

  /** Bilinear lookup in a height × angle table into `out`. */
  private lookup(table: Float32Array, f: number, e: number, out: number[]): number[] {
    const fi = clamp(f, 0, 1) * (NF - 1);
    const ai = this.angleIndex(clamp(f, 0, 1), e);
    const f0 = Math.min(NF - 2, Math.floor(fi));
    const a0 = Math.min(NA - 2, Math.floor(ai));
    const tf = fi - f0;
    const ta = ai - a0;
    for (let c = 0; c < 3; c++) {
      const i00 = (f0 * NA + a0) * 3 + c;
      const i10 = i00 + NA * 3;
      const v0 = table[i00] + (table[i00 + 3] - table[i00]) * ta;
      const v1 = table[i10] + (table[i10 + 3] - table[i10]) * ta;
      out[c] = v0 + (v1 - v0) * tf;
    }
    return out;
  }

  /** The colour of the air at height fraction f with the Sun at elevation e (0..1, ready to show). */
  skyColour(f: number, e: number, out: number[] = [0, 0, 0]): number[] {
    return this.lookup(this.sky, f, e, out);
  }

  sunlight(f: number, e: number): RGB {
    const out = this.lookup(this.sun, f, e, [0, 0, 0]);
    return [out[0], out[1], out[2]];
  }

  skylight(f: number, e: number): RGB {
    const ai = this.angleIndex(clamp(f, 0, 1), e);
    const a0 = Math.min(NA - 2, Math.floor(ai));
    const t = ai - a0;
    const g = this.skyGlow;
    // Thinner air above gives less skylight; at the top of the air, none.
    const k = (1 - clamp(f, 0, 1)) * LIGHT.skyShare;
    const at = (c: number): number => k * (g[a0 * 3 + c] + (g[a0 * 3 + 3 + c] - g[a0 * 3 + c]) * t);
    return [at(0), at(1), at(2)];
  }

  /** Inputs for drawing the sky fast, pixel by pixel (see render/skyView.ts). */
  get layout(): { nf: number; na: number; angleMin: number; angleMax: number; radius: number; airHeight: number } {
    return { nf: NF, na: NA, angleMin: ANGLE_MIN, angleMax: ANGLE_MAX, radius: this.radius, airHeight: this.airHeight };
  }

  // ---- Building the table ----

  private build(): void {
    const s = this.settings;
    const R = s.modelRadius;
    const top = s.modelTop;
    const rad: number[][] = [];
    const trans: number[][] = [];
    for (let fi = 0; fi < NF; fi++) {
      const f = fi / (NF - 1);
      const h = Math.min(top - 1, f * s.gameTopAt);
      // The horizon dips below the horizontal by this much at this height in the model.
      const modelDip = Math.acos(R / (R + h));
      for (let ai = 0; ai < NA; ai++) {
        const a = ANGLE_MIN + ((ANGLE_MAX - ANGLE_MIN) * ai) / (NA - 1);
        // The same height above the geometric horizon as in the game: e_model = a − dip_model.
        const e = a - modelDip;
        rad.push(this.radiance(h, e));
        trans.push(this.transmittance(R + h, Math.cos(e), Math.sin(e)));
      }
    }
    // Calibration: noon at the ground (the last angle, Sun straight up) becomes the concept
    // art's colour after tone mapping, channel by channel.
    const noon = rad[NA - 1];
    const target = s.noonColour.map((v) => Math.min(250, v) / 255);
    const scale = target.map((t, c) => -Math.log(1 - Math.pow(t, 1 / GAMMA)) / noon[c]);
    const noonSun = trans[NA - 1];
    for (let i = 0; i < NF * NA; i++) {
      for (let c = 0; c < 3; c++) {
        this.sky[i * 3 + c] = Math.pow(1 - Math.exp(-rad[i][c] * scale[c]), GAMMA);
        this.sun[i * 3 + c] = trans[i][c] / noonSun[c];
      }
    }
    // Skylight on the ground: the sky's light over a few heights of the dome, relative to noon.
    const dome = [0.15, 0.35, 0.55].map((f) => Math.round(f * (NF - 1)));
    const sum = (ai: number, c: number): number => dome.reduce((acc, fi) => acc + rad[fi * NA + ai][c], 0);
    for (let ai = 0; ai < NA; ai++) {
      for (let c = 0; c < 3; c++) this.skyGlow[ai * 3 + c] = sum(ai, c) / sum(NA - 1, c);
    }
  }

  /** Air density factors at height h: [molecules, haze, ozone]. */
  private density(h: number): [number, number, number] {
    const s = this.settings;
    return [
      Math.exp(-h / s.rayleighScale),
      Math.exp(-h / s.mieScale),
      Math.max(0, 1 - Math.abs(h - s.ozonePeak) / s.ozoneWidth),
    ];
  }

  /** Light lost per metre (scattered or absorbed) for each colour, at height h. */
  private extinction(h: number, out: number[]): number[] {
    const s = this.settings;
    const [dr, dm, dz] = this.density(h);
    for (let c = 0; c < 3; c++) out[c] = s.rayleigh[c] * dr + s.mie * 1.11 * dm + s.ozone[c] * dz;
    return out;
  }

  /**
   * Fraction of sunlight that reaches a point at distance r from the centre, for each colour,
   * with the Sun along (dx, dy) where dy is "up" there: worked in the plane through the centre,
   * the point and the Sun, with the point at (0, r). 0 if the planet is in the way.
   */
  private transmittance(r: number, dx: number, dy: number): number[] {
    const s = this.settings;
    const R = s.modelRadius;
    const top = R + s.modelTop;
    // Distance along (dx, dy) from (0, r) to a sphere of radius q: solve |p + t·d|² = q².
    const b = r * dy;
    const c = r * r;
    const ground = b * b - (c - R * R);
    if (ground > 0 && -b - Math.sqrt(ground) > 0) return [0, 0, 0];
    const len = -b + Math.sqrt(Math.max(0, b * b - (c - top * top)));
    const ds = len / SUN_STEPS;
    const tau = [0, 0, 0];
    const ex = [0, 0, 0];
    for (let i = 0; i < SUN_STEPS; i++) {
      const t = (i + 0.5) * ds;
      const h = Math.hypot(dx * t, r + dy * t) - R;
      this.extinction(h, ex);
      for (let k = 0; k < 3; k++) tau[k] += ex[k] * ds;
    }
    return tau.map((v) => Math.exp(-v));
  }

  /**
   * Light reaching the eye from the air, looking horizontally at right angles to the Sun from
   * height h with the Sun at elevation e (in the model). Not yet calibrated.
   */
  private radiance(h: number, e: number): number[] {
    const st = this.settings;
    const R = st.modelRadius;
    const top = R + st.modelTop;
    const r0 = R + h;
    // The line of sight leaves the air after this distance (it starts level, so it only rises).
    const len = Math.sqrt(top * top - r0 * r0);
    const ds = len / VIEW_STEPS;
    // Scattering towards the eye at 90° from the Sun: the phase functions at cos θ = 0.
    const phaseR = 3 / (16 * Math.PI);
    const g = st.mieG;
    const phaseM = (3 / (8 * Math.PI)) * (1 - g * g) / ((2 + g * g) * Math.pow(1 + g * g, 1.5));
    const out = [0, 0, 0];
    const view = [0, 0, 0];
    const ex = [0, 0, 0];
    const sinE = Math.sin(e);
    for (let i = 0; i < VIEW_STEPS; i++) {
      const t = (i + 0.5) * ds;
      // The step's distance from the centre; its own "up" is tilted from the start's by angle β.
      const r = Math.hypot(r0, t);
      const hq = r - R;
      const [dr, dm] = this.density(hq);
      this.extinction(hq, ex);
      for (let k = 0; k < 3; k++) view[k] += ex[k] * ds * 0.5;
      // The line of sight runs across (sideways to) the Sun, so moving along it tilts the local
      // up away from the Sun's plane: the Sun's height above this step's horizon drops by cos β.
      const cosB = r0 / r;
      const sunUp = sinE * cosB;
      const sunAcross = Math.sqrt(Math.max(0, 1 - sunUp * sunUp));
      const tr = this.transmittance(r, sunAcross, sunUp);
      for (let k = 0; k < 3; k++) {
        out[k] += ds * (st.rayleigh[k] * dr * phaseR + st.mie * dm * phaseM) * tr[k] * Math.exp(-view[k]);
        view[k] += ex[k] * ds * 0.5;
      }
    }
    return out;
  }
}
