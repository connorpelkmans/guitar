/** Turns whatever the player hands over (files, a pasted picture, pasted text) into something to review. */
import type { model } from '@coderline/alphatab';
import type { PageNotes, PictureResult } from '../../tabs/image/index';
import { likely, partsOf, type ScorePart } from '../../tabs/image/score';
import { SheetError, type Box, type Sheet } from '../../tabs/sheet';
import { readTextTab } from '../../tabs/text';
import { listTracks, type TrackInfo } from './convert';
import { decodeText, detect, rtfText, wordText } from './detect';
import { readScore } from './load';
import type { ReadAnswer, ReadJob, ReadStep } from './reader.worker';

export interface PageView {
  /** The page the way it was read: straightened and upright. */
  canvas: HTMLCanvasElement;
}

/** One instrument of a score printed in ordinary notes. */
export interface PartChoice {
  /** From the text of a PDF. A picture has only the printed name itself: see `label`. */
  name?: string;
  /** The printed name, cut out of the page. */
  label?: string;
  about: string;
  sheet: Sheet;
}

export type Opened =
  | { kind: 'score'; name: string; score: model.Score; tracks: TrackInfo[] }
  | { kind: 'sheet'; name: string; source: 'text' | 'picture' | 'pdf'; sheet: Sheet; pages: PageView[]; skipped: string[] }
  | { kind: 'parts'; name: string; source: 'picture' | 'pdf'; parts: PartChoice[]; start: number; pages: PageView[]; skipped: string[] };

export const ACCEPT = '.gp,.gp3,.gp4,.gp5,.gpx,.gp7,.gp8,.xml,.musicxml,.mxl,.pdf,.txt,.tab,.crd,.btab,.md,.rtf,.docx,.html,.htm,image/*';
const MAX_BYTES = 60 * 1024 * 1024;

export type Progress = (words: string) => void;

export async function openText(text: string, name = 'Pasted Tab'): Promise<Opened> {
  return { kind: 'sheet', name, source: 'text', sheet: readTextTab(text), pages: [], skipped: [] };
}

