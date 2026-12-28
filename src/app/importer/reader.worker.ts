/** Reads pictures of tabs away from the main thread, so the page keeps responding. */
import { inkOf } from '../../tabs/image/bitmap';
import { SheetError } from '../../tabs/sheet';
import { readPicture, type Nets, type PictureResult } from '../../tabs/image/index';
import { Net, type NetFile } from '../../tabs/image/net';
import type { TextPiece } from '../../tabs/pdftext';

export interface ReadJob {
  page: number;
  w: number;
  h: number;
  rgba: ArrayBuffer;
  /** Text a PDF has at these places, in pixels of the picture. */
  pieces?: TextPiece[];
}
export type ReadAnswer = { page: number; result: PictureResult } | { page: number; error: string };

let nets: Promise<Nets> | null = null;
const loadNets = async (): Promise<Nets> => {
  const [print, mono] = await Promise.all([import('../../tabs/image/print.json'), import('../../tabs/image/mono.json')]);
  return { print: new Net(print.default as unknown as NetFile), mono: new Net(mono.default as unknown as NetFile) };
};

self.onmessage = async (e: MessageEvent<ReadJob>): Promise<void> => {
  const { page, w, h, rgba, pieces } = e.data;
  try {
    nets ??= loadNets();
    const result = readPicture(inkOf(new Uint8Array(rgba), w, h), await nets, page, pieces);
    self.postMessage({ page, result } satisfies ReadAnswer);
  } catch (err) {
    // Only my own messages make sense to a person.
    if (!(err instanceof SheetError)) console.error(err);
    self.postMessage({ page, error: err instanceof SheetError ? err.message : 'Something in this picture threw me off. Another picture of the same tab may work.' } satisfies ReadAnswer);
  }
};
