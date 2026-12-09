import { CIRCUMFERENCE, NO_GRASS, PLANET_RADIUS } from '../config';
import { Perlin } from '../math/noise';
import { hash01, Rng } from '../math/rng';
import { clamp, hex, mix, ramp, rgb, TAU, wrap, wrapDelta, type ColorStops, type RGB } from '../math/util';
import { arcOf, forEachInArc, FULL_ARC, inArc, upAngleAt, type Arc } from '../world/arc';
import { loopFbm, TERRAIN_STEP, type Lake, type Planet } from '../world/planet';
import type { Vegetation } from '../world/vegetation';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';
import { BUSH_PAINT_WIDTH, drawSprite, TreeSprites } from './sprites';

const R = PLANET_RADIUS;

/** Crust colours by depth below the surface in metres, from the concept art. */
export const CRUST: ColorStops = [
  [0, hex('#8ED458')],
  [2.5, hex('#70BE42')],
  [7, hex('#529E34')],
  [12, hex('#40822C')],
  [17, hex('#526E2E')],
  [25, hex('#705634')],
  [38, hex('#785333')],
  [95, hex('#65442A')],
  [175, hex('#4C3220')],
  [270, hex('#2E1F15')],
  [390, hex('#120D0A')],
  [540, hex('#050404')],
];

// The crust's colour depends on depth below the *local* surface, so it follows hills and
// valleys. We get that by stroking the surface line with very wide pens, widest (deepest
// colour) first: a pen 2d wide covers everything within d metres of the surface.
const BAND_DEPTHS = [
  0.6, 1.3, 2.1, 3, 4, 5.1, 6.3, 7.6, 9, 10.5, 12, 13.5, 15, 16.5, 18, 19.5, 21, 22.5, 24, 26, 29, 33, 38, 45, 54, 65,
  80, 100, 125,
];
interface Band {
  width: number;
  color: string;
}
const BANDS: Band[] = (() => {
  const out: Band[] = [];
  let prev = 0;
  for (const d of BAND_DEPTHS) {
    // The deepest bands are see-through so they blend softly into the deep crust below.
    const alpha = clamp(1 - (d - 54) / 90, 0.2, 1);
    out.push({ width: 2 * d, color: rgb(ramp(CRUST, (prev + d) / 2), 1, alpha) });
    prev = d;
  }
  return out.reverse();
})();
const TOP_COLOR = rgb(ramp(CRUST, 0));
/** Deep crust is coloured by depth below the base radius (a simple radial gradient). */
const DEEP_DEPTHS = [40, 60, 95, 135, 175, 220, 270, 330, 390, 460, 540];

const GRASS_STEP = CIRCUMFERENCE / Math.round(CIRCUMFERENCE / 0.85);
const GRASS_COUNT = Math.round(CIRCUMFERENCE / GRASS_STEP);
const GREENS: RGB[] = [
  [96, 172, 60],
  [120, 190, 70],
  [78, 150, 50],
  [140, 204, 86],
  [66, 136, 46],
];
const GRASS_COLORS: string[] = GREENS.flatMap((c) => [rgb(c, 0.92), rgb(c, 1.07)]);
const FLOWER_COLORS = ['rgb(255,255,240)', 'rgb(255,222,90)', 'rgb(255,160,190)', 'rgb(190,170,255)'];

/** Grain texture: 256 px tile, half a metre per pixel. */
const GRAIN_SIZE = 256;
const GRAIN_SCALE = 0.5;
const GRAIN_PERIOD = GRAIN_SIZE * GRAIN_SCALE;

const MAX_POINTS = 1800;

/** Smooth random values on a grid that wraps around, so the texture tiles seamlessly. */
function periodicNoise(size: number, cells: number, rng: Rng): Float32Array {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next() * 2 - 1;
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const iy = Math.floor(fy);
    const ty = fy - iy;
    const sy = ty * ty * (3 - 2 * ty);
    const y0 = (iy % cells) * cells;
    const y1 = ((iy + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const ix = Math.floor(fx);
      const tx = fx - ix;
      const sx = tx * tx * (3 - 2 * tx);
      const x0 = ix % cells;
      const x1 = (ix + 1) % cells;
      const top = mix(lattice[y0 + x0], lattice[y0 + x1], sx);
      const bottom = mix(lattice[y1 + x0], lattice[y1 + x1], sx);
      out[y * size + x] = mix(top, bottom, sy);
    }
  }
  return out;
}

