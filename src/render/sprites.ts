import { Rng } from '../math/rng';
import { rgb, type RGB } from '../math/util';
import { BUSH_VARIANTS, CONIFER_VARIANTS, ROUND_VARIANTS } from '../world/vegetation';
import type { Camera } from './camera';
import { context2d, disc, makeCanvas, poly, rect, type Ctx } from './shapes';

/** Sprite pixels per metre at full size. */
export const SPRITE_RES = 8;

/**
 * A picture painted once and drawn many times. `levels` holds the picture at full size
 * and then at half, quarter, ... size ("mipmaps"): far-away copies use a small level,
 * which looks smoother and draws faster than shrinking the big one.
 */
export interface Sprite {
  levels: HTMLCanvasElement[];
  /** Pixel position of the anchor point (for trees, the base of the trunk) at full size. */
  ax: number;
  ay: number;
  /** Full-size pixels per metre. */
  res: number;
}

/** Halve a picture again and again, down to a few pixels. */
export function mipmap(canvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const levels = [canvas];
  let src = canvas;
  while (src.width > 8 && src.height > 8 && levels.length < 8) {
    const dst = makeCanvas(src.width / 2, src.height / 2);
    const ctx = context2d(dst);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, src.width / 2, src.height / 2);
    levels.push(dst);
    src = dst;
  }
  return levels;
}

/**
 * Draw a sprite standing at world point (wx, wy), its "up" along world angle upAngle,
 * `size` times its natural size. `flip` mirrors it left to right: the pictures are painted
 * lit from the left, so they are flipped when the Sun is on the right.
 */
export function drawSprite(
  ctx: Ctx,
  cam: Camera,
  sprite: Sprite,
  wx: number,
  wy: number,
  upAngle: number,
  size: number,
  flip = false,
): void {
  // Screen pixels covered by one full-size sprite pixel; pick the level that is at most 2× too big.
  let texel = (cam.zoom * cam.dpr * size) / sprite.res;
  let level = 0;
  while (texel < 0.5 && level < sprite.levels.length - 1) {
    texel *= 2;
    level++;
  }
  const f = 2 ** level;
  cam.applyLocal(ctx, wx, wy, upAngle, (size * f) / sprite.res, true);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(sprite.levels[level], -sprite.ax / f, -sprite.ay / f);
}

const TRUNK: RGB = [92, 62, 40];
const BACK_TINT: RGB = [0.68, 0.76, 0.84];
const NO_TINT: RGB = [1, 1, 1];

