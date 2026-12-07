// Tiny drawing helpers for hand-made art described in "local" coordinates:
// a runs to the right, b runs up (the camera's applyLocal sets that up).

import { TAU } from '../math/util';

export type Ctx = CanvasRenderingContext2D;

export function rect(ctx: Ctx, a0: number, b0: number, a1: number, b1: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(a0, b0, a1 - a0, b1 - b0);
}

/** Filled polygon from a flat list of points: [a0, b0, a1, b1, ...]. */
export function poly(ctx: Ctx, pts: readonly number[], color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fill();
}

export function disc(ctx: Ctx, a: number, b: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(a, b, r, 0, TAU);
  ctx.fill();
}

/** Open polyline from a flat list of points. */
export function line(ctx: Ctx, pts: readonly number[], color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return ctx;
}
