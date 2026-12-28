/** Opens a PDF with pdf.js (Apache-2.0), fetched only when it's needed. */
import { SheetError } from '../../tabs/sheet';
import { pageText, type TextPiece } from '../../tabs/pdftext';

export interface PdfPage {
  text: string | null;
  pieces: TextPiece[];
  /** Draws the page, so that a number on a normal printed tab is about 16 pixels high. */
  draw(): Promise<ImageData>;
  /** Pixels per PDF unit in that drawing. */
  scale: number;
}

const DPI = 200;
export const MAX_PAGES = 30;

export async function openPdf(bytes: Uint8Array): Promise<PdfPage[]> {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: bytes, wasmUrl: new URL('pdfjs/', document.baseURI).href, useSystemFonts: true, verbosity: 0 }).promise;
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new SheetError('This PDF has a password. Save a copy without one and try again.');
    throw new SheetError('I can’t open that PDF. It may be damaged.');
  }
  if (doc.numPages > MAX_PAGES) throw new SheetError(`This PDF has ${doc.numPages} pages. I read up to ${MAX_PAGES}, so save just the song you want as its own PDF.`);
  const pages: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    // Huge or tiny pages come from odd exports; keep the picture a sensible size.
    const scale = Math.min(DPI / 72, 2500 / Math.max(base.width, base.height));
    const view = page.getViewport({ scale });
    const content = await page.getTextContent();
    const pieces: TextPiece[] = [];
    for (const item of content.items) {
      if (!('str' in item) || item.str === '') continue;
      const [a, b, , , x, y] = pdfjs.Util.transform(base.transform, item.transform) as number[];
      // Only upright text can be part of a line.
      if (Math.abs(b) > Math.abs(a) * 0.1) continue;
      pieces.push({ str: item.str, x, y, w: item.width, h: Math.abs(a) });
    }
    pages.push({
      text: pageText(pieces), pieces, scale,
      draw: async () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(view.width);
        canvas.height = Math.ceil(view.height);
        const g = canvas.getContext('2d', { willReadFrequently: true })!;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: g, viewport: view }).promise;
        return g.getImageData(0, 0, canvas.width, canvas.height);
      },
    });
  }
  return pages;
}
