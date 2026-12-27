/** IndexedDB, everything on this computer. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TakeLabel } from '../engine/labels';

export interface StoredTake {
  id: string;
  label: TakeLabel;
  samples: Float32Array;
}

interface Schema extends DBSchema {
  kv: { key: string; value: unknown };
  takes: { key: string; value: StoredTake };
  imports: { key: string; value: { id: string; path: string; chart: unknown; addedAt: string } };
}

let db: Promise<IDBPDatabase<Schema>> | null = null;

function open(): Promise<IDBPDatabase<Schema>> {
  db ??= openDB<Schema>('fretcoach', 1, {
    upgrade(d) {
      d.createObjectStore('kv');
      d.createObjectStore('takes', { keyPath: 'id' });
      d.createObjectStore('imports', { keyPath: 'id' });
    },
  });
  return db;
}

export const storage = {
  async get<T>(key: string): Promise<T | undefined> {
    return (await open()).get('kv', key) as Promise<T | undefined>;
  },
  async set(key: string, value: unknown): Promise<void> {
    await (await open()).put('kv', value, key);
  },
  async remove(key: string): Promise<void> {
    await (await open()).delete('kv', key);
  },
  async takes(): Promise<StoredTake[]> {
    return (await open()).getAll('takes');
  },
  async saveTake(t: StoredTake): Promise<void> {
    await (await open()).put('takes', t);
  },
  async removeTake(id: string): Promise<void> {
    await (await open()).delete('takes', id);
  },
  async imports(): Promise<Schema['imports']['value'][]> {
    return (await open()).getAll('imports');
  },
  async saveImport(v: Schema['imports']['value']): Promise<void> {
    await (await open()).put('imports', v);
  },
  async removeImport(id: string): Promise<void> {
    await (await open()).delete('imports', id);
  },
};
