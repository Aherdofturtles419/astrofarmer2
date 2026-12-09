// The design library screen (design/systems/vehicle-assembly.md, "Designs and the design
// library"): every saved design with a small picture and its Δv, and New, Open, Rename, Copy,
// Delete, Export and Import. The game hands it plain rows; it only builds the page elements.

import { layout, type RocketDesign } from '../vessel/design';
import { drawThumbnail } from './editorScreen';

export interface DesignRow {
  id: string;
  design: RocketDesign;
  /** Total Δv in vacuum (m/s). */
  deltaV: number;
  /** The design open in the editor. */
  current: boolean;
}

export interface DesignLibraryActions {
  open(id: string): void;
  rename(id: string): void;
  copy(id: string): void;
  remove(id: string): void;
  exportDesign(id: string): void;
  newDesign(): void;
  importDesign(): void;
  /** Back to the game (or the editor, if a design is open). */
  close(): void;
}

function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  return b;
}

export class DesignLibrary {
  private readonly el: HTMLElement;
  private readonly actions: DesignLibraryActions;
  /** The row whose DELETE was tapped once (tap again to delete). */
  private confirming: string | null = null;
  private rows: DesignRow[] = [];

  constructor(actions: DesignLibraryActions) {
    const el = document.getElementById('designs');
    if (!el) throw new Error('Missing element #designs');
    this.el = el;
    this.actions = actions;
  }

  get open(): boolean {
    return !this.el.classList.contains('hidden');
  }

  setOpen(on: boolean): void {
    this.el.classList.toggle('hidden', !on);
    this.confirming = null;
  }

  update(rows: DesignRow[]): void {
    this.rows = rows;
    this.build();
  }

  private build(): void {
    const a = this.actions;
    const title = document.createElement('h3');
    title.textContent = `ROCKET DESIGNS (${this.rows.length})`;
    const list = document.createElement('div');
    list.className = 'list';
    const pictures: [HTMLCanvasElement, RocketDesign][] = [];
    for (const r of this.rows) {
      const line = document.createElement('div');
      line.className = r.current ? 'design active' : 'design';
      const pic = document.createElement('canvas');
      pic.className = 'pic';
      pictures.push([pic, r.design]);
      const info = document.createElement('div');
      info.className = 'info';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = r.design.name;
      const where = document.createElement('div');
      where.className = 'where';
      where.textContent = `Δv ${Math.round(r.deltaV).toLocaleString('en-US')} m/s · ${r.design.parts.length} parts`;
      const tools = document.createElement('div');
      tools.className = 'tools';
      const del = this.confirming === r.id;
      tools.append(
        button(r.current ? 'EDITING' : 'OPEN', () => a.open(r.id)),
        button('RENAME', () => a.rename(r.id)),
        button('COPY', () => a.copy(r.id)),
        button('EXPORT', () => a.exportDesign(r.id)),
        button(del ? 'SURE?' : 'DELETE', () => {
          if (del) {
            this.confirming = null;
            a.remove(r.id);
          } else {
            this.confirming = r.id;
            this.build();
          }
        }, del ? 'danger' : ''),
      );
      info.append(name, where, tools);
      line.append(pic, info);
      list.append(line);
    }
    const row = document.createElement('div');
    row.className = 'row';
    row.append(button('NEW DESIGN', () => a.newDesign()), button('IMPORT', () => a.importDesign()), button('CLOSE', () => a.close()));
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = 'Designs save as you build and are shared by every save slot.';
    this.el.replaceChildren(title, list, row, note);
    requestAnimationFrame(() => {
      for (const [c, d] of pictures) {
        try {
          drawThumbnail(c, layout(d), d.paint, 3);
        } catch {
          // A design that can't be laid out has no picture.
        }
      }
    });
  }
}
