/** Looks for symbols on one strip after the other. Several of these work side by side for `reader.worker.ts`. */
import { Net, type NetFile } from '../../tabs/image/net';
import { findSymbols, type Look } from '../../tabs/image/symbols';

let net: Promise<Net> | null = null;

self.onmessage = async (e: MessageEvent<Look>): Promise<void> => {
  net ??= import('../../tabs/image/notes.json').then((file) => new Net(file.default as unknown as NetFile));
  self.postMessage(findSymbols(e.data.strip, e.data.shift, await net));
};
