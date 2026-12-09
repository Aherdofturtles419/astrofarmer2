import { PLANET_RADIUS } from '../config';
import { clamp, TAU, wrapAngle } from '../math/util';
import { FULL_ARC, type Arc } from '../world/arc';

/**
 * The view onto the world. It looks at world point (x, y), rotated so that world angle
 * `up` points to the top of the screen, at `zoom` CSS pixels per metre.
 *
 * All drawing goes through applyWorld / applyLocal, which subtract the camera position
 * in 64-bit JavaScript numbers before the canvas sees anything. Coordinates handed to
 * the canvas therefore stay small, which avoids jitter far from the planet's centre.
 */
export class Camera {
  x = 0;
  y = PLANET_RADIUS;
  up = Math.PI / 2;
  zoom = 1;
  /** Screen size in CSS pixels, and canvas pixels per CSS pixel. */
  width = 360;
  height = 780;
  dpr = 1;
  /** Where on the screen (fraction of its height from the top) the camera point appears. */
  anchor = 0.6;
  /**
   * How far the ground has turned (clockwise, rad). The camera works in the surface frame,
   * which turns with the ground; the stars are fixed in space, so they turn the other way.
   */
  skyTurn = 0;
  shakeX = 0;
  shakeY = 0;
  private sinU = 1;
  private cosU = 0;

  /** Call after changing `up`. */
  refresh(): void {
    this.sinU = Math.sin(this.up);
    this.cosU = Math.cos(this.up);
  }

  get cx(): number {
    return this.width / 2 + this.shakeX;
  }

  get cy(): number {
    return this.height * this.anchor + this.shakeY;
  }

  /** World point → screen position in CSS pixels. */
  toScreen(wx: number, wy: number): [number, number] {
    const dx = wx - this.x;
    const dy = wy - this.y;
    const right = dx * this.sinU - dy * this.cosU;
    const upward = dx * this.cosU + dy * this.sinU;
    return [this.cx + right * this.zoom, this.cy - upward * this.zoom];
  }

  /** Screen position in CSS pixels → world point. */
  toWorld(sx: number, sy: number): [number, number] {
    const right = (sx - this.cx) / this.zoom;
    const upward = (this.cy - sy) / this.zoom;
    return [this.x + right * this.sinU + upward * this.cosU, this.y - right * this.cosU + upward * this.sinU];
  }

  /** Draw in world coordinates measured from the camera point: pass (x − camera.x, y − camera.y). */
  applyWorld(ctx: CanvasRenderingContext2D): void {
    const z = this.zoom * this.dpr;
    ctx.setTransform(z * this.sinU, -z * this.cosU, -z * this.cosU, -z * this.sinU, this.cx * this.dpr, this.cy * this.dpr);
  }

  /**
   * Draw in a local frame placed at world point (ox, oy) whose "up" points along world angle
   * upAngle. Local x runs to the right of up. With yDown the local y axis points down (for
   * images); otherwise it points up, so shapes can be drawn with "height" as y.
   */
  applyLocal(ctx: CanvasRenderingContext2D, ox: number, oy: number, upAngle: number, scale = 1, yDown = false): void {
    const [sx, sy] = this.toScreen(ox, oy);
    const z = this.zoom * scale * this.dpr;
    const d = upAngle - this.up;
    const c = Math.cos(d) * z;
    const s = Math.sin(d) * z;
    if (yDown) ctx.setTransform(c, -s, s, c, sx * this.dpr, sy * this.dpr);
    else ctx.setTransform(c, -s, -s, -c, sx * this.dpr, sy * this.dpr);
  }

  /** Plain screen space in CSS pixels. */
  applyScreen(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** Nearest and farthest distance from the planet's centre to anything on screen. */
  radialRange(): [number, number] {
    let far = 0;
    for (const [px, py] of this.corners()) {
      const [wx, wy] = this.toWorld(px, py);
      far = Math.max(far, Math.hypot(wx, wy));
    }
    const [sx, sy] = this.toScreen(0, 0);
    const qx = clamp(sx, 0, this.width);
    const qy = clamp(sy, 0, this.height);
    return [Math.hypot(qx - sx, qy - sy) / this.zoom, far];
  }

  /**
   * The stretch of the surface whose direction from the centre is on screen, widened by margin
   * metres, as arc positions on a body of base radius `radius` (Earth's unless given).
   */
  visibleArc(margin: number, radius = PLANET_RADIUS): Arc {
    const whole: Arc = radius === PLANET_RADIUS ? FULL_ARC : { s0: 0, s1: TAU * radius, full: true };
    const [sx, sy] = this.toScreen(0, 0);
    if (sx >= 0 && sx <= this.width && sy >= 0 && sy <= this.height) return whole;
    const base = Math.atan2(this.x, this.y);
    let lo = Infinity;
    let hi = -Infinity;
    for (const [px, py] of this.corners()) {
      const [wx, wy] = this.toWorld(px, py);
      const d = wrapAngle(Math.atan2(wx, wy) - base);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const s0 = (base + lo) * radius - margin;
    const s1 = (base + hi) * radius + margin;
    if (s1 - s0 >= TAU * radius) return whole;
    return { s0, s1, full: false };
  }

  private corners(): [number, number][] {
    return [
      [0, 0],
      [this.width, 0],
      [0, this.height],
      [this.width, this.height],
    ];
  }
}
