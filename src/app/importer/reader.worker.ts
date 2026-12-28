/** Reads pictures of tabs away from the main thread, so the page keeps responding. */
import { inkOf } from '../../tabs/image/bitmap';
import { SheetError } from '../../tabs/sheet';
import { reading, type Nets, type PictureResult } from '../../tabs/image/index';
import { findSymbols, type Look, type Reading, type Sym } from '../../tabs/image/symbols';
import { Net, type NetFile } from '../../tabs/image/net';
import type { TextPiece } from '../../tabs/pdftext';

export interface ReadJob {
  page: number;
  w: number;
  h: number;
  rgba: ArrayBuffer;
  /** Text a PDF has at these places, in pixels of the picture. */
  pieces?: TextPiece[];
  /** How many threads this page may use. */
  threads: number;
}
export type ReadAnswer = { page: number; result: PictureResult } | { page: number; error: string };
/** On the way: this many of these staves have been looked at. */
export interface ReadStep {
  staves: [done: number, of: number];
}

let nets: Promise<Nets> | null = null;
const loadNets = async (): Promise<Nets> => {
  const [print, mono, notes] = await Promise.all([import('../../tabs/image/print.json'), import('../../tabs/image/mono.json'), import('../../tabs/image/notes.json')]);
  const net = (file: { default: unknown }): Net => new Net(file.default as NetFile);
  return { print: net(print), mono: net(mono), notes: net(notes) };
};

/** Reading ordinary notes takes long. All cores of the computer share the work, one staff each. */
class Helpers {
  private readonly free: (Worker | null)[];

  constructor(count: number, private readonly nets: Nets) {
    this.free = Array.from({ length: count }, () => null);
  }

  async look(looks: readonly Look[]): Promise<Sym[][]> {
    const found: Sym[][] = [];
    // The longest ones first, so that none is left to wait for at the end.
    const order = looks.map((_, i) => i).sort((a, b) => looks[b].strip.data.length - looks[a].strip.data.length);
    let done = 0;
    await Promise.all(this.free.map(async (_, k) => {
      for (let i = order.shift(); i !== undefined; i = order.shift()) {
        found[i] = await this.one(k, looks[i]);
        self.postMessage({ staves: [++done, looks.length] } satisfies ReadStep);
      }
    }));
    return found;
  }

  private async one(k: number, look: Look): Promise<Sym[]> {
    try {
      const worker = (this.free[k] ??= new Worker(new URL('./symbols.worker.ts', import.meta.url), { type: 'module' }));
      return await new Promise<Sym[]>((ok, no) => {
        worker.onmessage = (e: MessageEvent<Sym[]>) => ok(e.data);
        worker.onerror = (e) => no(new Error(e.message));
        worker.postMessage(look);
      });
    } catch {
      return findSymbols(look.strip, look.shift, this.nets.notes);
    }
  }
}

async function together<T>(job: Reading<T>, helpers: Helpers): Promise<T> {
  let step = job.next();
  while (!step.done) step = job.next(await helpers.look(step.value));
  return step.value;
}

let helpers: Helpers | null = null;

self.onmessage = async (e: MessageEvent<ReadJob>): Promise<void> => {
  const { page, w, h, rgba, pieces, threads } = e.data;
  try {
    nets ??= loadNets();
    helpers ??= new Helpers(threads, await nets);
    const result = await together(reading(inkOf(new Uint8Array(rgba), w, h), await nets, page, pieces), helpers);
    self.postMessage({ page, result } satisfies ReadAnswer);
  } catch (err) {
    // Only my own messages make sense to a person.
    if (!(err instanceof SheetError)) console.error(err);
    self.postMessage({ page, error: err instanceof SheetError ? err.message : 'Something in this picture threw me off. Another picture of the same tab may work.' } satisfies ReadAnswer);
  }
};
