/** Renders synthetic guitar audio off the main thread. */
import { renderGuitar, type RenderOptions, type SimGuitar, type SimNote } from '../engine/sim/guitar';

export interface RenderJob {
  id: number;
  guitar: SimGuitar;
  notes: readonly SimNote[];
  opts: RenderOptions;
}

const scope = self as unknown as { onmessage: (e: MessageEvent<RenderJob>) => void; postMessage: (m: unknown, t: Transferable[]) => void };

scope.onmessage = ({ data }) => {
  const samples = renderGuitar(data.guitar, data.notes, data.opts);
  scope.postMessage({ id: data.id, samples }, [samples.buffer]);
};
