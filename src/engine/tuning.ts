/**
 * Guitars tuned differently from E A D G B E.
 *
 * A chart lists its open strings the way tablature does: from string 1 (thinnest) to string 6 (thickest), as MIDI
 * notes. A capo is kept apart, because the frets of a tab are counted from it.
 */
import { STRINGS, midiToHz, noteName, pitchClassName } from './music';

/** Standard tuning, string 1 to string 6. */
export const STANDARD_LINES: readonly number[] = [64, 59, 55, 50, 45, 40];
/** Lower than this the strings of a guitar hang loose, and detection has not been tried. */
export const LOWEST_OPEN = 33;
export const HIGHEST_OPEN = 71;

export interface Tuned {
  tuning?: readonly number[];
  capo?: number;
}

/** What each open string sounds like, capo included. In engine order: 0 = thickest string. */
export function openMidi(t: Tuned): number[] {
  const lines = t.tuning ?? STANDARD_LINES;
  return STRINGS.map((s) => lines[5 - s.index] + (t.capo ?? 0));
}

/** The distance from standard tuning most strings share: -1 for everything a half step down, 0 for drop D. */
export function commonShift(t: Tuned): number {
  const count = new Map<number, number>();
  openMidi(t).forEach((m, i) => count.set(m - STRINGS[i].midi, (count.get(m - STRINGS[i].midi) ?? 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1] || Math.abs(a[0]) - Math.abs(b[0]))[0][0];
}

/**
 * The same frets with as little retuning as possible: what is only shifted as a whole stays in standard tuning and
 * sounds higher or lower than written. Drop C becomes drop D, a half step down or a capo becomes standard.
 */
export function nearStandard<T extends Tuned>(t: T): T {
  const shift = commonShift(t);
  const { tuning: _, capo: __, ...rest } = t;
  const lines = openMidi(t).map((m) => m - shift).reverse();
  return (lines.every((m, i) => m === STANDARD_LINES[i]) ? rest : { ...rest, tuning: lines }) as T;
}

export const isStandard = (open: readonly number[]): boolean => open.every((m, i) => m === STRINGS[i].midi);

const NAMED: [string, number[]][] = [
  ['Drop D', [38, 45, 50, 55, 59, 64]], ['Double Drop D', [38, 45, 50, 55, 59, 62]], ['DADGAD', [38, 45, 50, 55, 57, 62]], ['Open D', [38, 45, 50, 54, 57, 62]], ['Open G', [38, 43, 50, 55, 59, 62]],
  ['Open E', [40, 47, 52, 56, 59, 64]], ['Open A', [40, 45, 52, 57, 61, 64]], ['Open C', [36, 43, 48, 55, 60, 64]], ['Open D Minor', [38, 45, 50, 53, 57, 62]], ['Drop C', [36, 43, 48, 53, 57, 62]],
  ['Drop C♯', [37, 44, 49, 54, 58, 63]], ['Drop B', [35, 42, 47, 52, 56, 61]], ['Nashville', [52, 57, 62, 67, 59, 64]],
];
const STEPS: Record<number, string> = { '-1': 'Half Step Down', '-2': 'Whole Step Down', '-3': 'One and a Half Steps Down', '-4': 'Two Steps Down', '-5': 'B to B', 1: 'Half Step Up', 2: 'Whole Step Up' };

/** What players call it, or the letters from low to high. */
export function tuningName(open: readonly number[]): string {
  if (isStandard(open)) return 'Standard';
  const named = NAMED.find(([, m]) => m.every((v, i) => v === open[i]));
  if (named) return named[0];
  const shift = open[0] - STRINGS[0].midi;
  if (open.every((m, i) => m - STRINGS[i].midi === shift) && STEPS[shift]) return STEPS[shift];
  return open.map((m) => pitchClassName(m).replace('#', '♯')).join(' ');
}

/** Strings to turn, thickest first, with where they go. */
export function retuned(open: readonly number[]): { string: number; from: number; to: number }[] {
  return open.flatMap((to, i) => (to === STRINGS[i].midi ? [] : [{ string: i, from: STRINGS[i].midi, to }]));
}

/** "the low E string down to D2" */
export const retuneText = (r: { string: number; from: number; to: number }): string =>
  `the ${STRINGS[r.string].name} string ${r.to < r.from ? 'down' : 'up'} to ${noteName(r.to).replace('#', '♯')}`;

/** How low the pitch detector has to look for this tuning. */
export const lowestHz = (open: readonly number[]): number => midiToHz(Math.min(...open)) * 0.9;

/** What is wrong with a tuning someone wrote into a chart, or null. */
export function tuningProblem(t: { tuning?: unknown; capo?: unknown }): string | null {
  if (t.capo !== undefined && !(Number.isInteger(t.capo) && (t.capo as number) >= 0 && (t.capo as number) <= 12)) return 'capo must be a fret from 0 to 12';
  if (t.tuning === undefined) return null;
  if (!Array.isArray(t.tuning) || t.tuning.length !== 6 || !t.tuning.every((m) => Number.isInteger(m))) return 'tuning must list six MIDI notes, from string 1 to string 6';
  const m = t.tuning as number[];
  if (m.some((v) => v < LOWEST_OPEN - 5 || v > HIGHEST_OPEN + 5)) return 'tuning has a string no guitar can be tuned to';
  return null;
}
