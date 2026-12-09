// Where save slots live on the device (persistence.md, "Where saves live"): the browser's
// IndexedDB, a small database every browser has. Browser-only, so it stays out of the simulation
// code; the save itself is plain JSON from src/save/format.ts.
//
// Three tables ("object stores"): `slots`, one row per save slot; `designs`, the design library,
// shared by every slot (persistence.md, "The design library"); and `meta`, which remembers the
// slot played last. If IndexedDB can't be opened (some private-browsing modes), slots are kept in
// memory for the session and `durable` is false, so the game can say saving isn't working.
//
// Python comparison: like a tiny sqlite3 wrapper, except every call returns a Promise (the
// browser does the disk work in the background), so callers `await` them like asyncio.

import type { SaveFile } from '../save/format';
import type { DesignRecord } from '../vessel/designFile';

/** One save slot as stored. */
export interface SlotRecord {
  id: string;
  name: string;
  /** Real time (ms since 1970) the slot was created and last saved. */
  created: number;
  saved: number;
  /** Universe time at the last save, for the save-picker. */
  universeTime: number;
  data: SaveFile;
}

/** The slot list without the saves themselves. */
export type SlotInfo = Omit<SlotRecord, 'data'>;

const DB_NAME = 'astrofarmer';
/** 2: the design library's store (milestone 1 step 15). */
const DB_VERSION = 2;

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('No IndexedDB in this browser'));
      return;
    }
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('slots')) db.createObjectStore('slots', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('designs')) db.createObjectStore('designs', { keyPath: 'id' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Could not open IndexedDB'));
    r.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
  });
}

export class SaveStore {
  private db: IDBDatabase | null = null;
  /** Used when IndexedDB isn't available. */
  private readonly memory = new Map<string, SlotRecord>();
  private readonly memoryDesigns = new Map<string, DesignRecord>();
  private readonly memoryMeta = new Map<string, unknown>();
  private memoryLast: string | null = null;
  /** True when saves go to the device's storage (they survive closing the game). */
  durable = false;

  static async open(): Promise<SaveStore> {
    const s = new SaveStore();
    try {
      s.db = await openDb();
      s.durable = true;
    } catch (err) {
      console.warn('Saving to memory only:', err);
    }
    return s;
  }

  private tx(store: 'slots' | 'meta' | 'designs', mode: IDBTransactionMode): IDBObjectStore {
    return this.db!.transaction(store, mode).objectStore(store);
  }

  /** Every slot, most recently saved first. */
  async list(): Promise<SlotInfo[]> {
    const all = this.db ? await request(this.tx('slots', 'readonly').getAll() as IDBRequest<SlotRecord[]>) : [...this.memory.values()];
    return all.map(({ data: _data, ...info }) => info).sort((a, b) => b.saved - a.saved);
  }

  async get(id: string): Promise<SlotRecord | undefined> {
    if (!this.db) return this.memory.get(id);
    return request(this.tx('slots', 'readonly').get(id) as IDBRequest<SlotRecord | undefined>);
  }

  /** Write a slot (one transaction: a save is either all there or not at all). */
  async put(slot: SlotRecord): Promise<void> {
    if (!this.db) {
      this.memory.set(slot.id, structuredClone(slot));
      return;
    }
    await request(this.tx('slots', 'readwrite').put(slot));
  }

  async remove(id: string): Promise<void> {
    if (!this.db) {
      this.memory.delete(id);
      return;
    }
    await request(this.tx('slots', 'readwrite').delete(id));
  }

  /** The slot played last, if any. */
  async lastSlot(): Promise<string | null> {
    if (!this.db) return this.memoryLast;
    return ((await request(this.tx('meta', 'readonly').get('lastSlot'))) as string | undefined) ?? null;
  }

  async setLastSlot(id: string): Promise<void> {
    if (!this.db) {
      this.memoryLast = id;
      return;
    }
    await request(this.tx('meta', 'readwrite').put(id, 'lastSlot'));
  }

  /** A remembered setting (in `meta`). */
  async getMeta(key: string): Promise<unknown> {
    if (!this.db) return this.memoryMeta.get(key);
    return request(this.tx('meta', 'readonly').get(key));
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    if (!this.db) {
      this.memoryMeta.set(key, value);
      return;
    }
    await request(this.tx('meta', 'readwrite').put(value, key));
  }

  // ---- The design library ----

  /** Every design, most recently changed first. */
  async designs(): Promise<DesignRecord[]> {
    const all = this.db ? await request(this.tx('designs', 'readonly').getAll() as IDBRequest<DesignRecord[]>) : [...this.memoryDesigns.values()];
    return all.sort((a, b) => b.saved - a.saved);
  }

  async putDesign(d: DesignRecord): Promise<void> {
    if (!this.db) {
      this.memoryDesigns.set(d.id, structuredClone(d));
      return;
    }
    await request(this.tx('designs', 'readwrite').put(d));
  }

  async removeDesign(id: string): Promise<void> {
    if (!this.db) {
      this.memoryDesigns.delete(id);
      return;
    }
    await request(this.tx('designs', 'readwrite').delete(id));
  }
}

/** A new slot (or design) id: random is fine here (it names a record, it isn't world content). */
export function newSlotId(prefix = 'slot'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Offer a save as a file download (Export). */
export function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Ask the player for a file and read it as JSON (Import). Resolves null if they cancel. */
export function pickJsonFile(): Promise<{ name: string; data: unknown } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      file
        .text()
        .then((text) => resolve({ name: file.name.replace(/\.json$/i, ''), data: JSON.parse(text) as unknown }))
        .catch(reject);
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
