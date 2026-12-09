import { mix, TAU } from '../math/util';
import type { RocketView } from './rocketView';
import type { Body } from '../world/system';
import type { Camera } from './camera';
import { context2d, makeCanvas, type Ctx } from './shapes';

const MAX_PARTICLES = 900;

type Kind = 'smoke' | 'dark' | 'fire' | 'debris';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size0: number;
  size1: number;
  alpha: number;
  /** Debris only: angle, spin, size and colour. */
  rot: number;
  spin: number;
  w: number;
  h: number;
  color: string;
}

const DEBRIS_COLORS = ['rgb(236,236,233)', 'rgb(236,236,233)', 'rgb(44,46,52)', 'rgb(214,78,42)', 'rgb(232,120,40)', 'rgb(92,96,108)'];

/** A soft round blob, used for every puff of smoke and fire. */
function puff(r: number, g: number, b: number): HTMLCanvasElement {
  const size = 64;
  const canvas = makeCanvas(size, size);
  const ctx = context2d(canvas);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},0.75)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Exhaust smoke, the explosion (flash, fire, smoke and flying pieces) and camera shake. */
export class Particles {
  private readonly list: Particle[] = [];
  private readonly smokeImg = puff(232, 232, 226);
  private readonly darkImg = puff(62, 56, 52);
  private readonly fireImg = puff(255, 170, 70);
  private emitDebt = 0;
  /** Camera shake strength in CSS pixels. */
  shake = 0;
  private flash = 0;
  private flashX = 0;
  private flashY = 0;

  clear(): void {
    this.list.length = 0;
    this.shake = 0;
    this.flash = 0;
  }

  private add(p: Partial<Particle> & Pick<Particle, 'kind' | 'x' | 'y' | 'vx' | 'vy' | 'life'>): void {
    if (this.list.length >= MAX_PARTICLES) this.list.shift();
    this.list.push({
      age: 0,
      size0: 3,
      size1: 12,
      alpha: 0.5,
      rot: 0,
      spin: 0,
      w: 1,
      h: 1,
      color: '',
      ...p,
    });
  }

  /** Smoke from the engine while it burns in the lower atmosphere. */
  emitExhaust(rocket: RocketView, dt: number): void {
    const density = rocket.air;
    const engines = rocket.parts.engines;
    const share = rocket.thrustShare;
    if (share <= 0.01 || density < 0.03 || !engines.length) {
      this.emitDebt = 0;
      return;
    }
    this.emitDebt += dt * 55 * share * Math.min(1, density * 2);
    const nx = Math.cos(rocket.angle);
    const ny = Math.sin(rocket.angle);
    while (this.emitDebt >= 1) {
      this.emitDebt -= 1;
      // Puffs come out below a lit engine, spread over the width of its bell.
      const e = engines[Math.floor(Math.random() * engines.length)];
      const r = e.def.diameterBottom / 2;
      const [x, y] = rocket.pointAt(e.a + (Math.random() - 0.5) * 1.3 * r, e.b0 - (0.4 + Math.random()) * r);
      const speed = 30 + 25 * Math.random();
      this.add({
        kind: 'smoke',
        x,
        y,
        vx: rocket.vx * 0.3 - nx * speed + (Math.random() - 0.5) * 10,
        vy: rocket.vy * 0.3 - ny * speed + (Math.random() - 0.5) * 10,
        life: 2.4 + 2.2 * Math.random(),
        size0: 3 + 2 * Math.random(),
        size1: 15 + 10 * Math.random(),
        alpha: 0.42 + 0.15 * Math.random(),
      });
    }
  }