export async function openFiles(files: readonly File[], progress: Progress): Promise<Opened> {
  if (files.length === 0) throw new SheetError('There was no file in that.');
  const inside = await Promise.all(files.map(async (file) => {
    if (file.size > MAX_BYTES) throw new SheetError(`${file.name} is over 60 MB. That’s too big for a tab.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { file, bytes, kind: detect(bytes, file.name) };
  }));
  for (const { file, kind } of inside) if (typeof kind === 'object') throw new SheetError(files.length > 1 ? `${file.name}: ${kind.cannot}` : kind.cannot);
  const name = files[0].name.replace(/\.[^.]+$/, '');
  if (inside.every((f) => f.kind === 'picture')) {
    // Photos of a book: page 2 after page 1, page 10 after page 9.
    const sorted = [...inside].sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
    const pictures: Picture[] = [];
    for (const f of sorted) pictures.push({ image: await decode(f.file) });
    return readPictures(name, 'picture', pictures, progress);
  }
  if (files.length > 1) throw new SheetError('Add one file at a time. Only pictures can come as a set, one for each page.');
  const { bytes, kind } = inside[0];
  switch (kind) {
    case 'empty': throw new SheetError('That file is empty.');
    case 'score': {
      progress('Opening the score…');
      const score = await readScore(bytes);
      return { kind: 'score', name, score, tracks: listTracks(score) };
    }
    case 'text': return openText(decodeText(bytes), name);
    case 'rtf': return openText(rtfText(decodeText(bytes)), name);
    case 'word': return openText(await wordText(bytes), name);
    default: return openPages(bytes, name, progress);
  }
}

async function openPages(bytes: Uint8Array, name: string, progress: Progress): Promise<Opened> {
  progress('Opening the PDF…');
  const { openPdf } = await import('./pdf');
  const pages = await openPdf(bytes);
  const text = pages.map((p) => p.text ?? '').join('\n\n');
  // A typed tab saved as PDF still has all its characters: no need to look at the picture.
  if (/[-–—|]{3}/.test(text)) {
    try {
      const opened = await openText(text, name);
      if (opened.kind === 'sheet' && opened.sheet.bars.some((b) => b.notes.length)) return { ...opened, source: 'pdf' };
    } catch {
      // Dashes in ordinary text. Look at the pages instead.
    }
  }
  const pictures = pages.map((p): Picture => ({ image: p.draw, pieces: p.pieces.map((t) => ({ str: t.str, x: t.x * p.scale, y: t.y * p.scale, w: t.w * p.scale, h: t.h * p.scale })) }));
  return readPictures(name, 'pdf', pictures, progress);
}

interface Picture {
  image: ImageData | (() => Promise<ImageData>);
  pieces?: ReadJob['pieces'];
}

const LARGEST = 3200;
/** Long screenshots may be longer than that, up to what a canvas holds, as long as they have no more pixels than a photo. */
const PIXELS = 7.7e6;
const LONGEST = 16000;

/** Any picture Chrome can show, the right way up, as pixels. */
async function decode(file: Blob): Promise<ImageData> {
  let source: CanvasImageSource & { width: number; height: number };
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // SVG only opens through an image element.
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      await new Promise((ok, no) => {
        img.onload = ok;
        img.onerror = no;
        img.src = url;
      });
    } catch {
      throw new SheetError('Chrome can’t open that picture. Save it as PNG or JPEG and try again.');
    } finally {
      URL.revokeObjectURL(url);
    }
    source = img;
  }
  const long = Math.max(source.width, source.height);
  const scale = Math.min(1, LONGEST / long, Math.max(LARGEST / long, Math.sqrt(PIXELS / (source.width * source.height))));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return g.getImageData(0, 0, canvas.width, canvas.height);
}

/** The picture turned the way the reader turned it, so that its boxes fit. */
function straightened(image: ImageData, t: PictureResult['turned']): HTMLCanvasElement {
  const from = document.createElement('canvas');
  from.width = image.width;
  from.height = image.height;
  from.getContext('2d')!.putImageData(image, 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = t.w;
  canvas.height = t.h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, t.w, t.h);
  g.translate(t.w / 2, t.h / 2);
  g.rotate(-t.angle);
  g.scale(t.scale, t.scale);
  g.rotate((t.quarters * Math.PI) / 2);
  g.drawImage(from, -image.width / 2, -image.height / 2);
  return canvas;
}

async function readPictures(name: string, source: 'picture' | 'pdf', pictures: Picture[], progress: Progress): Promise<Opened> {
  const answers: ({ sheet: Sheet; notes?: PageNotes; view: PageView } | { error: string })[] = [];
  let next = 0;
  let done = 0;
  const say = (): void => progress(pictures.length > 1 ? `Reading page ${Math.min(done + 1, pictures.length)} of ${pictures.length}…` : 'Reading the tab…');
  /** Takes one page after the other until none is left. */
  const reader = async (): Promise<void> => {
    const worker = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });
    try {
      for (let i = next++; i < pictures.length; i = next++) {
        const p = pictures[i];
        const image = typeof p.image === 'function' ? await p.image() : p.image;
        const answer = await new Promise<ReadAnswer>((ok, no) => {
          worker.onmessage = (e: MessageEvent<ReadAnswer | ReadStep>) => {
            if (!('staves' in e.data)) return ok(e.data);
            const [read, of] = e.data.staves;
            // Alone on the page, the number of the staff says how far it is.
            if (pictures.length === 1 && of > 6) progress(`Reading the notes: ${read} of ${of} staves…`);
          };
          worker.onerror = (e) => no(new Error(e.message || 'The reader stopped.'));
          const copy = image.data.slice().buffer;
          worker.postMessage({ page: i, w: image.width, h: image.height, rgba: copy, pieces: p.pieces, threads } satisfies ReadJob, [copy]);
        });
        answers[i] = 'error' in answer ? answer : { sheet: answer.result.sheet, notes: answer.result.notes, view: { canvas: straightened(image, answer.result.turned) } };
        done++;
        say();
      }
    } finally {
      worker.terminate();
    }
  };
  say();
  const cores = navigator.hardwareConcurrency || 2;
  const readers = Math.min(pictures.length, 4, Math.max(1, cores - 1));
  const threads = Math.max(1, Math.min(8, Math.floor(cores / readers)));
  await Promise.all(Array.from({ length: readers }, reader));

  const pages: PageView[] = [];
  const sheets: Sheet[] = [];
  const scores: { notes: PageNotes; from: number }[] = [];
  const failed: { page: number; error: string }[] = [];
  // A tab says more than notes do. Where there is one, pages of notes only are something else.
  const tabs = answers.some((a) => 'sheet' in a && !a.notes);
  answers.forEach((a, i) => {
    if ('sheet' in a && a.notes && tabs) a = { error: 'This page has only ordinary notes, while the others have a tab.' };
    if ('error' in a) {
      failed.push({ page: i + 1, error: a.error });
      return;
    }
    // Pages without a tab drop out, so the boxes have to follow.
    if (a.notes) scores.push({ notes: a.notes, from: i });
    else for (const bar of a.sheet.bars) for (const box of [bar.box, ...bar.notes.map((n) => n.box)]) if (box) box.page = pages.length;
    pages.push(a.view);
    sheets.push(a.sheet);
  });
  if (sheets.length === 0) throw new SheetError(pictures.length > 1 ? `I found no tab on any of the ${pictures.length} pages. ${failed[0].error}` : failed[0].error);
  // A PDF can have a cover or pages of notes. Photos were all chosen, so there it matters what went wrong.
  const numbers = failed.map((f) => f.page);
  const list = numbers.length > 1 ? `pages ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}` : `page ${numbers[0]}`;
  const skipped = failed.length === 0 ? [] : source === 'pdf' ? [`I found no tab I can read on ${list}.`] : failed.map((f) => (pictures.length > 1 ? `Page ${f.page}: ${f.error}` : f.error));
  if (scores.length === 0) return { kind: 'sheet', name, source, sheet: joinPages(sheets), pages, skipped };

  const head = joinPages(sheets);
  const found = partsOf(scores.map((s) => s.notes)).filter((p) => p.notes > 0);
  if (found.length === 0) throw new SheetError('I found lines of music on this page, but no notes I can read.');
  const parts = found.map((p): PartChoice => {
    const label = p.label ? cut(pages[scores.findIndex((s) => s.from === p.label!.page)].canvas, p.label) : undefined;
    const pieces = p.label ? pictures[p.label.page].pieces : undefined;
    // Pages that were turned upright no longer fit their text.
    const said = pieces?.filter((t) => t.x + t.w / 2 > p.label!.x && t.x + t.w / 2 < p.label!.x + p.label!.w && t.y > p.label!.y - 2 && t.y - t.h < p.label!.y + p.label!.h).map((t) => t.str.trim()).join(' ').trim();
    for (const bar of p.sheet.bars) for (const box of [bar.box, ...bar.notes.map((n) => n.box)]) if (box) box.page = scores.findIndex((s) => s.from === box.page);
    return { ...(said && /[a-z]{2}/i.test(said) ? { name: said } : {}), ...(label ? { label } : {}), about: `${clefName(p)} · ${p.notes} Notes`, sheet: { ...p.sheet, title: head.title, artist: head.artist, bpm: head.bpm } };
  });
  if (parts.length === 1) return { kind: 'sheet', name, source, sheet: parts[0].sheet, pages, skipped };
  return { kind: 'parts', name, source, parts, start: likely(found), pages, skipped };
}

function clefName({ clef }: ScorePart): string {
  if (!clef) return 'Notes';
  if (clef.kind === 'F') return 'Bass Clef';
  if (clef.kind === 'C') return 'C Clef';
  return clef.octave === -1 ? 'Guitar Clef' : clef.octave === -2 ? 'Treble Clef, Two Octaves Lower' : 'Treble Clef';
}

/** A piece of the page as a picture of its own. */
function cut(page: HTMLCanvasElement, box: Box): string {
  const pad = Math.round(box.h * 0.25);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.w) + pad * 2;
  canvas.height = Math.round(box.h) + pad * 2;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(page, box.x - pad, box.y - pad, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

/** Page after page, one song. */
export function joinPages(sheets: readonly Sheet[]): Sheet {
  const first = sheets[0];
  return {
    ...first,
    title: sheets.find((s) => s.title)?.title, artist: sheets.find((s) => s.artist)?.artist, bpm: sheets.find((s) => s.bpm)?.bpm,
    meter: first.meter ?? sheets.find((s) => s.meter)?.meter, tuning: sheets.find((s) => s.tuning)?.tuning, capo: sheets.find((s) => s.capo)?.capo,
    bars: sheets.flatMap((s) => s.bars), remarks: [...new Set(sheets.flatMap((s) => s.remarks))],
  };
}
