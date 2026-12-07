import { CIRCUMFERENCE, TREE_GAP } from '../config';
import { Rng } from '../math/rng';
import { mix, wrap, wrapDelta } from '../math/util';
import type { Planet } from './planet';

export const CONIFER_VARIANTS = 6;
export const ROUND_VARIANTS = 10;
export const BUSH_VARIANTS = 4;

export interface TreeInstance {
  s: number;
  conifer: boolean;
  /** Size relative to the sprite. */
  scale: number;
  /** Back-row trees are drawn first, darker and bluer. */
  back: boolean;
  variant: number;
}

export interface BushInstance {
  s: number;
  scale: number;
  variant: number;
}

export interface Stone {
  s: number;
  depth: number;
  rx: number;
  ry: number;
  tone: number;
}

function inTreeGap(s: number): boolean {
  const d = wrapDelta(s, 0, CIRCUMFERENCE);
  return d > TREE_GAP[0] && d < TREE_GAP[1];
}

/** Where every tree, bush and buried stone goes. Placement follows the loop in render.py, but all the way round. */
export class Vegetation {
  readonly backTrees: TreeInstance[] = [];
  readonly frontTrees: TreeInstance[] = [];
  readonly bushes: BushInstance[] = [];
  readonly stones: Stone[] = [];

  constructor(planet: Planet, seed: number) {
    const rng = new Rng(seed + 24);
    const blocked = (s: number): boolean =>
      inTreeGap(s) ||
      planet.lakes.some((lake) => {
        const d = wrapDelta(s, lake.s, CIRCUMFERENCE);
        return d > lake.left - lake.s - 14 && d < lake.right - lake.s + 14;
      });

    for (const back of [true, false]) {
      let s = TREE_GAP[1];
      const end = TREE_GAP[0] + CIRCUMFERENCE;
      while (s < end) {
        const density = planet.forestDensity(s);
        let step: number;
        if (back) {
          if (density < 0.35) {
            s += 10;
            continue;
          }
          step = mix(16, 7, density);
        } else {
          step = mix(38, 8, density);
        }
        s += step * rng.range(0.55, 1.45);
        if (s >= end || blocked(s)) continue;
        if (!back && density < 0.3 && rng.chance(0.35)) {
          const bs = s + rng.range(-15, 15);
          if (!blocked(bs)) {
            this.bushes.push({ s: wrap(bs, CIRCUMFERENCE), scale: rng.range(0.6, 1.1), variant: rng.int(BUSH_VARIANTS) });
          }
        }
        const conifer = rng.chance(planet.coniferChance(s));
        const scale = rng.range(0.72, 1.25) * (back ? 1.15 : 1);
        const variant = rng.int(conifer ? CONIFER_VARIANTS : ROUND_VARIANTS);
        (back ? this.backTrees : this.frontTrees).push({ s: wrap(s, CIRCUMFERENCE), conifer, scale, back, variant });
      }
    }

    const stoneRng = new Rng(seed + 71);
    const count = Math.round(CIRCUMFERENCE / 7);
    for (let i = 0; i < count; i++) {
      const rx = stoneRng.range(1.2, 3.8);
      this.stones.push({
        s: stoneRng.range(0, CIRCUMFERENCE),
        depth: mix(22, 300, Math.pow(stoneRng.next(), 1.5)),
        rx,
        ry: rx * stoneRng.range(0.55, 0.9),
        tone: stoneRng.range(0.82, 1.12),
      });
    }

    const byS = (a: { s: number }, b: { s: number }): number => a.s - b.s;
    this.backTrees.sort(byS);
    this.frontTrees.sort(byS);
    this.bushes.sort(byS);
    this.stones.sort(byS);
  }
}
