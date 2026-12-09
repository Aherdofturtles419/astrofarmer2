import { PAD_MOUNT_HALF, PAD_MOUNT_TOP, PAD_S, PLANET_RADIUS, VAB_S } from '../config';
import { rgb, smoothstep, type RGB } from '../math/util';
import { inArc, upAngleAt } from '../world/arc';
import type { Planet } from '../world/planet';
import type { Camera } from './camera';
import { disc, line, rect, type Ctx } from './shapes';

// The launch complex is drawn by hand, like the concept art: every number below is a
// position in metres in a local frame standing on the ground (a = along the surface to
// the right, b = height). Most of it is a direct port of render.py.

const R = PLANET_RADIUS;
const CONC: RGB = [178, 179, 175];
const TOWER: RGB = [182, 66, 46];

/** A strip of road or concrete following the ground between arc positions s0 and s1. */
function arcBand(ctx: Ctx, cam: Camera, planet: Planet, s0: number, s1: number, b0: number, b1: number, color: string): void {
  const n = Math.max(2, Math.ceil((s1 - s0) / 2));
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const r = R + planet.height(s) + b1;
    ctx.lineTo(r * Math.sin(s / R) - cam.x, r * Math.cos(s / R) - cam.y);
  }
  for (let i = n; i >= 0; i--) {
    const s = s0 + ((s1 - s0) * i) / n;
    const r = R + planet.height(s) + b0;
    ctx.lineTo(r * Math.sin(s / R) - cam.x, r * Math.cos(s / R) - cam.y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export class LaunchSiteView {
  private readonly planet: Planet;

  constructor(planet: Planet) {
    this.planet = planet;
  }

  /** Stand a local drawing frame on the ground at arc position s. */
  private frameAt(ctx: Ctx, cam: Camera, s: number): void {
    const r = R + this.planet.height(s);
    cam.applyLocal(ctx, r * Math.sin(s / R), r * Math.cos(s / R), upAngleAt(s));
  }

  /**
   * @param liftoffAge seconds since the rocket left the pad, or a negative number while it is still on it
   * @param vessel height and radius (m) of the vessel on the pad: the tower and its arms fit it
   */
  draw(ctx: Ctx, cam: Camera, time: number, liftoffAge: number, vessel: { height: number; radius: number }): void {
    if (cam.zoom * 140 < 3) return;
    const view = cam.visibleArc(10);
    if (!inArc(view, (VAB_S + PAD_S) / 2, 300)) return;
    const [nearest] = cam.radialRange();
    if (nearest > R + 200) return; // the site is on flat land at sea level
    const px = 1 / cam.zoom;

    cam.applyWorld(ctx);
    const p = this.planet;
    arcBand(ctx, cam, p, -452, -212, -4.5, 1.0, rgb(CONC)); // VAB apron
    arcBand(ctx, cam, p, -215, -100, -3.0, 0.6, 'rgb(150,150,146)'); // crawlerway
    for (let sd = -206; sd < -106; sd += 9) arcBand(ctx, cam, p, sd, sd + 4, 0.1, 0.6, 'rgb(222,214,160)');

    if (inArc(view, VAB_S, 130)) {
      this.frameAt(ctx, cam, VAB_S);
      this.drawVab(ctx, px);
    }
    if (inArc(view, PAD_S, 70)) {
      this.frameAt(ctx, cam, PAD_S);
      this.drawPad(ctx, px, time, liftoffAge, vessel);
    }
  }

  private drawVab(ctx: Ctx, px: number): void {
    const BODY: RGB = [216, 220, 225];
    const ROOF: RGB = [148, 154, 163];
    rect(ctx, -118, 0, -64, 46, 'rgb(202,206,212)'); // annex
    rect(ctx, -119, 46, -63, 49.5, rgb(ROOF));
    const window = 'rgb(74,94,120)';
    for (const bb of [10, 22, 34]) {
      for (let aa = -113; aa < -70; aa += 7) rect(ctx, aa, bb, aa + 3.6, bb + 5, window);
    }
    rect(ctx, -104, 0, -95, 10, 'rgb(86,98,114)');
    rect(ctx, -65, 0, 65, 135, rgb(BODY)); // main block
    rect(ctx, 28, 0, 65, 135, 'rgb(198,202,208)');
    rect(ctx, 50, 0, 65, 135, 'rgb(184,188,196)');
    for (const aa of [-47, -27, 27, 47]) rect(ctx, aa - 0.6, 0, aa + 0.6, 135, 'rgb(188,193,200)');
    for (let bb = 14; bb < 96; bb += 13) {
      for (const aa of [32, 38, 54, 59]) rect(ctx, aa, bb, aa + 2.6, bb + 5, 'rgb(70,92,118)');
    }
    rect(ctx, -67, 135, 67, 139.5, rgb(ROOF));
    rect(ctx, -40, 139.5, -26, 146, 'rgb(170,175,182)');
    rect(ctx, 18, 139.5, 26, 143, 'rgb(170,175,182)');
    line(ctx, [40, 139.5, 40, 154], 'rgb(120,124,130)', Math.max(0.7, 0.6 * px));
    rect(ctx, -24.5, 0, 24.5, 121, 'rgb(128,132,140)'); // door frame
    rect(ctx, -22, 0, 22, 118, 'rgb(94,114,140)'); // door
    for (let bb = 6; bb < 118; bb += 7) rect(ctx, -22, bb, 22, bb + 0.8, 'rgb(78,96,120)');
    rect(ctx, -0.4, 0, 0.4, 118, 'rgb(78,96,120)');
    rect(ctx, -59, 101, -31, 127, 'rgb(34,70,132)'); // emblem panel
    disc(ctx, -45, 114, 6.2, 'rgb(112,192,92)');
    const ring: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t = 0.1 + ((Math.PI * 2 - 0.2) * i) / 39;
      const a = -45 + 11 * Math.cos(t);
      const b = 114 + 4 * Math.sin(t);
      ring.push(a + (b - 114) * 0.5, b + (a + 45) * 0.25);
    }
    line(ctx, ring, 'rgb(240,244,255)', Math.max(0.7, 0.5 * px));
    disc(ctx, ring[16], ring[17], 1.1, 'rgb(255,140,60)');
  }

  private drawPad(ctx: Ctx, px: number, time: number, liftoffAge: number, vessel: { height: number; radius: number }): void {
    rect(ctx, -64, -6, 64, 3, rgb(CONC));
    rect(ctx, -64, 2, 64, 3.2, 'rgb(206,206,202)');
    // The mount the rocket stands on (its top is where the physics puts the ground).
    rect(ctx, -PAD_MOUNT_HALF, 3, PAD_MOUNT_HALF, PAD_MOUNT_TOP, 'rgb(128,130,134)');
    rect(ctx, -PAD_MOUNT_HALF, PAD_MOUNT_TOP - 0.7, PAD_MOUNT_HALF, PAD_MOUNT_TOP, 'rgb(156,158,162)');
    const trench = Math.max(2, vessel.radius * 1.6);
    rect(ctx, -trench, 3, trench, PAD_MOUNT_TOP - 0.7, 'rgb(38,38,42)'); // flame trench

    // Service tower: two legs and a criss-cross truss, standing beside the vessel and a little
    // taller (the prototype's 105 m rocket had a 10 m wide, 128 m tall tower).
    const H = vessel.height;
    const wide = Math.min(10, Math.max(3, H * 0.1));
    const ta1 = -vessel.radius - Math.max(3, H * 0.15);
    const ta0 = ta1 - wide;
    const ttop = Math.max(20, H * 1.12 + PAD_MOUNT_TOP);
    const rung = wide * 0.8;
    for (const a of [ta0, ta1]) rect(ctx, a - 0.7, 3, a + 0.7, ttop, rgb(TOWER));
    const diag = new Path2D();
    const rungs = new Path2D();
    for (let bb = 3; bb < ttop - rung + 1; bb += rung) {
      diag.moveTo(ta0, bb);
      diag.lineTo(ta1, bb + rung);
      diag.moveTo(ta1, bb);
      diag.lineTo(ta0, bb + rung);
      rungs.moveTo(ta0, bb);
      rungs.lineTo(ta1, bb);
    }
    ctx.lineWidth = Math.max(0.45, 0.45 * px);
    ctx.strokeStyle = rgb(TOWER, 0.9);
    ctx.stroke(diag);
    ctx.lineWidth = Math.max(0.5, 0.5 * px);
    ctx.strokeStyle = rgb(TOWER);
    ctx.stroke(rungs);
    const k = wide / 10; // the prototype's tower details were drawn for a 10 m wide tower
    rect(ctx, ta0 - 1.5 * k, ttop, ta1 + 1.5 * k, ttop + 3 * k, rgb(TOWER, 0.85));
    const mast = ta0 + 5 * k;
    line(ctx, [mast, ttop + 3 * k, mast, ttop + 16 * k], 'rgb(90,90,95)', Math.max(0.5 * k, 0.5 * px));
    const blink = 0.5 + 0.5 * Math.sin(time * 3.2);
    disc(ctx, mast, ttop + 16 * k, Math.max(1.0 * k, 0.6 * px), `rgba(255,70,60,${(0.35 + 0.65 * blink).toFixed(3)})`);
    if (blink > 0.6) disc(ctx, mast, ttop + 16 * k, Math.max(2.6 * k, 1.5 * px), `rgba(255,90,70,${((blink - 0.6) * 0.5).toFixed(3)})`);

    // Swing arms reach the rocket and pull back into the tower after liftoff.
    const B0 = PAD_MOUNT_TOP;
    const retract = liftoffAge < 0 ? 0 : smoothstep(0.1, 1.6, liftoffAge);
    const reach = -vessel.radius * 0.9;
    const arm = reach + (ta1 + 1.5 - reach) * retract;
    const t = Math.max(0.5, H * 0.025);
    rect(ctx, ta1, B0 + H * 0.6, arm, B0 + H * 0.6 + t, rgb(TOWER, 0.9));
    rect(ctx, ta1, B0 + H * 0.82, arm, B0 + H * 0.82 + t, rgb(TOWER, 0.9));

    for (const [a, h] of [
      [-52, 34],
      [60, 30],
    ] as const) {
      line(ctx, [a, 3, a, h], 'rgb(110,112,118)', Math.max(0.8, 0.5 * px)); // floodlights
      rect(ctx, a - 3, h, a + 3, h + 3, 'rgb(90,92,98)');
      rect(ctx, a - 2.4, h + 0.4, a + 2.4, h + 1.4, 'rgb(255,248,210)');
    }
    for (const a of [34, 47]) {
      // propellant spheres
      line(ctx, [a - 4, 3, a - 3, 9], 'rgb(120,120,126)', Math.max(0.6, 0.5 * px));
      line(ctx, [a + 4, 3, a + 3, 9], 'rgb(120,120,126)', Math.max(0.6, 0.5 * px));
      disc(ctx, a, 13, 6.2, 'rgb(226,228,230)');
      disc(ctx, a + 1.8, 11.5, 4.0, 'rgb(200,203,208)');
      disc(ctx, a - 2.2, 15.2, 1.8, 'rgb(248,248,248)');
    }
  }
}
