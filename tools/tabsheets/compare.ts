/** What was read from a sheet of ordinary notes, next to what is on it. */
import type { Sound } from './band';

export interface NoteSheet { file: string; piece: string; kind: string; parts: { name: string; clef: string; truth: Sound[][] }[] }
export interface NoteTally { sheets: number; failed: number; parts: number; partsFound: number; truth: number; right: number; extra: number; bars: number; barsRight: number; inTime: number }

/** Notes count as right when their pitch is in the right bar. Bars are in time when all notes start where they should. */
export function compareParts(sheet: NoteSheet, heard: { bar: number; at: number; midi: number }[][], bars: number[], t: NoteTally): string[] {
  const say: string[] = [];
  t.parts += sheet.parts.length;
  t.partsFound += Math.min(heard.length, sheet.parts.length);
  if (heard.length !== sheet.parts.length) say.push(`${heard.length} parts instead of ${sheet.parts.length}`);
  sheet.parts.forEach((p, i) => {
    const own = heard[i] ?? [];
    if (heard[i] && bars[i] !== p.truth.length) say.push(`${p.name}: ${bars[i]} bars instead of ${p.truth.length}`);
    p.truth.forEach((want, b) => {
      const got = own.filter((n) => n.bar === b);
      const left = got.map((n) => n.midi);
      let right = 0;
      const missing: number[] = [];
      for (const n of want) {
        const k = left.indexOf(n.midi);
        if (k >= 0) {
          left.splice(k, 1);
          right++;
        } else missing.push(n.midi);
      }
      t.truth += want.length;
      t.right += right;
      t.extra += left.length;
      t.bars++;
      const good = right === want.length && left.length === 0;
      const times = (l: readonly { at: number; midi: number }[]): string => l.map((n) => `${n.at.toFixed(2)}:${n.midi}`).sort().join(' ');
      if (good) t.barsRight++;
      if (good && times(got) === times(want)) t.inTime++;
      else say.push(`${p.name} bar ${b + 1}: ${good ? `${times(got)} instead of ${times(want)}` : `missing ${missing.join()} extra ${left.join()}`}`);
    });
  });
  return say;
}
