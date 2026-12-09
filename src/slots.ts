// Save slots (design/foundations/persistence.md): which slot is being played, saving it (autosave,
// on leaving, at key moments), switching between slots, new games, Export and Import. Ties the
// game (src/game.ts), the save format (src/save/format.ts), the device storage
// (src/platform/saveStore.ts) and the save-picker (src/ui/savePicker.ts) together.
//
// Each slot is its own universe. A slot that isn't loaded keeps running in real time: loading it
// catches it up from its last save, exactly as reopening the game does.

import type { Game } from './game';
import { downloadJson, newSlotId, pickJsonFile, SaveStore, type SlotInfo, type SlotRecord } from './platform/saveStore';
import { readSave, upgradeSave, writeSave } from './save/format';
import { formatDuration, formatUniverseTime, now } from './sim/clock';
import { SavePicker, type SlotRow } from './ui/savePicker';

/** "just now", "5 min ago", "3 h ago". */
function ago(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  return s < 60 ? 'just now' : `${formatDuration(s)} ago`;
}

export class Slots {
  private readonly game: Game;
  /** The device storage (the design library shares it). */
  readonly store: SaveStore;
  private readonly picker: SavePicker;
  /** The slot being played. */
  private current: SlotRecord | null = null;
  /** Saves are written one after another, never two at once. */
  private writing: Promise<void> = Promise.resolve();
  /** A save failed (storage full?); said once, not every 30 s. */
  private failed = false;

  private constructor(game: Game, store: SaveStore) {
    this.game = game;
    this.store = store;
    this.picker = new SavePicker({
      play: (id) => void this.play(id),
      rename: (id) => void this.rename(id),
      exportSlot: (id) => void this.exportSlot(id),
      remove: (id) => void this.remove(id),
      newGame: () => void this.newGame(),
      importSlot: () => void this.importSlot(),
      close: () => this.picker.setOpen(false),
      back: () => {
        this.picker.setOpen(false);
        game.toggleMenu();
      },
    });
    game.hooks.openSaves = () => void this.openPicker();
    game.hooks.savesOpen = () => this.picker.open;
    game.hooks.closeSaves = () => this.picker.setOpen(false);
    game.hooks.slotName = () => this.current?.name ?? '';
    game.hooks.save = () => void this.save();
    // On leaving (persistence.md, "When it saves"): the app goes to the background or the page is
    // closed. Hidden first, as the page may not get another chance.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.save();
    });
    window.addEventListener('pagehide', () => void this.save());
  }

  /** Open the device storage and go straight into the slot played last (or a new game). */
  static async start(game: Game): Promise<Slots> {
    const slots = new Slots(game, await SaveStore.open());
    const last = await slots.store.lastSlot();
    const record = last ? await slots.store.get(last) : undefined;
    if (!record || !slots.load(record)) await slots.newGame();
    return slots;
  }

  /** Save the slot being played now. */
  save(): Promise<void> {
    const slot = this.current;
    if (!slot) return this.writing;
    const data = writeSave(this.game.world, now());
    slot.data = data;
    slot.saved = Date.now();
    slot.universeTime = data.clock.universeTime;
    const copy = { ...slot };
    this.writing = this.writing
      .then(() => this.store.put(copy))
      .then(() => {
        this.failed = false;
      })
      .catch((err: unknown) => {
        console.warn('Save failed:', err);
        if (!this.failed) this.game.hud.showMessage('SAVE FAILED\nuse ☰ › EXPORT to keep a copy', 'bad', 4);
        this.failed = true;
      });
    return this.writing;
  }

  /** Play a stored slot, caught up to now. False (and a message) if it can't be read. */
  private load(record: SlotRecord): boolean {
    try {
      const { world, awaySeconds } = readSave(record.data, this.game.home.system, now());
      this.current = record;
      this.game.loadWorld(world, awaySeconds);
      void this.store.setLastSlot(record.id);
      void this.save();
      return true;
    } catch (err) {
      console.warn(`Could not load ${record.name}:`, err);
      this.game.hud.showMessage(`CAN'T LOAD ${record.name.toUpperCase()}\n${err instanceof Error ? err.message : String(err)}`, 'bad', 5);
      return false;
    }
  }

  /** Open the save-picker (☰ › SAVE SLOTS). */
  private async openPicker(): Promise<void> {
    this.game.vessels.setOpen(false);
    // Save first, so the list shows this slot as it is now.
    await this.save();
    this.picker.setOpen(true);
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    const list = await this.store.list();
    const rows: SlotRow[] = list.map((s: SlotInfo) => ({
      id: s.id,
      name: s.name,
      detail: `${formatUniverseTime(s.universeTime)} · saved ${ago(s.saved)}`,
      current: s.id === this.current?.id,
    }));
    const note = this.store.durable
      ? 'Saved on this device. EXPORT keeps a copy as a file.'
      : "This browser won't keep saves: use EXPORT before closing.";
    this.picker.update(rows, note);
  }

  private async play(id: string): Promise<void> {
    if (id === this.current?.id) return;
    await this.save();
    const record = await this.store.get(id);
    if (record && this.load(record)) this.picker.setOpen(false);
    await this.refresh();
  }

  /** A name nobody has used yet: "Game 1", "Game 2"… */
  private async freeName(base = 'Game'): Promise<string> {
    const names = new Set((await this.store.list()).map((s) => s.name));
    for (let n = 1; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
  }

  private async newGame(): Promise<void> {
    await this.save();
    this.game.newWorld();
    const time = Date.now();
    this.current = { id: newSlotId(), name: await this.freeName(), created: time, saved: time, universeTime: 0, data: writeSave(this.game.world, now()) };
    await this.save();
    await this.store.setLastSlot(this.current.id);
    this.picker.setOpen(false);
    this.game.hud.showMessage(`NEW GAME\n${this.current.name}`, 'good', 2);
  }

  private async rename(id: string): Promise<void> {
    const record = id === this.current?.id ? this.current : await this.store.get(id);
    if (!record) return;
    const name = window.prompt('Name this save slot', record.name)?.trim();
    if (!name) return;
    record.name = name.slice(0, 40);
    if (record === this.current) await this.save();
    else await this.store.put(record);
    await this.refresh();
  }

  private async remove(id: string): Promise<void> {
    if (id === this.current?.id) return;
    await this.store.remove(id);
    await this.refresh();
  }

  private async exportSlot(id: string): Promise<void> {
    if (id === this.current?.id) await this.save();
    const record = await this.store.get(id);
    if (!record) return;
    downloadJson(`${record.name.replace(/[^\w\- ]+/g, '_')}.json`, record.data);
  }

  /** Read a save file into a new slot (it is checked and upgraded first; nothing changes if it can't be read). */
  private async importSlot(): Promise<void> {
    try {
      const file = await pickJsonFile();
      if (!file) return;
      const data = upgradeSave(file.data);
      // Check that it really loads before keeping it.
      readSave(data, this.game.home.system, now());
      const time = Date.now();
      const names = new Set((await this.store.list()).map((s) => s.name));
      const name = names.has(file.name) ? await this.freeName(file.name) : file.name;
      await this.store.put({ id: newSlotId(), name, created: time, saved: time, universeTime: data.clock.universeTime, data });
      this.game.hud.showMessage(`IMPORTED\n${name}`, 'good', 2);
    } catch (err) {
      this.game.hud.showMessage(`CAN'T IMPORT\n${err instanceof Error ? err.message : String(err)}`, 'bad', 4);
    }
    await this.refresh();
  }
}
