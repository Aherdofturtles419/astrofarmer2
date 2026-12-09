// The astronaut, drawn in code in the rocket's and launch site's style (astronaut.md, "Look"): a
// white suit, a dark reflective visor, a small backpack and a stripe in the accent colour of the
// design they last flew. A simple walk cycle, plus jump and fall poses; a marker when zoomed out.

import { ASTRONAUT } from '../config';
import type { RGB } from '../math/util';
import type { Camera } from './camera';
import type { RocketLight } from './light';
import { hexToRgb, shader } from './rocketDraw';
import { disc, line, poly, rect, type Ctx } from './shapes';

/** The astronaut as drawn: in the camera body's surface frame (the game fills this in each frame). */
export interface AstronautView {
  /** Where the feet are (surface frame). */
  x: number;
  y: number;
  /** +1 facing right, −1 facing left. */
  facing: number;
  /** Metres walked so far (the legs swing with it). */
  stride: number;
  /** How fast they are going along the ground, as a share of running speed (0..1): longer strides when running. */
  pace: number;
  grounded: boolean;
  /** Upward speed (m/s): the jump pose rises, the fall pose drops. */
  vh: number;
  /** Stripe colour ("#rrggbb"). */
  accent: string;
}

const SUIT: RGB = [236, 236, 233];
const SUIT_DARK: RGB = [196, 198, 200];
const VISOR: RGB = [26, 30, 44];
const PACK: RGB = [176, 180, 186];
const BOOT: RGB = [80, 82, 88];

/** Draw the astronaut standing on the ground with "up" away from the body's centre. */
export function drawAstronaut(ctx: Ctx, cam: Camera, a: AstronautView, light: RocketLight): void {
  const up = Math.atan2(a.y, a.x);
  // About 1.8 m tall: once smaller than a few pixels, the marker shows instead.
  if (ASTRONAUT.height * cam.zoom < 4) return;
  ctx.save();
  cam.applyLocal(ctx, a.x, a.y, up);
  // Facing left is the same drawing mirrored; the light's side mirrors with it.
  ctx.scale(a.facing, 1);
  const sh = shader({ light: light.light, side: light.side * a.facing });
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // The pose: legs and arms swing with the distance walked; in the air, one knee up.
  const swing = a.grounded ? Math.sin((a.stride / (1.1 + 0.6 * a.pace)) * Math.PI) * (0.35 + 0.25 * a.pace) * Math.min(1, a.pace * 4) : 0;
  const air = a.grounded ? 0 : a.vh > 0 ? 1 : -1;
  const hip = 0.9;
  const leg = 0.9;
  const legAt = (angle: number, bend: number): number[] => {
    // From the hip to the knee to the foot; `bend` lifts the foot behind.
    const kx = Math.sin(angle) * leg * 0.5;
    const ky = hip - Math.cos(angle) * leg * 0.5;
    const fx = kx + Math.sin(angle - bend) * leg * 0.5;
    const fy = ky - Math.cos(angle - bend) * leg * 0.5;
    return [0, hip, kx, ky, fx, fy];
  };
  // Standing, the legs stand a little apart.
  const stance = 0.12;
  const back = air ? legAt(-0.35, air > 0 ? -0.9 : -0.3) : legAt(-swing - stance, Math.max(0, swing) * 0.8);
  const front = air ? legAt(air > 0 ? 0.7 : 0.25, air > 0 ? 1.2 : 0.2) : legAt(swing + stance, Math.max(0, -swing) * 0.8);
  const shoulder = 1.4;
  const arm = (angle: number): number[] => [0, shoulder, Math.sin(angle) * 0.32, shoulder - Math.cos(angle) * 0.32, Math.sin(angle + 0.35) * 0.62, shoulder - Math.cos(angle + 0.35) * 0.62];
  const farArm = air ? (air > 0 ? 2.4 : 1.2) : swing * 0.9 - 0.1;
  const nearArm = air ? (air > 0 ? -2.4 : -1.2) : -swing * 0.9 + 0.1;

  // The far arm and leg first, a little darker.
  line(ctx, back, sh(SUIT_DARK, -0.2), 0.28);
  disc(ctx, back[4] + 0.04, back[5], 0.15, sh(BOOT));
  line(ctx, arm(farArm), sh(SUIT_DARK, -0.2), 0.19);

  // Backpack, body, stripe.
  rect(ctx, -0.52, 0.98, -0.2, 1.56, sh(PACK, -0.6));
  rect(ctx, -0.52, 1.5, -0.2, 1.56, sh(BOOT, -0.6));
  poly(ctx, [-0.27, 0.84, 0.27, 0.84, 0.3, 1.5, -0.28, 1.5], sh(SUIT, 0.1));
  rect(ctx, -0.275, 1.12, 0.285, 1.22, sh(hexToRgb(a.accent), 0.1));
  rect(ctx, -0.27, 0.84, 0.27, 0.92, sh(SUIT_DARK));

  // Near leg and arm.
  line(ctx, front, sh(SUIT, 0.3), 0.28);
  disc(ctx, front[4] + 0.04, front[5], 0.15, sh(BOOT, 0.3));
  line(ctx, arm(nearArm), sh(SUIT, 0.4), 0.19);

  // Helmet and visor (the visor faces forward, with a glint of the sky).
  disc(ctx, 0.02, 1.6, 0.3, sh(SUIT, 0.2));
  poly(ctx, [0.04, 1.46, 0.29, 1.5, 0.32, 1.7, 0.08, 1.8], sh(VISOR, 0.5, 1.4));
  line(ctx, [0.14, 1.7, 0.25, 1.66], 'rgba(220,235,255,0.55)', 0.04);
  ctx.restore();
}

/** When the astronaut is too small to see: a small marker over where they stand, with a ring in their stripe colour. */
export function drawAstronautMarker(ctx: Ctx, cam: Camera, a: AstronautView): void {
  if (ASTRONAUT.height * cam.zoom >= 12) return;
  const [x, y] = cam.toScreen(a.x, a.y);
  cam.applyScreen(ctx);
  ctx.beginPath();
  ctx.arc(x, y - 7, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(3,6,16,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y - 7, 2, 0, Math.PI * 2);
  ctx.fillStyle = a.accent;
  ctx.fill();
}
