// The sky, coloured point by point from the scattering table (milestone 1 step 8).
//
// Every frame the sky is worked out on a coarse grid (one cell per SKY_CELL × SKY_CELL CSS
// pixels), written into a small picture and stretched over the screen. The sky changes
// slowly from place to place, so the stretching doesn't show; the ground, trees and clouds
// are drawn sharp on top.
//
// For each cell: how high it is in the air (0 = ground, 1 = top), and the Sun's height above
// the horizontal there, which depends on where round the planet the cell is (noon on one
// side, sunset at the edge of the day side, night on the other). Both come from the cell's
// position relative to the planet's centre; the colour comes from the table.
//
// The sky is drawn semi-transparent over the stars: bright air hides them, thin or dark air
// lets them through.

import { clamp, smoothstep, TAU } from '../math/util';
import type { SkyTable } from '../world/scattering';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';

/** CSS pixels per sky cell. */
export const SKY_CELL = 6;
/** How many places across the view an eclipse's darkening is sampled at. */
const ECLIPSE_SAMPLES = 33;

export class SkyView {
  private readonly table: SkyTable;
  private readonly canvas = makeCanvas(1, 1);
  private readonly ctx = context2d(this.canvas);
  private image: ImageData | null = null;
  /** Horizon dip at each table height (rad). */
  private readonly dips: Float32Array;
  private readonly dim = new Float32Array(ECLIPSE_SAMPLES);
  /** Time the last draw spent working out the colours (ms), for the spike notes. */
  lastMs = 0;

  constructor(table: SkyTable) {
    this.table = table;
    const { nf, radius, airHeight } = table.layout;
    this.dips = new Float32Array(nf);
    for (let i = 0; i < nf; i++) this.dips[i] = Math.acos(radius / (radius + (i / (nf - 1)) * airHeight));
  }

  resize(cssWidth: number, cssHeight: number): void {
    this.canvas.width = Math.ceil(cssWidth / SKY_CELL) + 1;
    this.canvas.height = Math.ceil(cssHeight / SKY_CELL) + 1;
    this.image = this.ctx.createImageData(this.canvas.width, this.canvas.height);
  }

