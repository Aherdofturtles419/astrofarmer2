// The ☰ menu (design/systems/ui-mobile.md, "☰ Menu"): save slots, creative settings, the game
// mode, and settings for this device. Like the vessel list, it is handed plain values and only
// builds the page elements; the game decides what each switch does.

import type { CreativeSettings } from '../save/format';
import type { DeviceSettings } from '../platform/deviceSettings';

export interface MenuActions {
  /** Open the save-picker (the menu closes). */
  openSaves(): void;
  setCreative(change: Partial<CreativeSettings>): void;
  setDevice(change: Partial<DeviceSettings>): void;
  close(): void;
}

/** What the menu shows. */
export interface MenuState {
  creative: Readonly<CreativeSettings>;
  device: Readonly<DeviceSettings>;
  /** The slot being played, e.g. "Game 1". */
  slot: string;
}

function button(text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function heading(text: string): HTMLElement {
  const h = document.createElement('h3');
  h.textContent = text;
  return h;
}

/** One line: a name with a note under it, and an ON / OFF switch on the right. */
function toggle(name: string, note: string, on: boolean, set: (on: boolean) => void): HTMLElement {
  const line = document.createElement('div');
  line.className = 'setting';
  const info = document.createElement('div');
  info.className = 'info';
  const n = document.createElement('div');
  n.className = 'name';
  n.textContent = name;
  const w = document.createElement('div');
  w.className = 'where';
  w.textContent = note;
  info.append(n, w);
  const b = button(on ? 'ON' : 'OFF', () => set(!on));
  b.className = on ? 'switch on' : 'switch';
  b.setAttribute('aria-pressed', String(on));
  line.append(info, b);
  return line;
}

export class Menu {
  private readonly el: HTMLElement;
  private readonly actions: MenuActions;
  private state: MenuState | null = null;

  constructor(actions: MenuActions) {
    const el = document.getElementById('menu');
    if (!el) throw new Error('Missing element #menu');
    this.el = el;
    this.actions = actions;
  }

  get open(): boolean {
    return !this.el.classList.contains('hidden');
  }

  setOpen(on: boolean): void {
    this.el.classList.toggle('hidden', !on);
    document.getElementById('b-menu')?.classList.toggle('active', on);
  }

  /** Redraw with these settings. */
  update(state: MenuState): void {
    this.state = state;
    this.draw();
  }

  private draw(): void {
    const s = this.state;
    if (!s) return;
    const a = this.actions;
    const saves = button(`SAVE SLOTS · ${s.slot.toUpperCase()}`, () => a.openSaves());
    saves.className = 'wide';

    const mode = document.createElement('div');
    mode.className = 'row';
    const creative = button('CREATIVE', () => undefined);
    creative.className = 'on';
    mode.append(creative, button('SURVIVAL', () => undefined, true));
    const modeNote = document.createElement('div');
    modeNote.className = 'note';
    modeNote.textContent = 'Survival comes in a later milestone; then a slot can switch mode here, for testing.';

    const close = document.createElement('div');
    close.className = 'row';
    close.append(button('CLOSE', () => a.close()));

    this.el.replaceChildren(
      heading('MENU'),
      saves,
      heading('CREATIVE SETTINGS'),
      toggle('Infinite fuel and power', 'Engines and electricity never run out', s.creative.infiniteFuel, (on) => a.setCreative({ infiniteFuel: on })),
      toggle('Auto-delete debris', 'Dropped stages vanish once out of sight', s.creative.autoDeleteDebris, (on) => a.setCreative({ autoDeleteDebris: on })),
      heading('MODE'),
      mode,
      modeNote,
      heading('THIS DEVICE'),
      toggle('Show frame time', 'Frames per second and time per frame, at the bottom', s.device.showFrameTime, (on) => a.setDevice({ showFrameTime: on })),
      close,
    );
  }
}
