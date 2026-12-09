import { surfaceLight } from '../world/light';
import { mix, rgb, type RGB } from '../math/util';
import type { RocketLight } from './light';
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

/**
 * Colours the rocket by the light: `u` is where a surface faces, from −1 (its left edge) to +1
 * (its right edge), on a round body seen side-on. The side towards the Sun is brighter.
 */
type Shade = (c: RGB, u?: number, k?: number) => string;

function shader(light: RocketLight): Shade {
  return (c, u = 0, k = 1) => {
    // Round things also look a little darker towards their edges, whatever the light.
    const facing = Math.max(0.15, 1 + 0.6 * u * light.side) * (1 - 0.12 * u * u);
    const m = surfaceLight(light.light, facing);
    return rgb(c, [k * m[0], k * m[1], k * m[2]]);
  };
}

/** A cylinder section, shaded in five strips from left to right. */
function cyl(ctx: Ctx, sh: Shade, a0: number, a1: number, b0: number, b1: number, base: RGB): void {
  const w = a1 - a0;
  for (let i = 0; i < 5; i++) {
    const u = (i + 0.5) / 5 * 2 - 1;
    // Overlap the strips slightly so no gaps show between them.
    rect(ctx, a0 + (w * i) / 5, b0, a0 + (w * (i + 1)) / 5 + (i < 4 ? 0.05 : 0), b1, sh(base, u));
  }
}

const BELL: RGB = [70, 72, 78];
const CAPSULE: RGB = [92, 96, 108];
const WINDOW: RGB = [160, 218, 245];
const TOWER: RGB = [205, 64, 44];

function drawBody(ctx: Ctx, sh: Shade): void {
  poly(ctx, [-4.6, B0 + 7, 0, B0 + 7, 0, B0, -6.6, B0], sh(BELL, -0.6)); // engine bell
  poly(ctx, [0, B0 + 7, 4.6, B0 + 7, 6.6, B0, 0, B0], sh(BELL, 0.6));
  cyl(ctx, sh, -W1, W1, B0 + 7, B0 + 54, WHITE);
  cyl(ctx, sh, -W1, 0, B0 + 38, B0 + 47, DARK);
  cyl(ctx, sh, 0, W1, B0 + 29, B0 + 38, DARK);
  cyl(ctx, sh, -W1, W1, B0 + 13, B0 + 16, ORANGE);
  poly(ctx, [-W1, B0 + 23, -W1 - 8.5, B0 + 5, -W1 - 8.5, B0 - 1, -W1, B0 + 7], sh(FIN, -1));
  poly(ctx, [W1, B0 + 23, W1 + 8.5, B0 + 5, W1 + 8.5, B0 - 1, W1, B0 + 7], sh(FIN, 1));
  poly(ctx, [-1.2, B0 + 20, 1.2, B0 + 20, 1.2, B0 + 1, -1.2, B0 + 1], sh(FIN, 0, 0.9));
  cyl(ctx, sh, -W1 - 0.5, W1 + 0.5, B0 + 54, B0 + 57, DARK);
  cyl(ctx, sh, -W2, W2, B0 + 57, B0 + 76, WHITE);
  cyl(ctx, sh, -W2, W2, B0 + 66, B0 + 68, DARK);
  poly(ctx, [-W2, B0 + 76, 0, B0 + 76, 0, B0 + 90, -3.0, B0 + 90], sh(CAPSULE, -0.6)); // capsule
  poly(ctx, [0, B0 + 76, W2, B0 + 76, 3.0, B0 + 90, 0, B0 + 90], sh(CAPSULE, 0.6));
  disc(ctx, -1.6, B0 + 81.5, 1.7, sh(WINDOW, -0.3)); // window
  rect(ctx, -1.7, B0 + 90, 1.7, B0 + 92.5, sh(DARK));
  line(ctx, [0, B0 + 92.5, 0, B0 + 101], sh(TOWER), 1.0); // escape tower
  poly(ctx, [-1.3, B0 + 99, 1.3, B0 + 99, 0, B0 + 104], sh(TOWER));
}

/** Exhaust flame below the engine bell. It flickers, and spreads wide in the thin air near space. */
function drawFlame(ctx: Ctx, throttle: number, vacuum: number, time: number): void {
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

/** The rocket, lit from the Sun's real direction (the flame makes its own light). */
export function drawRocket(ctx: Ctx, cam: Camera, rocket: RocketView, time: number, light: RocketLight): void {
  const [x, y] = rocket.pointAt(0, 0);
  cam.applyLocal(ctx, x, y, rocket.angle);
  if (rocket.throttle > 0.001) drawFlame(ctx, rocket.throttle, rocket.vacuum, time);
  drawBody(ctx, shader(light));
}
