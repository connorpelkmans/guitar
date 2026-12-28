/** Renders synthetic guitar audio off the main thread. */
import type { ToneSound } from '../coach/backing';
import { tone } from './band/voices';
import { renderGuitar, type RenderOptions, type SimGuitar, type SimNote } from '../engine/sim/guitar';

export interface RenderJob {
  id: number;
  guitar: SimGuitar;
  notes: readonly SimNote[];
  opts: RenderOptions;
}

export interface ToneJob {
  id: number;
  tone: ToneSound;
  midi: number;
  seconds: number;
  sampleRate: number;
}

const scope = self as unknown as { onmessage: (e: MessageEvent<RenderJob | ToneJob>) => void; postMessage: (m: unknown, t: Transferable[]) => void };

scope.onmessage = ({ data }) => {
  const samples = 'tone' in data ? tone(data.tone, data.midi, data.seconds, data.sampleRate) : renderGuitar(data.guitar, data.notes, data.opts);
  scope.postMessage({ id: data.id, samples }, [samples.buffer]);
};
