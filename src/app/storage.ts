/** IndexedDB, everything on this computer. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TakeLabel } from '../engine/labels';
import type { TrackMap } from '../engine/track/fit';

export interface StoredTake {
  id: string;
  label: TakeLabel;
  samples: Float32Array;
}

/** Someone's own recording of a piece, and how the piece runs along it. */
export interface StoredTrack {
  /** The chart's id. */
  id: string;
  name: string;
  data: Blob;
  map: TrackMap;
  /** Off: the band plays, but the recording is kept. */
  on: boolean;
  addedAt: string;
}

interface Schema extends DBSchema {
  tracks: { key: string; value: StoredTrack };
  kv: { key: string; value: unknown };
  takes: { key: string; value: StoredTake };
  imports: { key: string; value: { id: string; path: string; chart: unknown; addedAt: string } };
}

let db: Promise<IDBPDatabase<Schema>> | null = null;

function open(): Promise<IDBPDatabase<Schema>> {
  db ??= openDB<Schema>('fretcoach', 2, {
    upgrade(d, from) {
      if (from < 1) {
        d.createObjectStore('kv');
        d.createObjectStore('takes', { keyPath: 'id' });
        d.createObjectStore('imports', { keyPath: 'id' });
      }
      if (from < 2) d.createObjectStore('tracks', { keyPath: 'id' });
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
    const d = await open();
    await d.delete('imports', id);
    await d.delete('tracks', id);
  },
  async track(id: string): Promise<StoredTrack | undefined> {
    return (await open()).get('tracks', id);
  },
  async saveTrack(t: StoredTrack): Promise<void> {
    await (await open()).put('tracks', t);
  },
  async removeTrack(id: string): Promise<void> {
    await (await open()).delete('tracks', id);
  },
};
