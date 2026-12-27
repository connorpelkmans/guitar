/** Asks the render workers for synthetic guitar audio. */
import type { RenderOptions, SimGuitar, SimNote } from '../engine/sim/guitar';
import RenderWorker from './render.worker?worker';

const workers: Worker[] = [];
const waiting = new Map<number, (x: Float32Array<ArrayBuffer>) => void>();
let nextId = 1;
let turn = 0;

function pool(): Worker {
  if (workers.length === 0) {
    for (let i = 0; i < 2; i++) {
      const w = new RenderWorker();
      w.onmessage = (e: MessageEvent<{ id: number; samples: Float32Array<ArrayBuffer> }>) => {
        waiting.get(e.data.id)?.(e.data.samples);
        waiting.delete(e.data.id);
      };
      workers.push(w);
    }
  }
  return workers[turn++ % workers.length];
}

export function renderAsync(guitar: SimGuitar, notes: readonly SimNote[], opts: RenderOptions): Promise<Float32Array<ArrayBuffer>> {
  return new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    pool().postMessage({ id, guitar, notes, opts });
  });
}
