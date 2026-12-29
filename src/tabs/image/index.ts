/** One picture in, a tab sheet out. */
export type { PageNotes, ScorePart };
import { SheetError, USUAL, type Sheet } from '../sheet';
import { readTextTab } from '../text';
import { quarter, turn, type Ink } from './bitmap';
import { checkNumbers, chordsOver, headOf, type TextPiece } from '../pdftext';
import type { Net } from './net';
import { readStaves } from './notation';
import { holds, readPrinted, type PrintedStaff } from './printed';
import { likely, partsOf, readNotes, type PageNotes, type ScorePart } from './score';
import { atOnce, type Reading } from './symbols';
import { dropLedgers, findStaves, leanOf, straightLines, toTheEdge, withoutRow, type Staff } from './staves';
import { findTempo } from './tempo';
import { readTyped, typedOnes, type TypedPage } from './typed';

export interface Nets {
  print: Net;
  mono: Net;
  notes: Net;
}

export interface PictureResult {
  sheet: Sheet;
  /** The straightened picture the boxes refer to: how it was turned. */
  turned: { scale: number; quarters: number; angle: number; w: number; h: number };
  kind: 'typed' | 'printed' | 'notes';
  /** Where the music begins. */
  top: number;
  /** Ordinary notes instead of a tab: everything on the page, so that pages and instruments can be sorted afterwards. */
  notes?: PageNotes;
}

const LARGEST = 2600;
/** A long screenshot of a phone may be taller, as long as it isn't more work than a page. */
const PIXELS = 4.8e6;
const ONLY_NOTES = 'From a picture I read notes, rhythm, slides, hammer-ons and pull-offs. Bends, vibrato and palm mutes are up to you: click a note and choose how it’s played.';
const PLAYER = 'There’s a playback line across this picture. I left it out. Check the numbers right under it.';

export const readPicture = (source: Ink, nets: Nets, page = 0, pieces: readonly TextPiece[] = []): PictureResult => atOnce(reading(source, nets, page, pieces), nets.notes);

export function* reading(source: Ink, nets: Nets, page = 0, pieces: readonly TextPiece[] = []): Reading<PictureResult> {
  let ink = source;
  const scale = Math.min(1, Math.max(LARGEST / Math.max(ink.w, ink.h), Math.sqrt(PIXELS / (ink.w * ink.h))));
  if (scale < 1) ink = turn(ink, 0, scale);
  // Upright first. Only when that gives little, the picture may be lying on its side.
  const tries: (() => { ink: Ink; quarters: number; angle: number })[] = [
    () => ({ ink, quarters: 0, angle: leanOf(ink).angle }),
    // A PDF with upright words on it isn't lying on its side.
    ...(pieces.length > 20 ? [] : ([1, 3] as const)).map((quarters) => () => {
      const side = quarter(ink, quarters === 1);
      return { ink: side, quarters, angle: leanOf(side).angle };
    }),
  ];
  let best: (PictureResult & { score: number }) | null = null;
  let failure: Error | null = null;
  for (const make of tries) {
    if (best && best.score >= 6) break;
    const t = make();
    try {
      const straight = Math.abs(t.angle) < 0.0015 ? t.ink : turn(t.ink, -t.angle);
      const r = yield* readUpright(straight, nets, page);
      // Lying on their side, chord diagrams and tables look like tabs as well. A real one has plenty of clear numbers.
      const notes = r.sheet.bars.flatMap((b) => b.notes);
      if (t.quarters !== 0 && (notes.length < r.sheet.bars.length * 1.7 || notes.filter((n) => n.doubt).length > notes.length * 0.3)) continue;
      if (!best || r.score > best.score) best = { ...r, turned: { scale, quarters: t.quarters, angle: t.angle, w: straight.w, h: straight.h } };
    } catch (e) {
      failure ??= e as Error;
    }
  }
  if (best && pieces.length > 0 && best.turned.quarters === 0 && Math.abs(best.turned.angle) < 0.0015) {
    const placed = pieces.map((p) => ({ str: p.str, x: p.x * scale, y: p.y * scale, w: p.w * scale, h: p.h * scale }));
    if (best.kind === 'printed') {
      checkNumbers(best.sheet, placed);
      chordsOver(best.sheet, placed);
    }
    headOf(placed, best.top, best.sheet);
  }
  if (best && source.player && !best.sheet.remarks.includes(PLAYER)) best.sheet.remarks.push(PLAYER);
  if (!best) throw failure ?? new SheetError('I can’t find a tab in this picture.');
  return best;
}

