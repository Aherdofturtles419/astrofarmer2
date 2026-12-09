import { ROCKET_HEIGHT } from '../config';
import { TAU } from '../math/util';
import type { RocketView } from './rocketView';
import type { Patch, Trajectory } from '../physics/trajectory';
import { formatDuration } from '../sim/clock';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';

/** One colour per patch of the predicted path: the current one, the next, the one after. */
const PATH_COLORS = ['rgba(255,214,102,0.95)', 'rgba(120,226,255,0.95)', 'rgba(255,140,220,0.95)'];
const PATH_SHADOW = 'rgba(10,14,30,0.4)';

function fmtAlt(m: number): string {
  if (Math.abs(m) >= 10000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m).toLocaleString('en-US')} m`;
}

/** One patch of the predicted path (number `patch`, 0 = the current one), as a line with a soft shadow so it shows up on bright sky too. */
export function drawTrajectory(ctx: Ctx, cam: Camera, traj: Trajectory, patch = 0): void {
  const pts = traj.points;
  if (pts.length < 4) return;
  cam.applyWorld(ctx);
  const path = new Path2D();
  path.moveTo(pts[0] - cam.x, pts[1] - cam.y);
  for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i] - cam.x, pts[i + 1] - cam.y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PATH_SHADOW;
  ctx.lineWidth = 4 / cam.zoom;
  ctx.stroke(path);
  ctx.strokeStyle = PATH_COLORS[patch % PATH_COLORS.length];
  ctx.lineWidth = 1.8 / cam.zoom;
  ctx.stroke(path);
  ctx.lineCap = 'butt';
}

function label(ctx: Ctx, text: string, x: number, y: number, color: string): void {
  ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(3,6,16,0.75)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function marker(ctx: Ctx, x: number, y: number, pointUp: boolean, color: string): void {
  const s = 6;
  ctx.beginPath();
  if (pointUp) {
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y + s * 0.7);
    ctx.lineTo(x - s, y + s * 0.7);
  } else {
    ctx.moveTo(x, y + s);
    ctx.lineTo(x + s, y - s * 0.7);
    ctx.lineTo(x - s, y - s * 0.7);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(3,6,16,0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fill();
}

/** A small ring where the path crosses into another sphere of influence. */
function ring(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(3,6,16,0.75)';
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** The widest the patch's drawn points spread, in metres. */
function patchSize(traj: Patch): number {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < traj.points.length; i += 2) {
    x0 = Math.min(x0, traj.points[i]);
    x1 = Math.max(x1, traj.points[i]);
    y0 = Math.min(y0, traj.points[i + 1]);
    y1 = Math.max(y1, traj.points[i + 1]);
  }
  return Math.max(x1 - x0, y1 - y0, 0);
}

/**
 * Ap / Pe markers with their heights, the impact cross, and where the patch ends: "Moon
 * encounter", "Leave Moon SOI", with countdowns. In screen space.
 */
export function drawMarkers(ctx: Ctx, cam: Camera, traj: Patch, first = true): void {
  cam.applyScreen(ctx);
  // A later patch that is small on screen (a flyby seen from far out) keeps its markers but not
  // their words, which would pile up; zoom in, or tap the body, to read them.
  const words = first || patchSize(traj) * cam.zoom > 90;
  if (traj.apoapsis) {
    const [x, y] = cam.toScreen(traj.apoapsis.x, traj.apoapsis.y);
    marker(ctx, x, y, true, '#8fd8ff');
    if (words) label(ctx, `Ap ${fmtAlt(traj.apoapsis.altitude)}`, x + 9, y, '#cdeeff');
  }
  if (traj.periapsis) {
    const [x, y] = cam.toScreen(traj.periapsis.x, traj.periapsis.y);
    marker(ctx, x, y, false, '#ffb26b');
    if (words) label(ctx, `Pe ${fmtAlt(traj.periapsis.altitude)}`, x + 9, y, '#ffe2c4');
  }
  const n = traj.points.length;
  if ((traj.end === 'enter' || traj.end === 'exit') && traj.next && n >= 2) {
    const [x, y] = cam.toScreen(traj.points[n - 2], traj.points[n - 1]);
    ring(ctx, x, y, '#78e2ff');
    const what = traj.end === 'enter' ? `${traj.next.name} encounter` : `Leave ${traj.body.name} SOI`;
    if (words) label(ctx, `${what} · ${formatDuration(traj.endTime)}`, x + 9, y, '#c8f2ff');
  }
  if (traj.impact) {
    const [x, y] = cam.toScreen(traj.impact.x, traj.impact.y);
    label(ctx, `Impact in ${formatDuration(traj.impact.time)}`, x + 10, y, '#ffc2ba');
    ctx.lineCap = 'round';
    for (const [w, c] of [
      [5, 'rgba(3,6,16,0.75)'],
      [2.4, '#ff6b5b'],
    ] as const) {
      ctx.lineWidth = w;
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x + 6, y - 6);
      ctx.lineTo(x - 6, y + 6);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
}

/** When the rocket is too small to see, mark it with an arrow pointing where its nose points. */
export function drawRocketMarker(ctx: Ctx, cam: Camera, rocket: RocketView): void {
  if (ROCKET_HEIGHT * cam.zoom > 18 || rocket.crashed) return;
  const [x, y] = cam.toScreen(rocket.x, rocket.y);
  const rel = rocket.angle - cam.up;
  cam.applyScreen(ctx);
  ctx.translate(x, y);
  ctx.rotate(-rel);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(3,6,16,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fill();
}

/**
 * The attitude dial at the bottom of the screen: sky above and ground below the local
 * horizon, the rocket's nose direction, and a ring marking the direction of travel.
 */
export function drawDial(ctx: Ctx, cam: Camera, rocket: RocketView, safeBottom: number, flying: boolean, airless: boolean): void {
  const r = 31;
  const cx = cam.width / 2 + 42;
  const cy = cam.height - safeBottom - 51;
  cam.applyScreen(ctx);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();
  // Blue sky over brown ground, or black sky over grey ground on a body with no air.
  ctx.fillStyle = airless ? 'rgba(14,18,34,0.85)' : 'rgba(48,96,168,0.8)';
  ctx.fillRect(cx - r, cy - r, r * 2, r);
  ctx.fillStyle = airless ? 'rgba(120,120,116,0.85)' : 'rgba(112,78,46,0.8)';
  ctx.fillRect(cx - r, cy, r * 2, r);
  ctx.fillStyle = 'rgba(230,240,255,0.65)';
  ctx.fillRect(cx - r, cy - 0.6, r * 2, 1.2);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = 'rgba(143,176,214,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const up = rocket.localUp;
  // Direction of travel (prograde), as a small ring with three ticks: relative to the ground
  // in the air, relative to the stars (the orbit) above it.
  const speed = Math.hypot(rocket.navVx, rocket.navVy);
  if (flying && speed > 0.5) {
    const rel = Math.atan2(rocket.navVy, rocket.navVx) - up;
    const px = cx - Math.sin(rel) * r * 0.72;
    const py = cy - Math.cos(rel) * r * 0.72;
    ctx.strokeStyle = '#b6ff6b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, TAU);
    ctx.moveTo(px - 4.2, py);
    ctx.lineTo(px - 7.5, py);
    ctx.moveTo(px + 4.2, py);
    ctx.lineTo(px + 7.5, py);
    ctx.moveTo(px, py - 4.2);
    ctx.lineTo(px, py - 7.5);
    ctx.stroke();
  }

  // The nose.
  const rel = rocket.angle - up;
  ctx.translate(cx, cy);
  ctx.rotate(-rel);
  ctx.beginPath();
  ctx.moveTo(0, -r + 5);
  ctx.lineTo(5, -r + 15);
  ctx.lineTo(1.6, -r + 13);
  ctx.lineTo(1.6, 9);
  ctx.lineTo(-1.6, 9);
  ctx.lineTo(-1.6, -r + 13);
  ctx.lineTo(-5, -r + 15);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(3,6,16,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fill();
}

/** Darkened corners, like the concept art. Painted once per screen size. */
export function makeVignette(width: number, height: number, dpr: number): HTMLCanvasElement {
  const canvas = makeCanvas(width * dpr, height * dpr);
  const ctx = context2d(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.02)');
  g.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}
