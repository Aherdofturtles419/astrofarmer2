// The design library and the rocket editor (design/systems/vehicle-assembly.md): which design is
// open, saving it as it changes, the library's New / Open / Rename / Copy / Delete / Export /
// Import, and Launch. Ties the editor model (src/vessel/editor.ts), its screen
// (src/ui/editorScreen.ts), the library screen (src/ui/designLibrary.ts), the device storage
// (src/platform/saveStore.ts) and the game together, as src/slots.ts does for save slots.
//
// The library lives outside the save slots: every slot sees the same designs. A vessel keeps its
// own copy of its parts, so changing or deleting a design never changes a vessel.

import type { Game } from './game';
import { downloadJson, newSlotId, pickJsonFile, type SaveStore } from './platform/saveStore';
import { DesignLibrary, type DesignRow } from './ui/designLibrary';
import { EditorScreen } from './ui/editorScreen';
import { BUILT_IN_DESIGNS, type RocketDesign } from './vessel/design';
import { DesignEditor } from './vessel/editor';
import { DESIGN_VERSION, designFile, freeDesignName, readDesign, readDesignFile, type DesignRecord } from './vessel/designFile';
import { readouts } from './vessel/staging';
import { SURFACE_GRAVITY } from './config';

/** Wait this long after the last change before writing the design (s). */
const SAVE_DELAY = 0.5;

export class Designs {
  private readonly game: Game;
  private readonly store: SaveStore;
  private readonly screen: EditorScreen;
  private readonly library: DesignLibrary;
  private records: DesignRecord[] = [];
  /** The design open in the editor. */
  private current: DesignRecord | null = null;
  private saveTimer = 0;

  private constructor(game: Game, store: SaveStore) {
    this.game = game;
    this.store = store;
    this.screen = new EditorScreen({
      launch: (design) => this.launch(design),
      library: () => void this.showLibrary(),
    });
    this.library = new DesignLibrary({
      open: (id) => this.openDesign(id),
      rename: (id) => void this.rename(id),
      copy: (id) => void this.copy(id),
      remove: (id) => void this.remove(id),
      exportDesign: (id) => this.exportDesign(id),
      newDesign: () => void this.newDesign(),
      importDesign: () => void this.importDesign(),
      close: () => this.closeLibrary(),
    });
    game.hooks.openEditor = () => void this.openEditor();
    game.hooks.editorOpen = () => this.screen.open || this.library.open;
  }

  /** Read the library (putting the built-in designs in it the first time). */
  static async start(game: Game, store: SaveStore): Promise<Designs> {
    const d = new Designs(game, store);
    if ((await store.getMeta('designsSeeded')) !== true) {
      let t = Date.now() - BUILT_IN_DESIGNS.length;
      for (const design of [...BUILT_IN_DESIGNS].reverse()) {
        await store.putDesign({ id: newSlotId('design'), saved: t++, version: DESIGN_VERSION, design: structuredClone(design) });
      }
      await store.setMeta('designsSeeded', true);
    }
    await d.reload();
    return d;
  }

  private async reload(): Promise<void> {
    const out: DesignRecord[] = [];
    for (const r of await this.store.designs()) {
      try {
        out.push({ ...r, design: readDesign(r.design, r.version), version: DESIGN_VERSION });
      } catch (err) {
        console.warn(`Skipping a design that can't be read:`, err);
      }
    }
    this.records = out;
  }

  get isOpen(): boolean {
    return this.screen.open || this.library.open;
  }

  /** The editor button (creative: anywhere) and the VAB: the design edited last, or the library. */
  async openEditor(): Promise<void> {
    this.game.vessels.setOpen(false);
    const last = (await this.store.getMeta('lastDesign')) as string | undefined;
    const record = this.records.find((r) => r.id === last);
    if (record) this.openDesign(record.id);
    else await this.showLibrary();
  }

  /** Leave the editor and the library, back to the game. */
  close(): void {
    this.flush();
    this.screen.hide();
    this.library.setOpen(false);
  }

  private openDesign(id: string): void {
    const record = this.records.find((r) => r.id === id);
    if (!record) return;
    this.flush();
    this.current = record;
    const ed = new DesignEditor(record.design);
    ed.onChange = () => this.changed();
    this.library.setOpen(false);
    this.screen.show(ed);
    void this.store.setMeta('lastDesign', id);
  }

