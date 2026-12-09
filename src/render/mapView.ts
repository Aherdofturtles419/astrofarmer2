// The map: a clean diagram of the system (systems/ui-mobile.md, "The camera"). Bodies as discs
// with their names, their orbital paths as faint lines, each moon's sphere of influence as a
// dashed circle, and ghosts: where a body will be when the predicted path gets near it.
//
// Everything is drawn in the camera body's surface frame, like the rest of the game; the map
// camera turns with the stars, so on screen nothing turns.

import { formatDuration } from '../sim/clock';
import { TAU } from '../math/util';
import { ellipseState, type StateVec } from '../physics/orbit';
import type { Ghost } from '../physics/ghosts';
import { toSurface } from '../world/arc';
import type { Body } from '../world/system';
import type { PlacedBody } from './bodies';
import type { Camera } from './camera';
import type { Ctx } from './shapes';
import { formatDistance } from '../ui/hud';

/** A ghost placed in the camera's frame. */
export interface PlacedGhost extends Ghost {
  x: number;
  y: number;
}

/**
 * A vessel or the astronaut as an icon on the map (ui-mobile.md, "Map"), placed in the camera's
 * frame. Tapping one picks it; the picked one shows its name (and the game a SWITCH TO button).
 */
export interface MapMark {
  x: number;
  y: number;
  name: string;
  kind: 'vessel' | 'debris' | 'astronaut';
  /** Accent colour (the astronaut's suit stripe). */
  accent: string;
  picked: boolean;
}

