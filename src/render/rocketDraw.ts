import { ATMOSPHERE_HEIGHT } from '../config';
import { mix, rgb, smoothstep, type RGB } from '../math/util';
import type { RocketView } from './rocketView';
import type { Camera } from './camera';
import { disc, line, poly, rect, type Ctx } from './shapes';

// The rocket from the concept art, in its own frame: a = metres to the right of the
// rocket's axis, b = metres up from the fin tips. (render.py drew it 9 m higher, on the pad.)

const WHITE: RGB = [236, 236, 233];
const DARK: RGB = [44, 46, 52];
const ORANGE: RGB = [232, 120, 40];
const FIN: RGB = [214, 78, 42];
const W1 = 8.5;
const W2 = 7.0;
const B0 = 1;

/** A cylinder section with simple shading: darker on the right, a highlight stripe on the left. */
function cyl(ctx: Ctx, a0: number, a1: number, b0: number, b1: number, base: RGB): void {
  const w = a1 - a0;
  rect(ctx, a0, b0, a1, b1, rgb(base));
  rect(ctx, a0 + 0.62 * w, b0, a1, b1, rgb(base, 0.9));
  rect(ctx, a0 + 0.84 * w, b0, a1, b1, rgb(base, 0.8));
  rect(ctx, a0 + 0.14 * w, b0, a0 + 0.26 * w, b1, rgb(base, 1.06));
}

function drawBody(ctx: Ctx): void {
  poly(ctx, [-4.6, B0 + 7, 4.6, B0 + 7, 6.6, B0, -6.6, B0], 'rgb(70,72,78)'); // engine bell
  poly(ctx, [1.5, B0 + 7, 4.6, B0 + 7, 6.6, B0, 3.0, B0], 'rgb(52,54,60)');
  cyl(ctx, -W1, W1, B0 + 7, B0 + 54, WHITE);
  cyl(ctx, -W1, 0, B0 + 38, B0 + 47, DARK);
  cyl(ctx, 0, W1, B0 + 29, B0 + 38, DARK);
  cyl(ctx, -W1, W1, B0 + 13, B0 + 16, ORANGE);
  poly(ctx, [-W1, B0 + 23, -W1 - 8.5, B0 + 5, -W1 - 8.5, B0 - 1, -W1, B0 + 7], rgb(FIN));
  poly(ctx, [W1, B0 + 23, W1 + 8.5, B0 + 5, W1 + 8.5, B0 - 1, W1, B0 + 7], rgb(FIN, 0.8));
  poly(ctx, [-1.2, B0 + 20, 1.2, B0 + 20, 1.2, B0 + 1, -1.2, B0 + 1], rgb(FIN, 0.9));
  cyl(ctx, -W1 - 0.5, W1 + 0.5, B0 + 54, B0 + 57, DARK);
  cyl(ctx, -W2, W2, B0 + 57, B0 + 76, WHITE);
  cyl(ctx, -W2, W2, B0 + 66, B0 + 68, DARK);
  poly(ctx, [-W2, B0 + 76, W2, B0 + 76, 3.0, B0 + 90, -3.0, B0 + 90], 'rgb(92,96,108)'); // capsule
  poly(ctx, [2.0, B0 + 76, W2, B0 + 76, 3.0, B0 + 90, 1.0, B0 + 90], 'rgb(72,76,88)');
  disc(ctx, -1.6, B0 + 81.5, 1.7, 'rgb(160,218,245)'); // window
  rect(ctx, -1.7, B0 + 90, 1.7, B0 + 92.5, rgb(DARK));
  line(ctx, [0, B0 + 92.5, 0, B0 + 101], 'rgb(205,64,44)', 1.0); // escape tower
  poly(ctx, [-1.3, B0 + 99, 1.3, B0 + 99, 0, B0 + 104], 'rgb(205,64,44)');
}

/** Exhaust flame below the engine bell. It flickers, and spreads wide in the thin air near space. */
function drawFlame(ctx: Ctx, throttle: number, altitude: number, time: number): void {
  const vacuum = smoothstep(0.4 * ATMOSPHERE_HEIGHT, ATMOSPHERE_HEIGHT, altitude);
  const flicker = 0.9 + 0.07 * Math.sin(time * 53) * Math.sin(time * 37 + 1.3) + 0.06 * (Math.random() - 0.5);
  const len = (14 + 30 * throttle) * flicker * mix(1, 1.3, vacuum);
  const exit = 5.4;
  const spread = mix(0.12, 0.62, vacuum);
  const half = exit + spread * len * 0.55;
  const tip = B0 - len;

  // Soft additive glow around the nozzle.
  ctx.globalCompositeOperation = 'lighter';
  const glowR = 10 + 18 * throttle;
  const glow = ctx.createRadialGradient(0, B0 - len * 0.25, 0, 0, B0 - len * 0.25, glowR);
  glow.addColorStop(0, `rgba(255,170,80,${(0.42 * throttle).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-glowR, B0 - len * 0.25 - glowR, glowR * 2, glowR * 2);
  ctx.globalCompositeOperation = 'source-over';

  const outer = ctx.createLinearGradient(0, B0, 0, tip);
  outer.addColorStop(0, 'rgba(255,248,220,0.95)');
  outer.addColorStop(0.22, 'rgba(255,214,110,0.9)');
  outer.addColorStop(0.6, 'rgba(255,140,50,0.62)');
  outer.addColorStop(1, 'rgba(230,60,30,0)');
  ctx.fillStyle = outer;
  const plume = new Path2D();
  plume.moveTo(-exit, B0);
  plume.bezierCurveTo(-half, B0 - len * 0.4, -half * 0.45, B0 - len * 0.85, 0, tip);
  plume.bezierCurveTo(half * 0.45, B0 - len * 0.85, half, B0 - len * 0.4, exit, B0);
  plume.closePath();
  // In air the flame is painted normally; near space it glows (added light), so it stays bright against black.
  ctx.globalAlpha = mix(1, 0.35, vacuum);
  ctx.fill(plume);
  if (vacuum > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.75 * vacuum;
    ctx.fill(plume);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;

  const coreLen = len * 0.42;
  const core = ctx.createLinearGradient(0, B0, 0, B0 - coreLen);
  core.addColorStop(0, 'rgba(255,255,245,0.95)');
  core.addColorStop(1, 'rgba(255,230,150,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(-exit * 0.62, B0);
  ctx.quadraticCurveTo(-exit * 0.5, B0 - coreLen * 0.6, 0, B0 - coreLen);
  ctx.quadraticCurveTo(exit * 0.5, B0 - coreLen * 0.6, exit * 0.62, B0);
  ctx.closePath();
  ctx.fill();
}

export function drawRocket(ctx: Ctx, cam: Camera, rocket: RocketView, time: number): void {
  const [x, y] = rocket.pointAt(0, 0);
  cam.applyLocal(ctx, x, y, rocket.angle);
  if (rocket.throttle > 0.001) drawFlame(ctx, rocket.throttle, rocket.altitude, time);
  drawBody(ctx);
}
