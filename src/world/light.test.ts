import { describe, expect, it } from 'vitest';
import { LIGHT, PAD_S } from '../config';
import { fromSurface } from './arc';
import { buildHomeSystem } from './home';
import { groundLight, lightAt, SIMPLE_AIR } from './light';
import { SkyProbe } from './sunlight';

const { system, earth } = buildHomeSystem();

/** The light on the ground at the launch site at universe time t. */
function padLight(t: number) {
  const R = earth.radius;
  const phi = PAD_S / R;
  const [x, y] = fromSurface(R * Math.sin(phi), R * Math.cos(phi), earth.turnAt(t));
  const here = lightAt(new SkyProbe(system, earth, t), x, y, SIMPLE_AIR, 0, 1);
  return { here, ground: groundLight(here) };
}

const lum = (c: readonly number[]): number => (c[0] + c[1] + c[2]) / 3;

describe('light on the ground', () => {
  it('is the concept art\'s colours (about 1) at noon', () => {
    const { ground } = padLight(1000);
    for (const c of ground) expect(Math.abs(c - 1)).toBeLessThan(0.05);
  });

  it('is the dim blue night light at midnight with no Moon up', () => {
    // Midnight at the launch site; the Moon is below the horizon then (found by search).
    const { here, ground } = padLight(2980);
    expect(here.sun.visible).toBe(0);
    for (let i = 0; i < 3; i++) expect(ground[i]).toBeCloseTo(LIGHT.night[i], 2);
    expect(ground[2]).toBeGreaterThan(ground[0]);
  });

  it('is brighter on a night with a nearly full Moon high up', () => {
    const dark = lum(padLight(2980).ground);
    const moonlit = lum(padLight(19270).ground);
    expect(moonlit).toBeGreaterThan(dark + 0.05);
  });

  it('is dimmer and warmer (redder against blue) just before sunset than at noon', () => {
    const { here, ground } = padLight(1960);
    const noon = padLight(1000).ground;
    expect(here.sun.elevation).toBeGreaterThan(0);
    expect(here.sun.elevation).toBeLessThan(0.1);
    expect(ground[0] / ground[2]).toBeGreaterThan(1.05 * (noon[0] / noon[2]));
    expect(lum(ground)).toBeLessThan(0.7);
  });

  it('drops to night in the daytime during a total eclipse', () => {
    // A total eclipse over the launch site at about 23 hours (found by search).
    const { here, ground } = padLight(82610);
    expect(here.sun.elevation).toBeGreaterThan(0.3);
    expect(here.sun.eclipse).toBeGreaterThan(0.99);
    expect(lum(ground)).toBeLessThan(lum(LIGHT.night) + 0.03);
  });
});