  /**
   * Draw the air round the camera's body. `sunAngle` is the Sun's direction from the body's centre
   * (surface-frame angle); `sunVisible(psi)` gives the share of the Sun not eclipsed above the
   * point at surface angle psi (1 almost always).
   */
  draw(ctx: Ctx, cam: Camera, sunAngle: number, sunVisible: (psi: number) => number): void {
    const img = this.image;
    if (!img) return;
    const start = performance.now();
    const t = this.table;
    const { nf, na, angleMin, angleMax, radius: R, airHeight: H } = t.layout;
    const sky = t.sky;
    const data = img.data;
    const W = img.width;
    const Hh = img.height;
    // World position of cell (i, j)'s centre: origin + i·(ax, ay) + j·(bx, by).
    const [ox, oy] = cam.toWorld(SKY_CELL / 2, SKY_CELL / 2);
    const [px, py] = cam.toWorld(SKY_CELL * 1.5, SKY_CELL / 2);
    const [qx, qy] = cam.toWorld(SKY_CELL / 2, SKY_CELL * 1.5);
    const ax = px - ox;
    const ay = py - oy;
    const bx = qx - ox;
    const by = qy - oy;

    // The eclipse's darkening, sampled across the angles on screen (usually all 1: skipped).
    const arc = cam.visibleArc(0.02 * R, R);
    const psiFrom = arc.full ? -Math.PI : Math.PI / 2 - arc.s1 / R;
    const psiSpan = arc.full ? TAU : (arc.s1 - arc.s0) / R;
    let eclipsed = false;
    for (let k = 0; k < ECLIPSE_SAMPLES; k++) {
      const v = sunVisible(psiFrom + (psiSpan * k) / (ECLIPSE_SAMPLES - 1));
      this.dim[k] = v;
      if (v < 0.999) eclipsed = true;
    }

    const aScale = (na - 1) / (angleMax - angleMin);
    for (let j = 0; j < Hh; j++) {
      let wx = ox + j * bx;
      let wy = oy + j * by;
      let o = j * W * 4;
      for (let i = 0; i < W; i++, wx += ax, wy += ay, o += 4) {
        const r = Math.sqrt(wx * wx + wy * wy);
        const f = (r - R) / H;
        if (f > 1.02) {
          data[o + 3] = 0;
          continue;
        }
        const fc = f < 0 ? 0 : f > 1 ? 1 : f;
        const fi = fc * (nf - 1);
        const f0 = fi >= nf - 1 ? nf - 2 : fi | 0;
        const tf = fi - f0;
        // The Sun's height above the horizontal here, then above the geometric horizon.
        const psi = Math.atan2(wy, wx);
        let d = psi - sunAngle;
        d -= TAU * Math.round(d / TAU);
        const e = Math.PI / 2 - Math.abs(d);
        const dip = this.dips[f0] + (this.dips[f0 + 1] - this.dips[f0]) * tf;
        let ai = (e + dip - angleMin) * aScale;
        ai = ai < 0 ? 0 : ai > na - 1 ? na - 1 : ai;
        const a0 = ai >= na - 1 ? na - 2 : ai | 0;
        const ta = ai - a0;
        const i00 = (f0 * na + a0) * 3;
        const i10 = i00 + na * 3;
        let cr = 0;
        let cg = 0;
        let cb = 0;
        {
          const v0 = sky[i00] + (sky[i00 + 3] - sky[i00]) * ta;
          const v1 = sky[i10] + (sky[i10 + 3] - sky[i10]) * ta;
          cr = v0 + (v1 - v0) * tf;
        }
        {
          const v0 = sky[i00 + 1] + (sky[i00 + 4] - sky[i00 + 1]) * ta;
          const v1 = sky[i10 + 1] + (sky[i10 + 4] - sky[i10 + 1]) * ta;
          cg = v0 + (v1 - v0) * tf;
        }
        {
          const v0 = sky[i00 + 2] + (sky[i00 + 5] - sky[i00 + 2]) * ta;
          const v1 = sky[i10 + 2] + (sky[i10 + 5] - sky[i10 + 2]) * ta;
          cb = v0 + (v1 - v0) * tf;
        }
        if (eclipsed) {
          const u = ((((psi - psiFrom) % TAU) + TAU) % TAU / psiSpan) * (ECLIPSE_SAMPLES - 1);
          const k0 = clamp(Math.floor(u), 0, ECLIPSE_SAMPLES - 2);
          const v = this.dim[k0] + (this.dim[k0 + 1] - this.dim[k0]) * clamp(u - k0, 0, 1);
          // The table's colours are already on the display's curve; this is close enough.
          const g = Math.sqrt(v);
          cr *= g;
          cg *= g;
          cb *= g;
        }
        // Bright air hides the stars; thin or dark air lets them through. The colour is
        // divided by the opacity, so that painted over the stars it comes out as itself.
        const m = cr > cg ? (cr > cb ? cr : cb) : cg > cb ? cg : cb;
        let alpha = m >= 0.3 ? 1 : smoothstep(0, 0.3, m);
        if (f > 0.9) alpha *= 1 - smoothstep(0.9, 1.02, f);
        if (alpha < 0.004) {
          data[o + 3] = 0;
          continue;
        }
        const k = 255 / alpha;
        data[o] = cr * k;
        data[o + 1] = cg * k;
        data[o + 2] = cb * k;
        data[o + 3] = alpha * 255;
      }
    }
    this.lastMs = performance.now() - start;
    this.ctx.putImageData(img, 0, 0);
    cam.applyScreen(ctx);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, 0, 0, W * SKY_CELL, Hh * SKY_CELL);
  }
}