type Read = Omit<PictureResult, 'turned'> & { score: number };

function* readUpright(ink: Ink, nets: Nets, page: number): Reading<Read> {
  const found = findStaves(ink).map((s) => dropLedgers(ink, s));
  // Chord diagrams have six lines too, but they are about as wide as they are high.
  const long = found.filter((s) => s.x1 - s.x0 > s.gap[0] * (s.lines - 1) * 2.2);
  // The last line of a sheet can be that short too. It starts where the others start.
  let all = found.filter((s) => long.includes(s) || long.some((o) => Math.abs(o.gap[0] / s.gap[0] - 1) < 0.08 && Math.abs(o.x0 - s.x0) < s.gap[0] * 3));
  if (all.length === 0 && found.filter((s) => s.lines >= 4).length > 1) throw new SheetError('These look like chord diagrams. I read tabs: six long lines with fret numbers on them.');
  // Six lines first. Bass and seven-string tabs only when there is nothing with six.
  let failure: Error | null = null;
  const maybe = all.filter((s) => s.lines === 6).flatMap((s) => withoutRow(ink, s) ?? []);
  if (maybe.length > 0 && (yield* hasClefs(ink, maybe))) all = all.map((s) => maybe.find((m) => s.lines === 6 && m.xs === s.xs) ?? s);
  const five = all.filter((s) => s.lines === 5);
  for (const lines of [6, 4, 7, 8, 5]) {
    const tabs = all.filter((s) => s.lines === lines);
    if (tabs.length === 0) continue;
    // Five lines with a clef are ordinary notes, not the tab of a five-string bass.
    if (lines === 5 && (yield* hasClefs(ink, five))) break;
    try {
      return readTabs(ink, tabs, all, nets, page);
    } catch (e) {
      failure ??= e as Error;
    }
  }
  if (failure && all.some((s) => s.lines === 6)) throw failure;
  if (five.length > 0) return yield* readScorePage(ink, five, nets, page);
  throw failure ?? new SheetError('I can’t find the lines of a tab in this picture. Try a sharper or closer one, taken straight from above.');
}

function* hasClefs(ink: Ink, staves: readonly Staff[]): Reading<boolean> {
  const some = staves.length <= 6 ? staves : staves.filter((_, i) => i % Math.ceil(staves.length / 6) === 0);
  const heads = yield* readStaves(ink, some.map((staff) => ({ staff, above: 6, below: 6, head: true })));
  const clefs = heads.filter((h) => h.clef).length;
  return clefs > 0 && clefs >= some.length * 0.34;
}

function* readScorePage(ink: Ink, found: Staff[], nets: Nets, page: number): Reading<Read> {
  const staves = found.map((s) => straightLines(ink, s, found));
  const notes = yield* readNotes(ink, staves, page, nets.print);
  const parts = partsOf([notes]);
  const best = parts[likely(parts)];
  if (!best || best.notes === 0) throw new SheetError('I see lines for notes, but no notes I can read. A sharper picture may help.');
  const first = [...staves].sort((a, b) => a.top[0] - b.top[0])[0];
  const top = Math.min(...first.top);
  const bpm = findTempo(ink, top, first.gap[0], nets.print);
  notes.bpm = bpm;
  return { sheet: { ...best.sheet, bpm }, kind: 'notes', score: parts.reduce((a, p) => a + p.notes, 0), top, notes };
}

