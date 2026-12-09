import { surfaceLight } from '../world/light';
import { mix, rgb, type RGB } from '../math/util';
import { radiusAt, type Paint, type PlacedPart } from '../vessel/design';
import type { RocketLight } from './light';
import type { RocketView } from './rocketView';
import type { Camera } from './camera';
import { disc, line, poly, rect, type Ctx } from './shapes';

// Vessels drawn part by part in the prototype's house style (design/systems/rocket-parts.md):
// white bodies with black roll-pattern bands, dark engine bells, a silver-grey capsule, red fins.
// Each part is drawn in the vessel's own frame: a = metres to the right of its axis, b = metres
// up from its lowest point.

const WHITE: RGB = [236, 236, 233];
const DARK: RGB = [44, 46, 52];
const ORANGE: RGB = [232, 120, 40];
const BELL: RGB = [70, 72, 78];
const CAPSULE: RGB = [92, 96, 108];
const WINDOW: RGB = [160, 218, 245];
const GOLD: RGB = [214, 170, 70];
const PANEL: RGB = [40, 70, 140];
const LEG: RGB = [150, 152, 158];

/** A design's paint as RGB: the colour of its bodies (WHITE in the prototype) and of its accents (fins, the lowest tank's band). */
export interface Palette {
  body: RGB;
  accent: RGB;
}

/** "#d64e2a" → [214, 78, 42]. */
export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [255, 255, 255];
}

const palettes = new Map<string, Palette>();
export function paletteOf(paint: Paint): Palette {
  const key = `${paint.body}${paint.accent}`;
  let p = palettes.get(key);
  if (!p) {
    p = { body: hexToRgb(paint.body), accent: hexToRgb(paint.accent) };
    palettes.set(key, p);
  }
  return p;
}

/**
 * Colours the rocket by the light: `u` is where a surface faces, from −1 (its left edge) to +1
 * (its right edge), on a round body seen side-on. The side towards the Sun is brighter.
 */
export type Shade = (c: RGB, u?: number, k?: number) => string;

export function shader(light: RocketLight): Shade {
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
    const u = ((i + 0.5) / 5) * 2 - 1;
    // Overlap the strips slightly so no gaps show between them.
    rect(ctx, a0 + (w * i) / 5, b0, a0 + (w * (i + 1)) / 5 + (i < 4 ? 0.02 * w : 0), b1, sh(base, u));
  }
}

/** A section that narrows or widens from radius r0 at b0 to r1 at b1 (a cone or frustum), in five strips. */
function cone(ctx: Ctx, sh: Shade, a: number, b0: number, b1: number, r0: number, r1: number, base: RGB): void {
  for (let i = 0; i < 5; i++) {
    const t0 = (i / 5) * 2 - 1;
    const t1 = ((i + 1) / 5) * 2 - 1 + (i < 4 ? 0.02 : 0);
    const u = (t0 + t1) / 2;
    poly(ctx, [a + t0 * r0, b0, a + t1 * r0, b0, a + t1 * r1, b1, a + t0 * r1, b1], sh(base, u));
  }
}

/** A thin dark line where two parts meet, so a stack reads as separate parts. */
function seam(ctx: Ctx, sh: Shade, a: number, b: number, r: number): void {
  const t = Math.min(0.12, 0.04 * r + 0.03);
  rect(ctx, a - r, b - t / 2, a + r, b + t / 2, sh(DARK, 0, 0.8));
}

/** Tanks carry roll-pattern bands; which pattern depends on the part's place, so a stack varies. */
function drawTank(ctx: Ctx, sh: Shade, p: PlacedPart, lowest: boolean, pal: Palette): void {
  const r = p.def.diameterBottom / 2;
  const { a, b0, b1 } = p;
  const h = b1 - b0;
  cyl(ctx, sh, a - r, a + r, b0, b1, pal.body);
  if (h >= 3) {
    // The checker of the prototype: one dark quarter on the left, one lower down on the right.
    const q = h * 0.17;
    const top = b1 - h * 0.18;
    cyl(ctx, sh, a - r, a, top - q, top, DARK);
    cyl(ctx, sh, a, a + r, top - 2 * q, top - q, DARK);
  }
  cyl(ctx, sh, a - r, a + r, b1 - Math.min(0.35, h * 0.06), b1, DARK);
  if (lowest) cyl(ctx, sh, a - r, a + r, b0 + h * 0.12, b0 + h * 0.12 + Math.max(0.2, h * 0.05), pal.accent);
}