  explode(rocket: RocketView): void {
    const { x, y, vx, vy } = rocket;
    // The effects were drawn for the 105 m prototype; scale them to this vessel (never tiny).
    const parts = rocket.parts;
    const h = parts.height;
    const w = Math.max(parts.right - parts.left, 1);
    const mid = (parts.left + parts.right) / 2;
    const k = Math.max(0.35, Math.sqrt(h / 100));
    const at = (spread: number, up: number): [number, number] => rocket.pointAt(mid + (Math.random() - 0.5) * spread * w, parts.bottom + Math.random() * up * h);
    this.flash = 1;
    this.flashX = x;
    this.flashY = y;
    this.shake = 14;
    const rnd = (): [number, number] => {
      const a = Math.random() * TAU;
      return [Math.cos(a), Math.sin(a)];
    };
    for (let i = 0; i < 46; i++) {
      const [dx, dy] = rnd();
      const sp = (10 + 40 * Math.random()) * k;
      const [px, py] = at(1, 0.9);
      this.add({
        kind: 'fire',
        x: px,
        y: py,
        vx: vx * 0.2 + dx * sp,
        vy: vy * 0.2 + dy * sp,
        life: 0.5 + 0.7 * Math.random(),
        size0: (5 + 5 * Math.random()) * k,
        size1: (16 + 14 * Math.random()) * k,
        alpha: 0.9,
      });
    }
    for (let i = 0; i < 34; i++) {
      const [dx, dy] = rnd();
      const sp = (4 + 16 * Math.random()) * k;
      const [px, py] = at(1.3, 0.9);
      this.add({
        kind: 'dark',
        x: px,
        y: py,
        vx: vx * 0.15 + dx * sp,
        vy: vy * 0.15 + dy * sp,
        life: 3 + 3 * Math.random(),
        size0: (8 + 6 * Math.random()) * k,
        size1: (30 + 20 * Math.random()) * k,
        alpha: 0.6,
      });
    }
    for (let i = 0; i < 26; i++) {
      const [dx, dy] = rnd();
      const sp = (15 + 45 * Math.random()) * k;
      const [px, py] = at(0.9, 1);
      this.add({
        kind: 'debris',
        x: px,
        y: py,
        vx: vx * 0.4 + dx * sp,
        vy: vy * 0.4 + dy * sp,
        life: 4 + 3 * Math.random(),
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 12,
        w: (1.5 + 3.5 * Math.random()) * k,
        h: (0.8 + 1.8 * Math.random()) * k,
        color: DEBRIS_COLORS[Math.floor(Math.random() * DEBRIS_COLORS.length)],
        alpha: 1,
      });
    }
  }

  /**
   * A small burst where a part broke off (surface frame, moving at vx, vy): a puff of fire and
   * smoke and a few flying bits. Looks only: Math.random is fine here.
   */
  burst(x: number, y: number, vx: number, vy: number): void {
    this.shake = Math.max(this.shake, 4);
    const rnd = (): [number, number] => {
      const a = Math.random() * TAU;
      return [Math.cos(a), Math.sin(a)];
    };
    for (let i = 0; i < 10; i++) {
      const [dx, dy] = rnd();
      const sp = 3 + 8 * Math.random();
      this.add({ kind: i < 4 ? 'fire' : 'dark', x, y, vx: vx * 0.2 + dx * sp, vy: vy * 0.2 + dy * sp, life: 0.6 + 1.4 * Math.random(), size0: 1.5, size1: 5 + 4 * Math.random(), alpha: 0.7 });
    }
    for (let i = 0; i < 8; i++) {
      const [dx, dy] = rnd();
      const sp = 4 + 10 * Math.random();
      this.add({
        kind: 'debris',
        x,
        y,
        vx: vx * 0.4 + dx * sp,
        vy: vy * 0.4 + dy * sp,
        life: 3 + 2 * Math.random(),
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 12,
        w: 0.4 + 0.8 * Math.random(),
        h: 0.2 + 0.4 * Math.random(),
        color: DEBRIS_COLORS[Math.floor(Math.random() * DEBRIS_COLORS.length)],
        alpha: 1,
      });
    }
  }