function mul(a: RGB, b: RGB): RGB {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

/** Paint art described in metres (x right, y up, origin at the anchor) into a new sprite. */
function makeSprite(a0: number, a1: number, b0: number, b1: number, draw: (ctx: Ctx) => void): Sprite {
  const canvas = makeCanvas((a1 - a0) * SPRITE_RES, (b1 - b0) * SPRITE_RES);
  const ctx = context2d(canvas);
  ctx.setTransform(SPRITE_RES, 0, 0, -SPRITE_RES, -a0 * SPRITE_RES, b1 * SPRITE_RES);
  draw(ctx);
  return { levels: mipmap(canvas), ax: -a0 * SPRITE_RES, ay: b1 * SPRITE_RES, res: SPRITE_RES };
}

function conifer(ctx: Ctx, tint: RGB, hue: RGB): void {
  const kk = mul(tint, hue);
  const ht = 27;
  rect(ctx, -1.0, 0, 1.0, ht * 0.3, rgb(TRUNK, tint));
  for (let i = 0; i < 3; i++) {
    const b0 = ht * (0.15 + 0.23 * i);
    const top = b0 + ht * (0.48 - 0.05 * i);
    const hw = ht * (0.25 - 0.05 * i);
    poly(ctx, [-hw, b0, hw, b0, 0, top], rgb([32, 96, 56], kk));
    poly(ctx, [-hw, b0, -hw * 0.1, b0, 0, top], rgb([50, 126, 70], kk));
  }
}

type PuffSpec = [number, number, number];

function roundTree(ctx: Ctx, tint: RGB, hue: RGB, puffs: readonly PuffSpec[]): void {
  const kk = mul(tint, hue);
  const ht = 22;
  rect(ctx, -1.1, 0, 1.1, ht * 0.52, rgb(TRUNK, tint));
  const cb = ht * 0.64;
  const rc = ht * 0.31;
  for (const [a, b, r] of puffs) disc(ctx, a * rc, cb + b * rc, r * rc * 1.06, rgb([44, 102, 42], kk));
  for (const [a, b, r] of puffs) disc(ctx, a * rc - 0.12 * rc, cb + b * rc + 0.12 * rc, r * rc * 0.86, rgb([74, 150, 56], kk));
  for (let i = 0; i < puffs.length; i += 2) {
    const [a, b, r] = puffs[i];
    disc(ctx, a * rc - 0.32 * rc, cb + b * rc + 0.3 * rc, r * rc * 0.42, rgb([122, 188, 78], kk));
  }
}

function bush(ctx: Ctx, w: number, hue: RGB): void {
  for (const [a, b, r] of [
    [-0.6, 0.6, 0.7],
    [0.5, 0.5, 0.75],
    [0, 1.0, 0.9],
  ] as const) {
    disc(ctx, a * w, b * w, r * w, rgb([52, 112, 44], hue));
  }
  disc(ctx, -0.3 * w, 1.25 * w, 0.45 * w, rgb([96, 166, 64], hue));
}

export interface SpriteSet {
  front: Sprite[];
  back: Sprite[];
}

/** Bushes are painted this wide (in metres); each bush instance scales it. */
export const BUSH_PAINT_WIDTH = 5;

/** All tree and bush pictures, painted once at start-up and reused for every tree in the world. */
export class TreeSprites {
  readonly conifer: SpriteSet = { front: [], back: [] };
  readonly round: SpriteSet = { front: [], back: [] };
  readonly bush: Sprite[] = [];

  constructor(seed: number) {
    const rng = new Rng(seed + 25);
    const hue = (): RGB => [rng.range(0.92, 1.08), rng.range(0.94, 1.06), rng.range(0.9, 1.1)];

    for (let v = 0; v < CONIFER_VARIANTS; v++) {
      const h = hue();
      this.conifer.front.push(makeSprite(-7.5, 7.5, -0.5, 28, (ctx) => conifer(ctx, NO_TINT, h)));
      this.conifer.back.push(makeSprite(-7.5, 7.5, -0.5, 28, (ctx) => conifer(ctx, BACK_TINT, h)));
    }
    const base: PuffSpec[] = [
      [0, 0, 1.0],
      [-0.6, -0.28, 0.72],
      [0.6, -0.22, 0.74],
      [-0.28, 0.48, 0.7],
      [0.32, 0.42, 0.66],
    ];
    for (let v = 0; v < ROUND_VARIANTS; v++) {
      const h = hue();
      const puffs = base.map(([a, b, r]): PuffSpec => [
        a + rng.range(-0.12, 0.12),
        b + rng.range(-0.12, 0.12),
        r * rng.range(0.9, 1.1),
      ]);
      this.round.front.push(makeSprite(-12.5, 12.5, -0.5, 25.5, (ctx) => roundTree(ctx, NO_TINT, h, puffs)));
      this.round.back.push(makeSprite(-12.5, 12.5, -0.5, 25.5, (ctx) => roundTree(ctx, BACK_TINT, h, puffs)));
    }
    for (let v = 0; v < BUSH_VARIANTS; v++) {
      const h = hue();
      this.bush.push(makeSprite(-8, 8, -0.5, 11.5, (ctx) => bush(ctx, BUSH_PAINT_WIDTH, h)));
    }
  }

  all(): Sprite[] {
    return [...this.conifer.front, ...this.conifer.back, ...this.round.front, ...this.round.back, ...this.bush];
  }
}