function drawEngine(ctx: Ctx, sh: Shade, p: PlacedPart): void {
  const r = p.def.diameterBottom / 2;
  const { a, b0, b1 } = p;
  const h = b1 - b0;
  const mount = b1 - h * 0.3;
  cone(ctx, sh, a, mount, b1, r * 0.55, r, DARK); // thrust structure
  cone(ctx, sh, a, b0, mount, r * 0.85, r * 0.3, BELL); // the bell, widest at the bottom
  // A vacuum engine's bell is longer and thinner-walled: a light rim at its lip.
  if (p.def.veSeaLevel < p.def.veVacuum * 0.6) rect(ctx, a - r * 0.85, b0, a + r * 0.85, b0 + h * 0.05, sh(LEG, 0, 0.9));
}

function drawCapsule(ctx: Ctx, sh: Shade, p: PlacedPart): void {
  const r = p.def.diameterBottom / 2;
  const { a, b0, b1 } = p;
  const h = b1 - b0;
  cone(ctx, sh, a, b0, b1 - h * 0.12, r, r * 0.42, CAPSULE);
  rect(ctx, a - r * 0.42, b1 - h * 0.12, a + r * 0.42, b1, sh(DARK));
  disc(ctx, a - r * 0.3, b0 + h * 0.42, r * 0.22, sh(WINDOW, -0.3));
}

function drawProbe(ctx: Ctx, sh: Shade, p: PlacedPart): void {
  const r = p.def.diameterBottom / 2;
  const { a, b0, b1 } = p;
  cyl(ctx, sh, a - r, a + r, b0, b1, CAPSULE);
  cyl(ctx, sh, a - r, a + r, b0 + (b1 - b0) * 0.35, b0 + (b1 - b0) * 0.65, GOLD);
  disc(ctx, a, b1 - (b1 - b0) * 0.18, Math.min(0.12, r * 0.1), 'rgb(120,255,140)');
}

function drawSidePart(ctx: Ctx, sh: Shade, p: PlacedPart, pal: Palette): void {
  const s = p.side;
  const { a, b0, b1 } = p;
  const h = b1 - b0;
  const reach = p.def.reach;
  const tip = a + s * reach;
  switch (p.def.kind) {
    case 'fins':
      // Swept back, like the prototype's: root along the body, tip lower down.
      poly(ctx, [a, b1, tip, b0 + h * 0.25, tip, b0, a, b0 + h * 0.15], sh(pal.accent, s));
      break;
    case 'legs':
      line(ctx, [a, b1, tip, b0 + 0.15], sh(LEG, s), Math.max(0.12, reach * 0.12));
      line(ctx, [a, b0 + h * 0.45, tip, b0 + 0.15], sh(LEG, s, 0.8), Math.max(0.08, reach * 0.07));
      rect(ctx, tip - 0.35, b0, tip + 0.35, b0 + 0.15, sh(DARK));
      break;
    case 'parachute':
      cyl(ctx, sh, Math.min(a, tip), Math.max(a, tip), b0, b1, ORANGE);
      break;
    case 'solar':
      rect(ctx, Math.min(a, a + s * 0.2), b0 + h * 0.4, Math.max(a, a + s * 0.2), b0 + h * 0.6, sh(LEG));
      rect(ctx, Math.min(a + s * 0.2, tip), b0, Math.max(a + s * 0.2, tip), b1, sh(PANEL, s));
      break;
    case 'battery':
      cyl(ctx, sh, Math.min(a, tip), Math.max(a, tip), b0, b1, GOLD);
      break;
    case 'sideDecoupler':
      cyl(ctx, sh, Math.min(a, tip), Math.max(a, tip), b0, b1, DARK);
      break;
    default:
      // Reaction wheel and anything new: a dark box.
      cyl(ctx, sh, Math.min(a, tip), Math.max(a, tip), b0, b1, CAPSULE);
  }
}