function readTabs(ink: Ink, tabs: Staff[], all: readonly Staff[], nets: Nets, page: number): Read {
  const { lines } = tabs[0];
  const some = typedOnes(ink, tabs);
  const typed = some.length > 0 && some.length >= tabs.length * 0.5 ? readTyped(ink, tabs, nets.mono) : null;
  if (typed) return readTypedPage(typed, tabs, page);

  const read = tabs.map((t) => toTheEdge(ink, t)).map((s): PrintedStaff & { staff: Staff } => ({ ...readPrinted(ink, s, notesAbove(s, all), nets.print, page, nets.notes), staff: s }));
  // Notes on six ledger-heavy lines, tables and forms can look like a tab. Real ones are full of clear numbers.
  const good = read.filter((r) => r.numbers === 0 || r.quality > (lines === 5 ? 0.75 : 0.45));
  const numbers = good.reduce((a, r) => a + r.numbers, 0);
  if (numbers < (lines === 6 ? 1 : 4)) throw new SheetError('I found the lines of a tab, but no fret numbers I can read. A sharper picture may help.');
  const sheet: Sheet = { spacing: 'engraved', bars: good.flatMap((r) => r.bars), remarks: [ONLY_NOTES, ...(good.some((r) => r.player) ? [PLAYER] : [])] };
  if (lines !== 6) sheet.tuning = [...USUAL[lines]];
  carryMeters(sheet);
  const first = good.map((r) => notesAbove(r.staff, all) ?? r.staff).sort((a, b) => a.top[0] - b.top[0])[0];
  const top = Math.min(...first.top);
  sheet.bpm = findTempo(ink, top, first.gap[0], nets.print);
  return { sheet, kind: 'printed', score: good.reduce((a, r) => a + r.numbers * r.quality, 0), top };
}

/** A time signature holds until the next one. The most common becomes the sheet's own, the rest stays with the bars. */
export function carryMeters(sheet: Sheet): void {
  let now: [number, number] | undefined;
  const count = new Map<string, number>();
  for (const bar of sheet.bars) {
    now = bar.meter ?? now;
    // More notes than fit: the time must have changed without my seeing it.
    if (now && !bar.meter && !holds(now, bar.notes)) now = undefined;
    bar.meter = now;
    if (now) count.set(now.join('/'), (count.get(now.join('/')) ?? 0) + 1);
  }
  const usual = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!usual) return;
  sheet.meter = usual.split('/').map(Number) as [number, number];
  for (const bar of sheet.bars) if (!bar.meter || bar.meter.join('/') === usual) delete bar.meter;
}

/** The staff of notes that belongs to a tab: right above it, same width. */
function notesAbove(tab: Staff, all: readonly Staff[]): Staff | null {
  const gap = tab.gap[0];
  const near = all.filter((s) => s !== tab && s.top[0] < tab.top[0] && tab.top[0] - (s.top[0] + (s.lines - 1) * s.gap[0]) < gap * 14 && Math.min(s.x1, tab.x1) - Math.max(s.x0, tab.x0) > (tab.x1 - tab.x0) * 0.6);
  const closest = near.sort((a, b) => b.top[0] - a.top[0])[0];
  return closest && closest.lines !== tab.lines ? closest : closest && closest.gap[0] < gap * 0.85 ? closest : null;
}

function readTypedPage(typed: TypedPage, staves: Staff[], page: number): Read {
  const sheet = readTextTab(typed.rows.join('\n'));
  // A title with letters I had to guess is worse than none.
  const titleRow = sheet.title ? typed.rows.findIndex((r) => r.includes(sheet.title!)) : -1;
  if (titleRow >= 0) {
    const from = typed.rows[titleRow].indexOf(sheet.title!);
    if ([...typed.sure[titleRow].slice(from, from + sheet.title!.length)].filter((v) => v < 0.5).length > 1) delete sheet.title;
  }
  let sum = 0;
  let n = 0;
  for (const bar of sheet.bars) for (const note of bar.notes) {
    if (note.row === undefined) continue;
    const digits = note.dead || note.fret < 10 ? 1 : 2;
    let low = 1;
    for (let c = 0; c < digits; c++) low = Math.min(low, typed.sure[note.row]?.[note.x + c] ?? 1);
    if (low < 0.65 && !note.doubt) note.doubt = 'I’m not sure about this number.';
    const at = typed.at(note.row, note.x);
    note.box = { page, x: at.x - typed.cell.w / 2, y: at.y - typed.cell.h * 0.5, w: typed.cell.w * digits, h: typed.cell.h };
    sum += low;
    n++;
  }
  for (const bar of sheet.bars) {
    const row = bar.notes[0]?.row;
    if (row === undefined) continue;
    const a = typed.at(row, bar.x0);
    const top = typed.at(row - bar.notes[0].line + 1, bar.x0);
    bar.box = { page, x: a.x - typed.cell.w / 2, y: top.y - typed.cell.h * 0.5, w: (bar.x1 - bar.x0) * typed.cell.w, h: typed.cell.h * 6 };
  }
  return { sheet, kind: 'typed', score: sum, top: Math.min(...staves.map((s) => Math.min(...s.top))) };
}
