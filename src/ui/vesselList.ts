// The vessel list (design/systems/ui-mobile.md, "Vessels"): every vessel in the world, with
// SWITCH and RECOVER on each, DELETE ALL DEBRIS, and a ROLL OUT button per built-in design.
// The game hands it plain rows; it only builds the page elements.

/** One line of the list, as the game describes it. */
export interface VesselRow {
  /** Stays the same for a vessel as long as it exists, so buttons find it again. */
  id: number;
  name: string;
  /** e.g. "landed · Moon" or "orbit · 12.3 km away". */
  where: string;
  active: boolean;
  canSwitch: boolean;
  debris: boolean;
}

export interface VesselListActions {
  switchTo(id: number): void;
  recover(id: number): void;
  deleteDebris(): void;
  rollOut(design: string): void;
  close(): void;
}

function button(text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

export class VesselList {
  private readonly el: HTMLElement;
  private readonly actions: VesselListActions;
  /** The rows last drawn, as text, so the page is rebuilt only when something changed. */
  private shown = '';

  constructor(actions: VesselListActions) {
    const el = document.getElementById('vessels');
    if (!el) throw new Error('Missing element #vessels');
    this.el = el;
    this.actions = actions;
  }

  get open(): boolean {
    return !this.el.classList.contains('hidden');
  }

  setOpen(on: boolean): void {
    this.el.classList.toggle('hidden', !on);
    document.getElementById('b-vessels')?.classList.toggle('active', on);
    if (!on) this.shown = '';
  }

  /** Redraw the list (cheap when nothing changed). `designs` are the names that can be rolled out. */
  update(rows: VesselRow[], designs: readonly string[]): void {
    if (!this.open) return;
    const key = JSON.stringify(rows);
    if (key === this.shown) return;
    this.shown = key;
    const a = this.actions;
    const title = document.createElement('h3');
    title.textContent = `VESSELS (${rows.length})`;
    const items = rows.map((r) => {
      const line = document.createElement('div');
      line.className = r.active ? 'vessel active' : 'vessel';
      const info = document.createElement('div');
      info.className = 'info';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = r.name;
      const where = document.createElement('div');
      where.className = 'where';
      where.textContent = r.where;
      info.append(name, where);
      line.append(info, button(r.active ? 'FLYING' : 'SWITCH', () => a.switchTo(r.id), r.active || !r.canSwitch), button('RECOVER', () => a.recover(r.id)));
      return line;
    });
    const tools = document.createElement('div');
    tools.className = 'row';
    tools.append(button('DELETE ALL DEBRIS', () => a.deleteDebris(), !rows.some((r) => r.debris && !r.active)), button('CLOSE', () => a.close()));
    const roll = document.createElement('div');
    roll.className = 'row';
    for (const d of designs) roll.append(button(`ROLL OUT ${d.toUpperCase()}`, () => a.rollOut(d)));
    this.el.replaceChildren(title, ...items, tools, roll);
  }
}