/** Draw one stack part. */
function drawStackPart(ctx: Ctx, sh: Shade, p: PlacedPart, lowestTank: boolean, pal: Palette): void {
  const { a, b0, b1, def } = p;
  const WHITE = pal.body;
  switch (def.kind) {
    case 'tank':
      drawTank(ctx, sh, p, lowestTank, pal);
      break;
    case 'engine':
      drawEngine(ctx, sh, p);
      break;
    case 'capsule':
      drawCapsule(ctx, sh, p);
      break;
    case 'probe':
      drawProbe(ctx, sh, p);
      break;
    case 'decoupler':
      cyl(ctx, sh, a - def.diameterBottom / 2 - 0.05, a + def.diameterBottom / 2 + 0.05, b0, b1, DARK);
      break;
    case 'adapter':
      cone(ctx, sh, a, b0, b1, def.diameterBottom / 2, def.diameterTop / 2, WHITE);
      break;
    case 'nose':
      cone(ctx, sh, a, b0, b1 - (b1 - b0) * 0.12, def.diameterBottom / 2, def.diameterBottom * 0.06, WHITE);
      cone(ctx, sh, a, b1 - (b1 - b0) * 0.12, b1, def.diameterBottom * 0.06, 0.01, DARK);
      break;
    default:
      cyl(ctx, sh, a - radiusAt(def, 0), a + radiusAt(def, 0), b0, b1, WHITE);
  }
}

/** All the parts: side parts behind the stack, then the stack bottom to top with seams between. */
function drawParts(ctx: Ctx, sh: Shade, parts: readonly PlacedPart[], pal: Palette): void {
  for (const p of parts) if (!p.def.stack) drawSidePart(ctx, sh, p, pal);
  let lowest: PlacedPart | null = null;
  for (const p of parts) if (p.def.kind === 'tank' && (!lowest || p.b0 < lowest.b0)) lowest = p;
  for (const p of parts) if (p.def.stack) drawStackPart(ctx, sh, p, p === lowest, pal);
  for (const p of parts) {
    if (p.def.stack && p.def.kind !== 'engine' && p.def.diameterBottom > 0) seam(ctx, sh, p.a, p.b0, p.def.diameterBottom / 2);
  }
}

