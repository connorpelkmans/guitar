/** The player's corrections to a sheet. Every function returns a new sheet; nothing is changed in place. */
import type { TimedBar } from './rhythm';
import type { NoteMarks, Sheet, SheetNote } from './sheet';

/** A note in a sheet: which bar, which moment in it, which line. */
export interface Spot {
  bar: number;
  moment: number;
  line: number;
}

/** Finest step for moving and adding notes, in beats. */
export const STEP = 0.25;

type Fixed = { at: number; notes: SheetNote[] }[];

function change(sheet: Sheet, bar: number, timed: TimedBar, edit: (fixed: Fixed) => Fixed): Sheet {
  const fixed = edit(timed.moments.map((m) => ({ at: m.at, notes: [...m.notes] }))).filter((m) => m.notes.length > 0);
  const bars = sheet.bars.map((b, i) => (i === bar ? { ...b, fixed, notes: fixed.flatMap((m) => m.notes) } : b));
  return { ...sheet, bars };
}

const onLine = (line: number) => (n: SheetNote): boolean => n.line === line;

/** Change the note itself. Whatever the player touches is no longer in doubt. */
export function setNote(sheet: Sheet, timed: TimedBar, spot: Spot, to: Partial<Pick<SheetNote, 'fret' | 'dead'>> & { marks?: NoteMarks }): Sheet {
  return change(sheet, spot.bar, timed, (all) => all.map((m, i) => (i !== spot.moment ? m : {
    ...m,
    notes: m.notes.map((n) => {
      if (n.line !== spot.line) return n;
      const { marks, ...rest } = to;
      const next: SheetNote = { ...n, ...rest, doubt: undefined };
      if (marks) for (const k of ['hammer', 'pull', 'slide', 'bend', 'vibrato', 'palmMute', 'letRing'] as const) {
        delete next[k];
        if (marks[k] !== undefined) Object.assign(next, { [k]: marks[k] });
      }
      if (next.dead) next.fret = 0;
      return next;
    }),
  })));
}

/** "Yes, that's right." Keeps the timing as it was worked out. */
export function confirmNote(sheet: Sheet, timed: TimedBar, spot: Spot): Sheet {
  const note = timed.moments[spot.moment]?.notes.find(onLine(spot.line));
  if (!note?.doubt) return sheet;
  const clear = (n: SheetNote): SheetNote => (n === note ? { ...n, doubt: undefined } : n);
  return { ...sheet, bars: sheet.bars.map((b, i) => (i === spot.bar ? { ...b, notes: b.notes.map(clear), fixed: b.fixed?.map((m) => ({ ...m, notes: m.notes.map(clear) })) } : b)) };
}

export function removeNote(sheet: Sheet, timed: TimedBar, spot: Spot): Sheet {
  return change(sheet, spot.bar, timed, (all) => all.map((m, i) => (i === spot.moment ? { ...m, notes: m.notes.filter((n) => n.line !== spot.line) } : m)));
}

/** To the next string, if that is free. */
export function moveNote(sheet: Sheet, timed: TimedBar, spot: Spot, by: 1 | -1): { sheet: Sheet; spot: Spot } {
  const moment = timed.moments[spot.moment];
  let line = spot.line + by;
  while (moment?.notes.some(onLine(line))) line += by;
  if (!moment || line < 1 || line > linesOf(sheet)) return { sheet, spot };
  const next = change(sheet, spot.bar, timed, (all) => all.map((m, i) => (i === spot.moment ? { ...m, notes: m.notes.map((n) => (n.line === spot.line ? { ...n, line, doubt: undefined } : n)) } : m)));
  return { sheet: next, spot: { ...spot, line } };
}

/** Everything played at that moment comes a step earlier or later, but never past its neighbours. */
export function shiftMoment(sheet: Sheet, timed: TimedBar, spot: Spot, by: number, beats: number): Sheet {
  const all = timed.moments;
  const m = all[spot.moment];
  if (!m) return sheet;
  const at = Math.round((m.at + by) * 1e4) / 1e4;
  const before = all[spot.moment - 1]?.at ?? -Infinity;
  const after = all[spot.moment + 1]?.at ?? beats;
  if (at < 0 || at <= before || at >= after) return sheet;
  return change(sheet, spot.bar, timed, (list) => list.map((x, i) => (i === spot.moment ? { ...x, at } : x)));
}

/** A note the reader missed. */
export function addNote(sheet: Sheet, timed: TimedBar, bar: number, line: number, at: number, fret = 0): { sheet: Sheet; spot: Spot } {
  const near = timed.moments.findIndex((m) => Math.abs(m.at - at) < STEP * 0.6);
  if (near >= 0) {
    const m = timed.moments[near];
    const spot = { bar, moment: near, line };
    if (m.notes.some(onLine(line))) return { sheet, spot };
    const note: SheetNote = { line, fret, x: m.notes[0].x, w: m.notes[0].w };
    return { sheet: change(sheet, bar, timed, (all) => all.map((x, i) => (i === near ? { ...x, notes: [...x.notes, note].sort((a, b) => a.line - b.line) } : x))), spot };
  }
  const place = Math.round(at / STEP) * STEP;
  const moment = timed.moments.filter((m) => m.at < place).length;
  const b = sheet.bars[bar];
  const note: SheetNote = { line, fret, x: timed.moments[moment]?.x ?? b.x1, w: timed.moments[0]?.notes[0].w ?? 1 };
  return { sheet: change(sheet, bar, timed, (all) => [...all.slice(0, moment), { at: place, notes: [note] }, ...all.slice(moment)]), spot: { bar, moment, line } };
}

/** How many strings this sheet is written for. */
export const linesOf = (sheet: Sheet): number => sheet.tuning?.length ?? 6;

export interface Doubt {
  spot: Spot;
  why: string;
}

/** Everything that deserves a second look, in the order it's played. */
export function doubts(timed: readonly TimedBar[]): Doubt[] {
  return timed.flatMap((t, bar) => t.moments.flatMap((m, moment) => m.notes.filter((n) => n.doubt).map((n): Doubt => ({ spot: { bar, moment, line: n.line }, why: n.doubt! }))));
}