  /** Move the particles; `body` is the one the camera is on (they live in its surface frame). */
  update(dt: number, body: Body): void {
    const R = body.radius;
    this.shake *= Math.exp(-4 * dt);
    if (this.shake < 0.05) this.shake = 0;
    this.flash = Math.max(0, this.flash - dt / 0.35);
    const list = this.list;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const r = Math.hypot(p.x, p.y);
      const ux = p.x / r;
      const uy = p.y / r;
      if (p.kind === 'debris') {
        const g = body.mu / (r * r);
        p.vx -= g * ux * dt;
        p.vy -= g * uy * dt;
        const drag = Math.exp(-0.25 * dt);
        p.vx *= drag;
        p.vy *= drag;
        p.rot += p.spin * dt;
      } else {
        // Smoke slows quickly in the air and rises gently; fire rises faster.
        const drag = Math.exp(-(p.kind === 'fire' ? 2.6 : 1.9) * dt);
        p.vx *= drag;
        p.vy *= drag;
        const lift = p.kind === 'smoke' ? 1.2 : p.kind === 'dark' ? 3 : 6;
        p.vx += ux * lift * dt;
        p.vy += uy * lift * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Hitting the ground: stop going down and spread out sideways (that makes the launch blast cloud).
      const r2 = Math.hypot(p.x, p.y);
      const ground = R + body.terrain.groundHeight(Math.atan2(p.x, p.y) * R) + (p.kind === 'debris' ? 0.5 : 1.5);
      if (r2 < ground) {
        p.x *= ground / r2;
        p.y *= ground / r2;
        const vn = p.vx * ux + p.vy * uy;
        if (vn < 0) {
          const tx = -uy;
          const ty = ux;
          let vt = p.vx * tx + p.vy * ty;
          if (p.kind === 'debris') {
            vt *= 0.6;
            p.vx = tx * vt - ux * vn * 0.3;
            p.vy = ty * vt - uy * vn * 0.3;
            p.spin *= 0.6;
          } else {
            vt += (vt === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(vt)) * -vn * 0.9;
            p.vx = tx * vt + ux * -vn * 0.08;
            p.vy = ty * vt + uy * -vn * 0.08;
          }
        }
      }
      list[w++] = p;
    }
    list.length = w;
  }

  /** Smoke and dust (drawn behind the rocket). */
  drawSmoke(ctx: Ctx, cam: Camera): void {
    if (this.list.length === 0) return;
    cam.applyWorld(ctx);
    const reach = Math.hypot(cam.width, cam.height) / cam.zoom;
    for (const p of this.list) {
      if (p.kind !== 'smoke' && p.kind !== 'dark') continue;
      const dx = p.x - cam.x;
      const dy = p.y - cam.y;
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
      const t = p.age / p.life;
      const size = mix(p.size0, p.size1, Math.sqrt(t));
      ctx.globalAlpha = p.alpha * (1 - t) * Math.min(1, p.age * 8);
      ctx.drawImage(p.kind === 'smoke' ? this.smokeImg : this.darkImg, dx - size, dy - size, size * 2, size * 2);
    }
    ctx.globalAlpha = 1;
  }

  /** Fire, flying pieces and the explosion flash (drawn in front of everything else in the world). */
  drawFire(ctx: Ctx, cam: Camera): void {
    if (this.flash > 0) {
      cam.applyWorld(ctx);
      const fx = this.flashX - cam.x;
      const fy = this.flashY - cam.y;
      const rad = 40 + 90 * (1 - this.flash);
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, rad);
      g.addColorStop(0, `rgba(255,250,220,${(0.95 * this.flash).toFixed(3)})`);
      g.addColorStop(0.4, `rgba(255,190,90,${(0.6 * this.flash).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(fx - rad, fy - rad, rad * 2, rad * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.list.length === 0) return;
    cam.applyWorld(ctx);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      if (p.kind !== 'fire') continue;
      const t = p.age / p.life;
      const size = mix(p.size0, p.size1, Math.sqrt(t));
      ctx.globalAlpha = p.alpha * (1 - t) * (1 - t);
      ctx.drawImage(this.fireImg, p.x - cam.x - size, p.y - cam.y - size, size * 2, size * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.list) {
      if (p.kind !== 'debris') continue;
      ctx.globalAlpha = Math.min(1, (p.life - p.age) / 1);
      cam.applyLocal(ctx, p.x, p.y, p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    }
    ctx.globalAlpha = 1;
  }
}