/** Exhaust flame below the engine bell. It flickers, and spreads wide in the thin air near space. */
function drawFlame(ctx: Ctx, throttle: number, vacuum: number, time: number, exit: number): void {
  const flicker = 0.9 + 0.07 * Math.sin(time * 53) * Math.sin(time * 37 + 1.3) + 0.06 * (Math.random() - 0.5);
  // Sized from the bell's mouth: the prototype's flame was drawn for a 5.4 m one.
  const k = exit / 5.4;
  const len = (14 + 30 * throttle) * k * flicker * mix(1, 1.3, vacuum);
  const spread = mix(0.12, 0.62, vacuum);
  const B0 = 0;
  const half = exit + spread * len * 0.55;
  const tip = B0 - len;

  // Soft additive glow around the nozzle.
  ctx.globalCompositeOperation = 'lighter';
  const glowR = (10 + 18 * throttle) * k;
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

/**
 * Open (or opening) parachutes: a canopy streaming out behind the vessel, away from its motion
 * through the air, on lines tied to the parachute part. Its size grows as it opens. Landed or
 * barely moving, the canopies lie collapsed and aren't drawn. Torn ones are gone.
 */
function drawCanopies(ctx: Ctx, sh: Shade, rocket: RocketView): void {
  if (rocket.landed) return;
  // Air motion in the vessel's own frame (a to the right, b along the nose).
  const sa = Math.sin(rocket.angle);
  const ca = Math.cos(rocket.angle);
  const ua = rocket.vx * sa - rocket.vy * ca;
  const ub = rocket.vx * ca + rocket.vy * sa;
  const speed = Math.hypot(ua, ub);
  if (speed < 0.5) return;
  // The canopies trail behind: opposite the motion.
  const da = -ua / speed;
  const db = -ub / speed;
  for (const p of rocket.parts.parts) {
    if (p.chute <= 0) continue;
    const r = Math.max(0.3, Math.sqrt((p.def.chuteArea * p.chute) / Math.PI));
    const ta = p.side < 0 ? p.a0 : p.a1;
    const tb = p.b1;
    const dist = 1.5 + 2.2 * r;
    const ca2 = ta + da * dist;
    const cb2 = tb + db * dist;
    // Across the canopy.
    const ea = -db;
    const eb = da;
    const pts: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * Math.PI;
      pts.push(ca2 + ea * r * Math.cos(t) + da * r * 0.55 * Math.sin(t), cb2 + eb * r * Math.cos(t) + db * r * 0.55 * Math.sin(t));
    }
    const lw = Math.max(0.04, r * 0.015);
    line(ctx, [ta, tb, ca2 + ea * r, cb2 + eb * r], 'rgba(230,230,225,0.8)', lw);
    line(ctx, [ta, tb, ca2 - ea * r, cb2 - eb * r], 'rgba(230,230,225,0.8)', lw);
    line(ctx, [ta, tb, ca2, cb2], 'rgba(230,230,225,0.6)', lw);
    poly(ctx, pts, sh(ORANGE));
    // A white band round the middle of the canopy.
    const band: number[] = [];
    for (let i = 4; i <= 8; i++) {
      const t = (i / 12) * Math.PI;
      band.push(ca2 + ea * r * Math.cos(t) + da * r * 0.55 * Math.sin(t), cb2 + eb * r * Math.cos(t) + db * r * 0.55 * Math.sin(t));
    }
    band.push(ca2 - ea * r * 0.5 * 0.9, cb2 - eb * r * 0.5 * 0.9, ca2 + ea * r * 0.5 * 0.9, cb2 + eb * r * 0.5 * 0.9);
    poly(ctx, band, sh(WHITE));
  }
}

/** The vessel, lit from the Sun's real direction (the flames make their own light). */
export function drawRocket(ctx: Ctx, cam: Camera, rocket: RocketView, time: number, light: RocketLight): void {
  const [x, y] = rocket.pointAt(0, 0);
  cam.applyLocal(ctx, x, y, rocket.angle);
  const parts = rocket.parts.parts;
  if (rocket.thrustShare > 0.001) {
    for (const e of parts) {
      if (!e.lit) continue;
      ctx.save();
      ctx.translate(e.a, e.b0);
      drawFlame(ctx, rocket.thrustShare, rocket.vacuum, time, (e.def.diameterBottom / 2) * 0.8);
      ctx.restore();
    }
  }
  const sh = shader(light);
  drawCanopies(ctx, sh, rocket);
  drawParts(ctx, sh, parts, paletteOf(rocket.parts.paint));
}

/** Even light for the editor: a bright sky, and the Sun from the upper right. */
const EDITOR_LIGHT: RocketLight = {
  light: { sun: undefined as never, direct: [0.55, 0.55, 0.55], sky: [0.62, 0.62, 0.62], night: [0, 0, 0] },
  side: 0.5,
};

/**
 * Draw laid-out parts (a design in the editor, or its picture in the library) in the current
 * transform, which must map design coordinates (a right, b up, in metres) to the canvas. Lit
 * evenly from the upper right.
 */
export function drawDesignParts(ctx: Ctx, parts: readonly PlacedPart[], paint: Paint): void {
  drawParts(ctx, shader(EDITOR_LIGHT), parts, paletteOf(paint));
}
