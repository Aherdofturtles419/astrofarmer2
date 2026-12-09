// The Moon's ground, close up (systems/planets-and-terrain.md, "The Moon's surface").
//
// Like Earth's ground (ground.ts) but bare: the outline of the craters, maria and mountains,
// a layer of grey dust on top (light on the highlands, dark on the maria), broken rock under
// it, then bedrock fading to near-black. No plants, water or weather.

import { MOON_TERRAIN as T } from '../config';
import { clamp, hex, mix, ramp, rgb, type ColorStops, type RGB } from '../math/util';
import type { MoonTerrain } from '../world/moonTerrain';
import type { Camera } from './camera';
import type { Ctx } from './shapes';

const HIGHLANDS = hex(T.colorHighlands);
const MARIA = hex(T.colorMaria);
const BEDROCK = hex(T.colorBedrock);
/** Below the dust, by depth under the local surface (m). */
const ROCK: ColorStops = [
  [0, mix3(HIGHLANDS, BEDROCK, 0.45)],
  [T.regolithDepth * 4, mix3(HIGHLANDS, BEDROCK, 0.75)],
  [60, BEDROCK],
  [250, [36, 36, 35]],
  [600, [14, 14, 14]],
  [1200, [5, 5, 5]],
];
/** Colour bands below the dust, drawn as wide strokes of the surface line (as on Earth). */
const BAND_DEPTHS = [8, 12, 18, 26, 36, 50, 70, 95, 130, 180];
const BANDS = BAND_DEPTHS.map((d) => ({ width: 2 * d, color: rgb(ramp(ROCK, d)) })).reverse();
const DEEP_DEPTHS = [100, 180, 250, 400, 600, 900, 1200];
const MAX_POINTS = 1800;
/** Points per stroke of the dust layer: each run gets one colour, by how much it is mare. */
const RUN = 12;

function mix3(a: RGB, b: RGB, t: number): RGB {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

export class MoonGroundView {
  private readonly terrain: MoonTerrain;
  private visible = false;
  private ground = new Path2D();
  private count = 0;
  private full = false;
  private readonly sx = new Float64Array(MAX_POINTS + 2);
  private readonly sy = new Float64Array(MAX_POINTS + 2);
  private readonly ss = new Float64Array(MAX_POINTS + 2);

  constructor(terrain: MoonTerrain) {
    this.terrain = terrain;
  }

  /** Trace the outline of the ground on screen. Call once per frame before drawing. */
  prepare(cam: Camera): void {
    const t = this.terrain;
    const R = t.radius;
    const [nearest] = cam.radialRange();
    this.visible = nearest < R + t.maxHeight + 140;
    if (!this.visible) return;
    const arc = cam.visibleArc(140, R);
    const span = arc.s1 - arc.s0;
    const step = Math.max(1, 1.4 / cam.zoom);
    const n = clamp(Math.ceil(span / step), 48, MAX_POINTS);
    const count = arc.full ? n : n + 1;
    const { sx, sy, ss } = this;
    for (let i = 0; i < count; i++) {
      const s = arc.s0 + (span * i) / n;
      const phi = s / R;
      const r = R + t.height(s);
      sx[i] = r * Math.sin(phi) - cam.x;
      sy[i] = r * Math.cos(phi) - cam.y;
      ss[i] = s;
    }
    const ground = new Path2D();
    ground.moveTo(sx[0], sy[0]);
    for (let i = 1; i < count; i++) ground.lineTo(sx[i], sy[i]);
    if (!arc.full) ground.lineTo(-cam.x, -cam.y);
    ground.closePath();
    this.ground = ground;
    this.count = count;
    this.full = arc.full;
  }

  /** The solid Moon: deep rock, the bands under the dust, and the dust itself. */
  draw(ctx: Ctx, cam: Camera): void {
    if (!this.visible) return;
    const t = this.terrain;
    cam.applyWorld(ctx);
    const cx = -cam.x;
    const cy = -cam.y;
    // Deep colours by depth below the ground under the camera (as on Earth).
    const under = Math.atan2(cam.x, cam.y) * t.radius;
    const base = Math.max(1, t.radius + t.height(under));
    const outer = base + 120;
    const deep = ctx.createRadialGradient(cx, cy, 0, cx, cy, outer);
    for (const d of DEEP_DEPTHS) deep.addColorStop(clamp((base - d) / outer, 0, 1), rgb(ramp(ROCK, d)));
    deep.addColorStop(1, rgb(ramp(ROCK, DEEP_DEPTHS[0])));
    ctx.fillStyle = deep;
    ctx.fill(this.ground);

    ctx.save();
    ctx.clip(this.ground);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const outline = new Path2D();
    const { sx, sy, ss, count } = this;
    outline.moveTo(sx[0], sy[0]);
    for (let i = 1; i < count; i++) outline.lineTo(sx[i], sy[i]);
    if (this.full) outline.closePath();
    for (const band of BANDS) {
      ctx.strokeStyle = band.color;
      ctx.lineWidth = band.width;
      ctx.stroke(outline);
    }
    // The dust: light on the highlands, dark on the maria, in short runs of one colour each.
    // Zoomed out it stays a few pixels thick, so the maria still show as darker stretches.
    ctx.lineWidth = Math.max(2 * T.regolithDepth, 5 / cam.zoom);
    const last = this.full ? count : count - 1;
    for (let i = 0; i < last; i += RUN) {
      const end = Math.min(i + RUN, last);
      const m = t.mare(ss[Math.min((i + end) >> 1, count - 1)]);
      ctx.strokeStyle = rgb(mix3(HIGHLANDS, MARIA, m));
      ctx.beginPath();
      ctx.moveTo(sx[i], sy[i]);
      for (let k = i + 1; k <= end; k++) ctx.lineTo(sx[k % count], sy[k % count]);
      ctx.stroke();
    }
    ctx.restore();
  }
}
