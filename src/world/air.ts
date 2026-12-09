// A body's air: how thick it is at each height, and how hard it drags.
// Browser-free (simulation code, decision 0007).

import type { BodyAtmosphere } from './body';

/**
 * The air of one body. Density falls off exponentially with height and reaches exactly zero
 * at the top (`height`), so there is a clean line above which orbits are drag-free and can go
 * on rails.
 */
export class Air {
  /** Height above the base radius where the air ends (m). */
  readonly height: number;
  readonly scaleHeight: number;
  /** Drag strength at sea level: a falling prototype rocket tops out at the body's terminal speed. */
  readonly seaLevelDrag: number;
  private readonly atTop: number;

  constructor(def: BodyAtmosphere, surfaceGravity: number) {
    this.height = def.height;
    this.scaleHeight = def.scaleHeight;
    this.seaLevelDrag = surfaceGravity / def.seaLevelTerminalSpeed ** 2;
    this.atTop = Math.exp(-def.height / def.scaleHeight);
  }

  /** Air density relative to sea level: 1 at the base radius, falling to exactly 0 at the top. */
  density(altitude: number): number {
    if (altitude >= this.height) return 0;
    return (Math.exp(-Math.max(altitude, -300) / this.scaleHeight) - this.atTop) / (1 - this.atTop);
  }
}
