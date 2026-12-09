// The parts catalog (design/systems/rocket-parts.md), read from the table copied out of
// design/data/parts.csv. Browser-free (simulation code, decision 0007).
//
// Units are SI throughout the code: kilograms, metres, newtons, seconds. The CSV gives thrust in
// kN and wheel torque in kN·m; they are converted here.

import { PART_ROWS } from './partTable';

/** What a part is, which decides how it behaves and how it is drawn. */
export type PartKind =
  | 'capsule'
  | 'probe'
  | 'tank'
  | 'engine'
  | 'decoupler'
  | 'sideDecoupler'
  | 'adapter'
  | 'nose'
  | 'fins'
  | 'legs'
  | 'parachute'
  | 'wheel'
  | 'battery'
  | 'solar';

export interface PartDef {
  readonly id: string;
  readonly name: string;
  readonly kind: PartKind;
  /** The editor's tray tab it is under (parts.csv's category): control, tank, engine, structure, side. */
  readonly category: string;
  /** Where other parts can attach to it in the editor (parts.csv's attach column). */
  readonly attachTop: boolean;
  readonly attachBottom: boolean;
  readonly attachSide: boolean;
  /** Stack parts sit in a column (top and bottom attach points); side parts go on a stack part's side. */
  readonly stack: boolean;
  /** Diameter at the bottom and at the top (m): different only for adapters and nose cones. 0 for side parts. */
  readonly diameterBottom: number;
  readonly diameterTop: number;
  /** Height along the vessel's axis (m). */
  readonly length: number;
  /** How far a side part sticks out from the side it is attached to (m). */
  readonly reach: number;
  readonly massEmpty: number;
  /** Fuel the part holds when full (kg): mass full − mass empty. */
  readonly fuel: number;
  /** Hitting the ground faster than this breaks the part (m/s). */
  readonly crashSpeed: number;
  /** Engines: thrust (N), exhaust speed at sea level and in vacuum (m/s), how far the bell swivels (rad). */
  readonly thrust: number;
  readonly veSeaLevel: number;
  readonly veVacuum: number;
  readonly gimbal: number;
  /** Electricity: stored (EC), made by an engine while firing and by a solar panel in full sunlight (EC/s). */
  readonly batteryEc: number;
  readonly alternatorEc: number;
  readonly solarEc: number;
  /** Reaction wheels: turning torque (N·m) and electricity used at full torque (EC/s). */
  readonly wheelTorque: number;
  readonly wheelEc: number;
  /** Probe cores: electricity used just to stay in control (EC/s). */
  readonly controlEc: number;
  readonly seats: number;
  readonly sas: boolean;
  /** Parachutes: opening faster than this tears them (m/s), and the area of the open canopy (m²). */
  readonly tearSpeed: number;
  readonly chuteArea: number;
  /** Nose cones (and capsules) are pointed: less air drag when on top. */
  readonly lowDrag: boolean;
  /** Fins steer in air. */
  readonly lift: boolean;
  /** Fins: area that turns the vessel in air (m²); force = ½ × air density × speed² × area. */
  readonly finArea: number;
}

function kindOf(id: string, category: string): PartKind {
  if (id === 'capsule') return 'capsule';
  if (id === 'probe_core') return 'probe';
  if (id === 'decoupler_side') return 'sideDecoupler';
  if (category === 'tank') return 'tank';
  if (category === 'engine') return 'engine';
  for (const k of ['decoupler', 'adapter', 'nose', 'fins', 'legs', 'parachute', 'battery'] as const) {
    if (id.startsWith(k)) return k;
  }
  if (id === 'reaction_wheel') return 'wheel';
  if (id === 'solar_panel') return 'solar';
  throw new Error(`parts.csv: no kind for part "${id}"`);
}

/** "thrust_kn=120; sas=yes" → { thrust_kn: "120", sas: "yes" }. */
function parseStats(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of text.split(';')) {
    const [k, v] = item.split('=').map((s) => s.trim());
    if (k) out[k] = v ?? '';
  }
  return out;
}

function toDef(row: Readonly<Record<string, string>>): PartDef {
  const stats = parseStats(row.stats);
  const num = (key: string): number => (stats[key] ? Number(stats[key]) : 0);
  const kind = kindOf(row.id, row.category);
  const stack = row.attach.includes('top') || row.attach.includes('bottom');
  const sideOnly = !stack || row.category === 'side';
  // "1.5/3" for adapters: bottom / top. Nose cones come to a point.
  const [d0, d1] = row.diameter_m ? row.diameter_m.split('/').map(Number) : [0, 0];
  const bottom = sideOnly ? 0 : d0;
  const top = sideOnly ? 0 : kind === 'nose' ? 0 : (d1 ?? d0);
  const massEmpty = Number(row.mass_empty_kg);
  return {
    id: row.id,
    name: row.name,
    kind,
    category: row.category,
    attachTop: row.attach.includes('top'),
    attachBottom: row.attach.includes('bottom'),
    attachSide: row.attach.includes('side'),
    stack: !sideOnly,
    diameterBottom: bottom,
    diameterTop: top,
    length: Number(row.length_m),
    reach: num('reach_m'),
    massEmpty,
    fuel: Number(row.mass_full_kg) - massEmpty,
    crashSpeed: Number(row.crash_speed_ms),
    thrust: num('thrust_kn') * 1000,
    veSeaLevel: num('ve_sea_level'),
    veVacuum: num('ve_vacuum'),
    gimbal: (num('gimbal_deg') * Math.PI) / 180,
    batteryEc: num('battery_ec'),
    alternatorEc: num('alternator_ec_per_s'),
    solarEc: num('solar_ec_per_s'),
    wheelTorque: num('wheel_torque_knm') * 1000,
    wheelEc: num('wheel_ec_per_s'),
    controlEc: num('control_ec_per_s'),
    seats: num('seats'),
    sas: stats.sas === 'yes',
    tearSpeed: num('tear_speed_ms'),
    chuteArea: num('chute_area_m2'),
    lowDrag: stats.drag === 'low' || kind === 'capsule',
    lift: stats.lift === 'yes',
    finArea: num('fin_area_m2'),
  };
}

/** Every part, by id. */
export const PARTS: Readonly<Record<string, PartDef>> = Object.fromEntries(PART_ROWS.map((r) => [r.id, toDef(r)]));

export function part(id: string): PartDef {
  const p = PARTS[id];
  if (!p) throw new Error(`No part "${id}"`);
  return p;
}