const ORBIT_POINTS = 240;
const FONT = '600 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Text with a dark outline, so it reads on anything. */
export function mapLabel(ctx: Ctx, text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left'): void {
  ctx.font = FONT;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(3,6,16,0.8)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** The ghost's caption: "Moon encounter in 25 min", or "Moon: miss 30 km, 4 min early". */
export function ghostText(g: Ghost): string {
  if (g.encounter) return `${g.body.name} encounter in ${formatDuration(g.time)}`;
  const when = Math.abs(g.early) < 30 ? 'on time' : `${formatDuration(Math.abs(g.early))} ${g.early > 0 ? 'early' : 'late'}`;
  return `${g.body.name}: miss ${formatDistance(g.miss)}, ${when}`;
}

/** Where each body is in the camera's frame: the camera's body at the origin, the others as placed. */
function placer(ref: Body, others: readonly PlacedBody[]): (b: Body) => [number, number] {
  return (b) => {
    if (b === ref) return [0, 0];
    const p = others.find((o) => o.body === b);
    return p ? [p.x, p.y] : [0, 0];
  };
}

export class MapView {
  /** Each body's orbital path round its parent (parent's space frame), worked out once. */
  private readonly orbits = new Map<string, Float64Array>();

  private orbitOf(body: Body): Float64Array {
    let pts = this.orbits.get(body.id);
    if (!pts) {
      const o = body.def.orbit!;
      const mu = body.parent!.mu;
      const period = 2 * Math.PI * Math.sqrt(o.semiMajorAxis ** 3 / mu);
      pts = new Float64Array(2 * (ORBIT_POINTS + 1));
      const s: StateVec = { x: 0, y: 0, vx: 0, vy: 0 };
      for (let i = 0; i <= ORBIT_POINTS; i++) {
        ellipseState(o.semiMajorAxis, o.eccentricity, o.argPeriapsis, 0, mu, (i / ORBIT_POINTS) * period, s);
        pts[2 * i] = s.x;
        pts[2 * i + 1] = s.y;
      }
      this.orbits.set(body.id, pts);
    }
    return pts;
  }

  /**
   * Orbital paths and spheres of influence, under the bodies. `ref` is the camera's body (at the
   * origin), `others` the rest, placed; `turn` how far ref's surface frame has turned.
   */
  drawOrbits(ctx: Ctx, cam: Camera, ref: Body, others: readonly PlacedBody[], turn: number, alpha: number): void {
    if (alpha <= 0.01) return;
    const where = placer(ref, others);
    const all = [ref, ...others.map((o) => o.body)];

    // Orbital paths, drawn round where each parent is now.
    cam.applyWorld(ctx);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.2 / cam.zoom;
    ctx.strokeStyle = 'rgba(150,170,210,0.35)';
    for (const b of all) {
      if (!b.parent || !b.def.orbit) continue;
      const [px, py] = where(b.parent);
      const pts = this.orbitOf(b);
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = toSurface(pts[i], pts[i + 1], turn);
        if (i === 0) ctx.moveTo(x + px - cam.x, y + py - cam.y);
        else ctx.lineTo(x + px - cam.x, y + py - cam.y);
      }
      ctx.stroke();
    }

    // Spheres of influence of moons and planets, when big enough on screen to help aiming.
    cam.applyScreen(ctx);
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 1;
    for (const b of all) {
      if (!Number.isFinite(b.soi)) continue;
      const r = b.soi * cam.zoom;
      if (r < 12 || r > 3000) continue;
      const [x, y] = where(b);
      const [sx, sy] = cam.toScreen(x, y);
      ctx.strokeStyle = 'rgba(150,170,210,0.4)';
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /** Ghosts and the bodies' names, over the bodies. */
  drawLabels(ctx: Ctx, cam: Camera, ref: Body, others: readonly PlacedBody[], ghosts: readonly PlacedGhost[], alpha: number): void {
    if (alpha <= 0.01) return;
    const where = placer(ref, others);
    const all = [ref, ...others.map((o) => o.body)];
    cam.applyScreen(ctx);
    ctx.globalAlpha = alpha;

    // Ghosts: a faint copy of the body, its sphere, and what it means.
    for (const g of ghosts) {
      const [sx, sy] = cam.toScreen(g.x, g.y);
      const r = Math.max(3, g.body.radius * cam.zoom);
      const soi = g.body.soi * cam.zoom;
      const color = g.encounter ? '120,226,255' : '255,214,102';
      ctx.fillStyle = `rgba(${color},0.25)`;
      ctx.strokeStyle = `rgba(${color},0.9)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      if (soi > 6) {
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(sx, sy, soi, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // An encounter is already named on the path ("Moon encounter · 25 min"); a near miss is not.
      if (!g.encounter) mapLabel(ctx, ghostText(g), sx, sy + Math.max(r, soi > 6 ? soi : 0) + 10, `rgb(${color})`, 'center');
    }

    // Names, under each disc.
    for (const b of all) {
      const [x, y] = where(b);
      const [sx, sy] = cam.toScreen(x, y);
      const r = Math.max(3, b.radius * cam.zoom);
      if (sx < -60 || sx > cam.width + 60 || sy < -20 || sy > cam.height + 20) continue;
      if (r > 120) continue; // big enough to need no name
      if (b.parent) {
        // A moon drawn on top of its planet (the whole system in view) leaves the name to the planet.
        const [qx, qy] = cam.toScreen(...where(b.parent));
        if (Math.hypot(sx - qx, sy - qy) < 24) continue;
      }
      mapLabel(ctx, b.name, sx, sy + r + 9, 'rgba(200,214,240,0.9)', 'center');
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Vessels and the astronaut as icons: a diamond for a vessel (dim for debris), a ring for the
   * astronaut. Drawn only where the thing itself would be too small to see.
   */
  drawMarks(ctx: Ctx, cam: Camera, marks: readonly MapMark[], alpha: number): void {
    if (alpha <= 0.01 || !marks.length) return;
    cam.applyScreen(ctx);
    ctx.globalAlpha = alpha;
    for (const m of marks) {
      const [x, y] = cam.toScreen(m.x, m.y);
      if (x < -20 || x > cam.width + 20 || y < -20 || y > cam.height + 20) continue;
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(3,6,16,0.85)';
      if (m.picked) {
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, TAU);
        ctx.strokeStyle = 'rgba(125,255,176,0.9)';
        ctx.stroke();
        ctx.strokeStyle = 'rgba(3,6,16,0.85)';
      }
      ctx.beginPath();
      if (m.kind === 'astronaut') {
        ctx.arc(x, y, 4.5, 0, TAU);
        ctx.fillStyle = '#ffffff';
        ctx.stroke();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, TAU);
        ctx.fillStyle = m.accent;
        ctx.fill();
      } else {
        const r = m.kind === 'debris' ? 3.5 : 5;
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath();
        ctx.fillStyle = m.kind === 'debris' ? '#8a96ab' : '#d8e6ff';
        ctx.stroke();
        ctx.fill();
      }
      if (m.picked) mapLabel(ctx, m.name, x, y - 18, '#7dffb0', 'center');
    }
    ctx.globalAlpha = 1;
  }
}
