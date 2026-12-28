/** Asks the render workers for synthetic guitar and band audio. */
import type { RenderOptions, SimGuitar, SimNote } from '../engine/sim/guitar';
import type { ToneSound } from '../coach/backing';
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

export function toneAsync(sound: ToneSound, midi: number, seconds: number, sampleRate: number): Promise<Float32Array<ArrayBuffer>> {
  return new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    pool().postMessage({ id, tone: sound, midi, seconds, sampleRate });
  });
}