function makeGrain(seed: number): HTMLCanvasElement {
  const rng = new Rng(seed + 73);
  const layers: [number, number][] = [
    [24, 0.6],
    [48, 0.4],
    [96, 0.25],
  ];
  const sum = new Float32Array(GRAIN_SIZE * GRAIN_SIZE);
  for (const [cells, amp] of layers) {
    const n = periodicNoise(GRAIN_SIZE, cells, rng);
    for (let i = 0; i < sum.length; i++) sum[i] += amp * n[i];
  }
  const canvas = makeCanvas(GRAIN_SIZE, GRAIN_SIZE);
  const ctx = context2d(canvas);
  const img = ctx.createImageData(GRAIN_SIZE, GRAIN_SIZE);
  for (let i = 0; i < sum.length; i++) {
    // Mid-grey changes nothing under the "overlay" blend; lighter and darker greys brighten and darken.
    const v = 128 + 255 * 0.06 * sum[i];
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Draws the planet's ground: the layered crust, buried stones, lakes, trees, bushes and grass.
 * Only the stretch of surface that is on screen is drawn each frame.
 */
export class GroundView {
  readonly sprites: TreeSprites;
  /** The ground's outline this frame, in camera-relative world coordinates (for clipping). */
  ground = new Path2D();
  /** True when the Sun is to the east (screen right): the tree pictures are drawn mirrored. */
  sunOnRight = false;
  /** False when the camera is so high that no ground is on screen. */
  visible = false;
  private readonly planet: Planet;
  private readonly veg: Vegetation;
  private readonly shiftTable: Float32Array;
  private readonly grainCanvas: HTMLCanvasElement;
  private grain: CanvasPattern | null = null;
  /** The stretch of surface on screen (plus a small margin), for placing trees, grass and stones. */
  private near: Arc = FULL_ARC;
  private shifted = new Path2D();
  private cap = new Path2D();
  private readonly sx = new Float64Array(MAX_POINTS + 2);
  private readonly sy = new Float64Array(MAX_POINTS + 2);
  private readonly bx = new Float64Array(MAX_POINTS + 2);
  private readonly by = new Float64Array(MAX_POINTS + 2);

  constructor(planet: Planet, vegetation: Vegetation, seed: number) {
    this.planet = planet;
    this.veg = vegetation;
    this.sprites = new TreeSprites(seed);
    this.grainCanvas = makeGrain(seed);

    // A wobble of a few metres in where the colour bands sit, so the grass-to-soil edge is ragged.
    const noise = new Perlin(seed + 71);
    const n = Math.ceil(CIRCUMFERENCE);
    this.shiftTable = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = (i / n) * CIRCUMFERENCE;
      this.shiftTable[i] = 3.5 * loopFbm(noise, s, 22, 0, 1.7, 1) + 2 * loopFbm(noise, s, 7, 40, 5.1, 1);
    }
  }

  private shiftAt(s: number): number {
    const n = this.shiftTable.length;
    const x = (wrap(s, CIRCUMFERENCE) / CIRCUMFERENCE) * n;
    const i = Math.floor(x);
    const f = x - i;
    const a = this.shiftTable[i % n];
    const b = this.shiftTable[(i + 1) % n];
    return a + (b - a) * f;
  }

  /** Work out which part of the surface is on screen and trace its outline. Call once per frame. */
  prepare(cam: Camera): void {
    const [nearest] = cam.radialRange();
    this.visible = nearest < R + this.planet.maxHeight + 140;
    if (!this.visible) return;
    // Trace a wide margin past the screen edges: the deep colour bands are drawn with very wide pens.
    const arc = cam.visibleArc(140);
    this.near = cam.visibleArc(30);

    const span = arc.s1 - arc.s0;
    const step = Math.max(TERRAIN_STEP, 1.4 / cam.zoom);
    const n = clamp(Math.ceil(span / step), 48, MAX_POINTS);
    const count = arc.full ? n : n + 1;
    const { sx, sy, bx, by } = this;
    for (let i = 0; i < count; i++) {
      const s = arc.s0 + (span * i) / n;
      const phi = s / R;
      const sin = Math.sin(phi);
      const cos = Math.cos(phi);
      const r = R + this.planet.height(s);
      sx[i] = r * sin - cam.x;
      sy[i] = r * cos - cam.y;
      const r2 = r + this.shiftAt(s);
      bx[i] = r2 * sin - cam.x;
      by[i] = r2 * cos - cam.y;
    }

    const ground = new Path2D();
    const shifted = new Path2D();
    const cap = new Path2D();
    ground.moveTo(sx[0], sy[0]);
    shifted.moveTo(bx[0], by[0]);
    cap.moveTo(sx[0], sy[0]);
    for (let i = 1; i < count; i++) {
      ground.lineTo(sx[i], sy[i]);
      shifted.lineTo(bx[i], by[i]);
      cap.lineTo(sx[i], sy[i]);
    }
    if (arc.full) {
      ground.closePath();
      shifted.closePath();
      cap.closePath();
      cap.moveTo(bx[0], by[0]);
      for (let i = 1; i < count; i++) cap.lineTo(bx[i], by[i]);
      cap.closePath();
    } else {
      // Close the outline through the planet's centre, so the slice is a solid wedge.
      ground.lineTo(-cam.x, -cam.y);
      ground.closePath();
      for (let i = count - 1; i >= 0; i--) cap.lineTo(bx[i], by[i]);
      cap.closePath();
    }
    this.ground = ground;
    this.shifted = shifted;
    this.cap = cap;
  }

  /** The solid planet: deep gradient, colour bands, stones, lakebeds and a grain texture. */
  drawCrust(ctx: Ctx, cam: Camera): void {
    if (!this.visible) return;
    cam.applyWorld(ctx);
    const cx = -cam.x;
    const cy = -cam.y;
    // Deep colours by depth below the broad rolling land under the camera (the hills on top
    // of it get their colour bands from the strokes below).
    const base = R + this.planet.relief(arcOf(cam.x, cam.y));
    const outer = base + 120;
    const deep = ctx.createRadialGradient(cx, cy, 0, cx, cy, outer);
    for (const d of DEEP_DEPTHS) deep.addColorStop((base - d) / outer, rgb(ramp(CRUST, d)));
    deep.addColorStop(1, rgb(ramp(CRUST, DEEP_DEPTHS[0])));
    ctx.fillStyle = deep;
    ctx.fill(this.ground);

    ctx.save();
    ctx.clip(this.ground);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    for (const band of BANDS) {
      ctx.strokeStyle = band.color;
      ctx.lineWidth = band.width;
      ctx.stroke(this.shifted);
    }
    // Where the band wobble dips below the surface, the very top is still bright grass.
    ctx.fillStyle = TOP_COLOR;
    ctx.fill(this.cap, 'evenodd');
    this.drawStones(ctx, cam);
    this.drawLakebeds(ctx, cam);
    this.drawGrain(ctx, cam);
    ctx.restore();
  }

  private drawStones(ctx: Ctx, cam: Camera): void {
    if (cam.zoom < 0.22) return;
    forEachInArc(this.veg.stones, this.near.s0, this.near.s1, (st) => {
      const phi = st.s / R;
      const r = R + this.planet.height(st.s) - st.depth;
      const x = r * Math.sin(phi) - cam.x;
      const y = r * Math.cos(phi) - cam.y;
      const base = ramp(CRUST, st.depth);
      const k = 1 - st.depth / 420;
      const c: RGB = [mix(base[0], 140 * k, 0.45), mix(base[1], 120 * k, 0.45), mix(base[2], 97 * k, 0.45)];
      ctx.fillStyle = rgb(c, st.tone);
      ctx.beginPath();
      ctx.ellipse(x, y, st.rx, st.ry, -phi, 0, TAU);
      ctx.fill();
    });
  }

  private visibleLakes(): Lake[] {
    return this.planet.lakes.filter((lake) => inArc(this.near, lake.s, lake.halfWidth + 30));
  }

  /** Points along the lakebed from the left shore to the right shore, camera-relative. */
  private bedPoints(lake: Lake, cam: Camera): number[] {
    const pts: number[] = [];
    const width = lake.right - lake.left;
    const n = Math.max(12, Math.min(400, Math.ceil(width / Math.max(TERRAIN_STEP, 1 / cam.zoom))));
    for (let i = 0; i <= n; i++) {
      const s = lake.left + (width * i) / n;
      const r = R + this.planet.height(s);
      pts.push(r * Math.sin(s / R) - cam.x, r * Math.cos(s / R) - cam.y);
    }
    return pts;
  }

  private drawLakebeds(ctx: Ctx, cam: Camera): void {
    for (const lake of this.visibleLakes()) {
      const pts = this.bedPoints(lake, cam);
      const path = new Path2D();
      path.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
      ctx.strokeStyle = 'rgb(92,78,54)';
      ctx.lineWidth = 9;
      ctx.stroke(path);
      ctx.strokeStyle = 'rgb(160,144,104)';
      ctx.lineWidth = 2.6;
      ctx.stroke(path);
    }
  }

  private drawGrain(ctx: Ctx, cam: Camera): void {
    if (cam.zoom < 0.3) return;
    if (!this.grain) this.grain = ctx.createPattern(this.grainCanvas, 'repeat');
    if (!this.grain) return;
    // Pin the texture to the world (not the screen), so it moves with the ground.
    this.grain.setTransform(
      new DOMMatrix([GRAIN_SCALE, 0, 0, GRAIN_SCALE, -wrap(cam.x, GRAIN_PERIOD), -wrap(cam.y, GRAIN_PERIOD)]),
    );
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = this.grain;
    ctx.fill(this.ground);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Lakes: see-through water with a bright surface line, a little shimmer and reeds at the shores. */
  drawWater(ctx: Ctx, cam: Camera, time: number): void {
    if (!this.visible) return;
    const lakes = this.visibleLakes();
    if (lakes.length === 0) return;
    cam.applyWorld(ctx);
    const cx = -cam.x;
    const cy = -cam.y;
    const px = 1 / cam.zoom;
    for (const lake of lakes) {
      const top = R + lake.level;
      const a0 = Math.PI / 2 - lake.left / R;
      const a1 = Math.PI / 2 - lake.right / R;
      const bed = this.bedPoints(lake, cam);

      const water = new Path2D();
      water.arc(cx, cy, top, a0, a1, true);
      for (let i = bed.length - 2; i >= 0; i -= 2) water.lineTo(bed[i], bed[i + 1]);
      water.closePath();
      const g = ctx.createRadialGradient(cx, cy, top - lake.depth - 1, cx, cy, top);
      g.addColorStop(0, 'rgba(22,64,128,0.94)');
      g.addColorStop(0.6, 'rgba(44,118,190,0.88)');
      g.addColorStop(1, 'rgba(104,186,240,0.84)');
      ctx.fillStyle = g;
      ctx.fill(water);

      ctx.strokeStyle = 'rgba(228,246,255,0.85)';
      ctx.lineWidth = Math.max(0.35, 1.1 * px);
      ctx.beginPath();
      ctx.arc(cx, cy, top, a0, a1, true);
      ctx.stroke();

      // Shimmer: short bright dashes drifting slowly across the water.
      if (cam.zoom > 0.3) {
        const width = lake.right - lake.left;
        ctx.lineWidth = Math.max(0.3, 0.9 * px);
        for (let k = 0; k < 9; k++) {
          const u = wrap(hash01(k, lake.index * 13 + 1) * width + time * (1.5 + hash01(k, 7) * 2), width);
          const len = 3 + 5 * hash01(k, 3);
          if (u < 4 || u + len > width - 4) continue;
          const depth = 0.8 + 2.4 * hash01(k, 5);
          const alpha = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(time * 1.4 + k * 1.7));
          const r = top - depth;
          const sA = lake.left + u;
          const sB = sA + len;
          if (this.planet.height(sA) > lake.level - depth - 0.3 || this.planet.height(sB) > lake.level - depth - 0.3)
            continue;
          ctx.strokeStyle = `rgba(220,242,255,${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(cx, cy, r, Math.PI / 2 - sA / R, Math.PI / 2 - sB / R, true);
          ctx.stroke();
        }
      }
      this.drawReeds(ctx, cam, lake);
    }
  }

  private drawReeds(ctx: Ctx, cam: Camera, lake: Lake): void {
    if (cam.zoom < 0.35) return;
    const stems = new Path2D();
    const heads = new Path2D();
    for (let k = 0; k < 22; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const shore = side < 0 ? lake.left : lake.right;
      const s = shore - side * (hash01(k, lake.index * 31 + 9) * 9 - 2.5);
      const h = this.planet.height(s);
      const ground = Math.min(h, lake.level) - 0.4;
      const len = 3 + 3.5 * hash01(k, lake.index * 31 + 10);
      const lean = (hash01(k, lake.index * 31 + 11) - 0.5) * 0.35;
      const phi = s / R;
      const ux = Math.sin(phi);
      const uy = Math.cos(phi);
      const rx = Math.cos(phi);
      const ry = -Math.sin(phi);
      const bx = (R + ground) * ux - cam.x;
      const by = (R + ground) * uy - cam.y;
      const tx = bx + len * ux + lean * len * rx;
      const ty = by + len * uy + lean * len * ry;
      stems.moveTo(bx, by);
      stems.lineTo(tx, ty);
      if (k % 3 !== 0) {
        const hx = bx + (len - 1.6) * ux + lean * (len - 1.6) * rx;
        const hy = by + (len - 1.6) * uy + lean * (len - 1.6) * ry;
        heads.moveTo(hx, hy);
        heads.lineTo(hx - 1.4 * ux, hy - 1.4 * uy);
      }
    }
    const px = 1 / cam.zoom;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgb(58,108,46)';
    ctx.lineWidth = Math.max(0.35, 0.9 * px);
    ctx.stroke(stems);
    ctx.strokeStyle = 'rgb(112,72,42)';
    ctx.lineWidth = Math.max(0.8, 1.6 * px);
    ctx.stroke(heads);
    ctx.lineCap = 'butt';
  }

  /** Trees in the back row (darker and bluer) or the front row. */
  drawTrees(ctx: Ctx, cam: Camera, back: boolean): void {
    if (!this.visible || cam.zoom * 22 < 1.6) return;
    const trees = back ? this.veg.backTrees : this.veg.frontTrees;
    const sp = this.sprites;
    forEachInArc(trees, this.near.s0, this.near.s1, (t) => {
      const set = t.conifer ? sp.conifer : sp.round;
      const sprite = (back ? set.back : set.front)[t.variant];
      const phi = t.s / R;
      const r = R + this.planet.height(t.s) - 1.5;
      drawSprite(ctx, cam, sprite, r * Math.sin(phi), r * Math.cos(phi), upAngleAt(t.s), t.scale, this.sunOnRight);
    });
  }

  drawBushes(ctx: Ctx, cam: Camera): void {
    if (!this.visible || cam.zoom * 8 < 1.6) return;
    forEachInArc(this.veg.bushes, this.near.s0, this.near.s1, (b) => {
      const phi = b.s / R;
      const r = R + this.planet.height(b.s) - 1;
      const sprite = this.sprites.bush[b.variant];
      drawSprite(ctx, cam, sprite, r * Math.sin(phi), r * Math.cos(phi), upAngleAt(b.s), (b.scale * 5) / BUSH_PAINT_WIDTH, this.sunOnRight);
    });
  }

  /** Thousands of grass blades and a few flowers, placed by hashing the blade number (no storage needed). */
  drawGrass(ctx: Ctx, cam: Camera): void {
    if (!this.visible || cam.zoom < 0.45) return;
    const arc = this.near;
    const lakes = this.visibleLakes();
    const k0 = Math.floor(arc.s0 / GRASS_STEP);
    const k1 = Math.ceil(arc.s1 / GRASS_STEP);
    const blades = GRASS_COLORS.map(() => new Path2D());
    const flowers = FLOWER_COLORS.map(() => new Path2D());
    const flowerR = Math.max(0.6, 0.9 / cam.zoom);
    for (let kk = k0; kk <= k1; kk++) {
      const k = ((kk % GRASS_COUNT) + GRASS_COUNT) % GRASS_COUNT;
      const s = (k + 0.5 + 0.8 * (hash01(k, 11) - 0.5)) * GRASS_STEP;
      const fromTop = wrapDelta(s, 0, CIRCUMFERENCE);
      if (fromTop > NO_GRASS[0] && fromTop < NO_GRASS[1]) continue;
      let wet = false;
      for (const lake of lakes) {
        const d = wrapDelta(s, lake.s, CIRCUMFERENCE);
        if (d > lake.left - lake.s - 0.5 && d < lake.right - lake.s + 0.5) wet = true;
      }
      if (wet) continue;
      const phi = s / R;
      const ux = Math.sin(phi);
      const uy = Math.cos(phi);
      const r = R + this.planet.height(s) - 0.7;
      const bx = r * ux - cam.x;
      const by = r * uy - cam.y;
      const len = 1.6 + 2.8 * hash01(k, 12);
      const lean = hash01(k, 13) - 0.5;
      // Tip = base + len·up + lean·len·right, where right = (uy, −ux).
      const tx = bx + len * (ux + lean * uy);
      const ty = by + len * (uy - lean * ux);
      const path = blades[Math.floor(hash01(k, 14) * GRASS_COLORS.length)];
      path.moveTo(bx, by);
      path.lineTo(tx, ty);
      if (hash01(k, 15) < 0.035) {
        const f = flowers[Math.floor(hash01(k, 16) * FLOWER_COLORS.length)];
        f.moveTo(tx + flowerR, ty);
        f.arc(tx, ty, flowerR, 0, TAU);
      }
    }
    cam.applyWorld(ctx);
    ctx.lineWidth = Math.max(0.45, 0.85 / cam.zoom);
    for (let i = 0; i < blades.length; i++) {
      ctx.strokeStyle = GRASS_COLORS[i];
      ctx.stroke(blades[i]);
    }
    for (let i = 0; i < flowers.length; i++) {
      ctx.fillStyle = FLOWER_COLORS[i];
      ctx.fill(flowers[i]);
    }
  }
}
