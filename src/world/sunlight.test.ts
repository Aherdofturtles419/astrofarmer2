import { describe, expect, it } from 'vitest';
import { PAD_S } from '../config';
import { fromSurface } from './arc';
import { orbitalPeriod } from './body';
import { buildHomeSystem } from './home';
import { bodyLook, discCover, sunlightAt } from './sunlight';

const home = buildHomeSystem();
const { system, earth, moon } = home;

/** The launch site in Earth's space frame at universe time t. */
function pad(t: number): [number, number] {
  const R = earth.radius;
  const phi = PAD_S / R;
  return fromSurface(R * Math.sin(phi), R * Math.cos(phi), earth.turnAt(t));
}

function sunAtPad(t: number) {
  const [x, y] = pad(t);
  return sunlightAt(system, earth, x, y, t);
}

describe('disc cover', () => {
  it('is 0 apart, 1 for a bigger disc on top, and the area ratio for a smaller one', () => {
    expect(discCover(1, 1, 2.5)).toBe(0);
    expect(discCover(1, 1, 0)).toBe(1);
    expect(discCover(1, 2, 0.5)).toBe(1);
    expect(discCover(1, 0.5, 0)).toBeCloseTo(0.25, 10);
    // Two equal discs half overlapping (centres one radius apart) share about 39%.
    expect(discCover(1, 1, 1)).toBeCloseTo(0.391, 3);
  });

  it('treats a huge disc like a straight horizon', () => {
    // The Sun's centre exactly on the edge of a disc 90° across: half hidden.
    expect(discCover(0.04, Math.PI / 2, Math.PI / 2)).toBeCloseTo(0.5, 2);
  });
});

describe('sunlight', () => {
  it('looks 4.9° wide from Earth, as wide as the Moon', () => {
    const sun = sunAtPad(0);
    expect((2 * sun.angularRadius * 180) / Math.PI).toBeCloseTo(4.9, 0);
    const [x, y] = pad(0);
    const m = moon.relativeTo(earth, 0);
    const moonWidth = 2 * Math.asin(moon.radius / Math.hypot(m.x - x, m.y - y));
    expect(Math.abs(moonWidth - 2 * sun.angularRadius)).toBeLessThan(0.006);
  });

  it('rises at the launch site just before a new game starts, and climbs', () => {
    const start = sunAtPad(0);
    // bodies.csv: the Sun starts 0.08 rad above the eastern horizon (of the top of Earth; the
    // launch site is a little west of it).
    expect(Math.abs(start.elevation - 0.08)).toBeLessThan(0.01);
    expect(start.visible).toBe(1);
    // A minute earlier it was rising: about half the disc above the horizon.
    let t = 0;
    while (sunAtPad(t).elevation > 0) t -= 1;
    const sunrise = sunAtPad(t);
    expect(sunrise.visible).toBeGreaterThan(0.4);
    expect(sunrise.visible).toBeLessThan(0.6);
    expect(sunAtPad(t - 60).visible).toBe(0);
    // A quarter of an hour later it stands high (Earth turns once an hour).
    expect(sunAtPad(900).elevation).toBeGreaterThan(1.3);
  });

  it('is up for half of each 68-minute day', () => {
    // Earth turns once an hour but also moves round the Sun the same way, so from sunrise to
    // sunrise takes 1 / (1/3600 − 1/30600) ≈ 4,080 s (bodies.csv: "visible day ~68 min").
    const day = 1 / (1 / 3600 - 1 / 30600);
    let lit = 0;
    for (let t = 0; t < day; t += 10) if (sunAtPad(t).visible > 0.5) lit++;
    expect(Math.abs(lit * 10 - day / 2)).toBeLessThan(40);
    // (Not exactly: Earth moves fastest at its closest point to the Sun, where it starts.)
    expect(Math.abs(sunAtPad(day).elevation - sunAtPad(0).elevation)).toBeLessThan(0.04);
  });

  it('is never hidden for a point far out in space on the day side', () => {
    const s = sunlightAt(system, earth, 0, 0, 0);
    const out = sunlightAt(system, earth, s.dirX * 50_000, s.dirY * 50_000, 0);
    expect(out.visible).toBe(1);
    // ...and fully hidden right behind Earth.
    const behind = sunlightAt(system, earth, -s.dirX * 33_000, -s.dirY * 33_000, 0);
    expect(behind.visible).toBe(0);
  });
});

describe('Moon phases', () => {
  const T = orbitalPeriod(moon.def, earth.def);

  it('go from new to full and back over one orbit (2.3 hours)', () => {
    let min = 1;
    let max = 0;
    let fullAt = 0;
    for (let t = 0; t < T * 1.1; t += 30) {
      const look = bodyLook(system, moon, earth, 0, 0, t);
      if (look.litFraction > max) {
        max = look.litFraction;
        fullAt = t;
      }
      min = Math.min(min, look.litFraction);
    }
    expect(min).toBeLessThan(0.01);
    expect(max).toBeGreaterThan(0.99);
    // At full Moon, the Moon is opposite the Sun in Earth's sky.
    const m = moon.relativeTo(earth, fullAt);
    const sun = sunlightAt(system, earth, 0, 0, fullAt);
    const d = Math.hypot(m.x, m.y);
    expect((m.x * sun.dirX + m.y * sun.dirY) / d).toBeLessThan(-0.99);
  });
});

describe('eclipses', () => {
  /** Times of new Moon (the Moon nearest in line with the Sun, seen from Earth) in the first `hours`. */
  function newMoons(hours: number): number[] {
    const out: number[] = [];
    let prev = 2;
    let falling = false;
    for (let t = 0; t < hours * 3600; t += 5) {
      const f = bodyLook(system, moon, earth, 0, 0, t).litFraction;
      if (f > prev && falling) out.push(t - 5);
      falling = f < prev;
      prev = f;
    }
    return out;
  }

  it('hide the Sun from the ground under the Moon at new Moon', () => {
    const t = newMoons(4)[0];
    expect(t).toBeDefined();
    // Stand on Earth's surface on the line from Earth's centre to the Moon.
    const m = moon.relativeTo(earth, t);
    const d = Math.hypot(m.x, m.y);
    const x = (m.x / d) * earth.radius;
    const y = (m.y / d) * earth.radius;
    const sun = sunlightAt(system, earth, x, y, t);
    expect(sun.eclipse).toBeGreaterThan(0.6);
    expect(sun.visible).toBeLessThan(0.4);
    // A quarter of the way round Earth, the same moment is a normal day or night: no eclipse.
    const side = sunlightAt(system, earth, -y, x, t);
    expect(side.eclipse).toBe(0);
  });

  it('can be total when the Moon is near its closest', () => {
    // The Moon starts at its closest point; search the first orbits for the deepest eclipse anywhere.
    let deepest = 0;
    for (const t0 of newMoons(30)) {
      for (let t = t0 - 120; t <= t0 + 120; t += 10) {
        const m = moon.relativeTo(earth, t);
        const d = Math.hypot(m.x, m.y);
        const sun = sunlightAt(system, earth, (m.x / d) * earth.radius, (m.y / d) * earth.radius, t);
        deepest = Math.max(deepest, sun.eclipse);
      }
    }
    expect(deepest).toBeGreaterThan(0.999);
  });

  it('darken the Moon when it passes through Earth\'s shadow (full Moon)', () => {
    let darkest = 1;
    for (let t = 0; t < 30 * 3600; t += 20) darkest = Math.min(darkest, bodyLook(system, moon, earth, 0, 0, t).sunlit);
    expect(darkest).toBeLessThan(0.01);
  });
});
