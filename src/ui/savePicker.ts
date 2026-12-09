// The save-picker (design/systems/ui-mobile.md, "Save slots"; persistence.md, "Mobile UI"): every
// save slot with PLAY, RENAME, EXPORT and DELETE, then NEW GAME, IMPORT and CLOSE. Opened with
// ☰ › SAVE SLOTS. Like the vessel list, it is handed plain rows and only builds the page elements.

/** One slot, as the game describes it. */
export interface SlotRow {
  id: string;
  name: string;
  /** e.g. "T+ 2 d 03:04:05 · saved 5 min ago". */
  detail: string;
  current: boolean;
}

export interface SavePickerActions {
  play(id: string): void;
  rename(id: string): void;
  exportSlot(id: string): void;
  remove(id: string): void;
  newGame(): void;
  importSlot(): void;
  close(): void;
  /** Back to the ☰ menu. */
  back(): void;
}

function button(text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

export class SavePicker {
  private readonly el: HTMLElement;
  private readonly actions: SavePickerActions;
  /** The slot whose DELETE was tapped once: a second tap deletes it. */
  private confirming: string | null = null;
  private rows: SlotRow[] = [];
  private note = '';

  constructor(actions: SavePickerActions) {
    const el = document.getElementById('saves');
    if (!el) throw new Error('Missing element #saves');
    this.el = el;
    this.actions = actions;
  }

  get open(): boolean {
    return !this.el.classList.contains('hidden');
  }

  setOpen(on: boolean): void {
    this.el.classList.toggle('hidden', !on);
    document.getElementById('b-menu')?.classList.toggle('active', on);
    this.confirming = null;
  }

  /** Redraw with these slots; `note` is a line under the title (where saves live, or a problem). */
  update(rows: SlotRow[], note: string): void {
    this.rows = rows;
    this.note = note;
    this.draw();
  }

  private draw(): void {
    const a = this.actions;
    const title = document.createElement('h3');
    title.textContent = `SAVE SLOTS (${this.rows.length})`;
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = this.note;
    const items = this.rows.map((r) => {
      const line = document.createElement('div');
      line.className = r.current ? 'slot active' : 'slot';
      const info = document.createElement('div');
      info.className = 'info';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = r.name;
      const detail = document.createElement('div');
      detail.className = 'where';
      detail.textContent = r.detail;
      info.append(name, detail);
      const sure = this.confirming === r.id;
      const tools = document.createElement('div');
      tools.className = 'tools';
      tools.append(
        button(r.current ? 'PLAYING' : 'PLAY', () => a.play(r.id), r.current),
        button('RENAME', () => a.rename(r.id)),
        button('EXPORT', () => a.exportSlot(r.id)),
        button(sure ? 'SURE?' : 'DELETE', () => {
          if (sure) {
            this.confirming = null;
            a.remove(r.id);
          } else {
            this.confirming = r.id;
            this.draw();
          }
        }, r.current),
      );
      line.append(info, tools);
      return line;
    });
    const tools = document.createElement('div');
    tools.className = 'row';
    tools.append(button('NEW GAME', () => a.newGame()), button('IMPORT', () => a.importSlot()), button('‹ MENU', () => a.back()), button('CLOSE', () => a.close()));
    this.el.replaceChildren(title, note, ...items, tools);
  }
}