  /** The editor changed the design: save it soon. */
  private changed(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), SAVE_DELAY * 1000);
  }

  /** Save the open design now, if it changed. */
  private flush(): void {
    clearTimeout(this.saveTimer);
    const r = this.current;
    if (!r || !this.screen.open) return;
    const design = this.screen.editor.toDesign();
    if (JSON.stringify(design) === JSON.stringify(r.design)) return;
    r.design = design;
    r.saved = Date.now();
    void this.store.putDesign(r);
    // A key moment for the save slot too (persistence.md, "When it saves").
    this.game.hooks.save();
  }

  private rows(): DesignRow[] {
    return this.records.map((r) => ({
      id: r.id,
      design: r.design,
      deltaV: readouts(r.design, SURFACE_GRAVITY).deltaVVacuum,
      current: this.screen.open && r === this.current,
    }));
  }

  private async showLibrary(): Promise<void> {
    this.flush();
    await this.reload();
    if (this.current) this.current = this.records.find((r) => r.id === this.current!.id) ?? null;
    this.game.vessels.setOpen(false);
    this.library.setOpen(true);
    this.library.update(this.rows());
  }

  private closeLibrary(): void {
    this.library.setOpen(false);
  }

  private async add(design: RocketDesign): Promise<DesignRecord> {
    const record: DesignRecord = { id: newSlotId('design'), saved: Date.now(), version: DESIGN_VERSION, design };
    await this.store.putDesign(record);
    this.records.unshift(record);
    return record;
  }

  private async newDesign(): Promise<void> {
    const name = freeDesignName('New rocket', this.records.map((r) => r.design.name));
    const r = await this.add({ name, parts: [] });
    this.openDesign(r.id);
  }

  private async rename(id: string): Promise<void> {
    const r = this.records.find((x) => x.id === id);
    if (!r) return;
    const name = window.prompt('Name this design', r.design.name)?.trim();
    if (!name) return;
    r.design = { ...r.design, name: name.slice(0, 40) };
    r.saved = Date.now();
    await this.store.putDesign(r);
    this.library.update(this.rows());
  }

  private async copy(id: string): Promise<void> {
    const r = this.records.find((x) => x.id === id);
    if (!r) return;
    const design = structuredClone(r.design);
    design.name = freeDesignName(`${design.name} copy`, this.records.map((x) => x.design.name));
    await this.add(design);
    this.library.update(this.rows());
  }

  private async remove(id: string): Promise<void> {
    await this.store.removeDesign(id);
    this.records = this.records.filter((r) => r.id !== id);
    if (this.current?.id === id) {
      this.current = null;
      this.screen.hide();
    }
    this.library.update(this.rows());
  }

  private exportDesign(id: string): void {
    const r = this.records.find((x) => x.id === id);
    if (r) downloadJson(`${r.design.name.replace(/[^\w\- ]+/g, '_')}.rocket.json`, designFile(r.design));
  }

  private async importDesign(): Promise<void> {
    try {
      const file = await pickJsonFile();
      if (!file) return;
      const design = readDesignFile(file.data);
      design.name = freeDesignName(design.name, this.records.map((r) => r.design.name));
      await this.add(design);
      this.game.hud.showMessage(`IMPORTED\n${design.name}`, 'good', 2);
    } catch (err) {
      this.game.hud.showMessage(`CAN'T IMPORT\n${err instanceof Error ? err.message : String(err)}`, 'bad', 4);
    }
    this.library.update(this.rows());
  }

  /** Launch: roll the design out to the pad (asking first if a vessel stands there). */
  private launch(design: RocketDesign): void {
    this.flush();
    const busy = this.game.padOccupant();
    const go = (): void => {
      this.close();
      this.game.launch(design);
    };
    if (busy) this.screen.ask(`${busy} is standing on the pad. Only one vessel fits there.`, 'RECOVER IT', go);
    else go();
  }

  /** Debug and screenshots: open the editor on a new copy of a built-in design (or an empty one). */
  async debugOpen(name?: string): Promise<void> {
    const base = BUILT_IN_DESIGNS.find((d) => d.name === name);
    const design: RocketDesign = base ? structuredClone(base) : { name: 'New rocket', parts: [] };
    design.name = freeDesignName(base ? `${design.name} copy` : design.name, this.records.map((r) => r.design.name));
    const r = await this.add(design);
    this.openDesign(r.id);
  }

  /** Debug and screenshots: the editor screen. */
  get debugScreen(): EditorScreen {
    return this.screen;
  }

  /** The open editor's model (debug and screenshots). */
  get editor(): DesignEditor | null {
    return this.screen.open ? this.screen.editor : null;
  }
}
