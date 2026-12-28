/**
 * Fits the strings of whatever a tab was written for onto a six-string guitar: other tunings, capo, bass, seven and
 * eight strings. The frets stay as written wherever they can.
 */
import { HIGHEST_OPEN, LOWEST_OPEN, STANDARD_LINES, nearStandard, openMidi, commonShift, tuningName } from '../../engine/tuning';
import { MAX_FRET } from '../../engine/chart';

/** `easy`: retune as little as possible, the song then sounds higher or lower. `written`: tune like the recording. */
export type TuneAs = 'easy' | 'written';

export interface StringPlan {
  /** For the chart, string 1 to 6. Left out when it is standard. */
  tuning?: number[];
  capo?: number;
  /** Where a note goes: file string (1 = thinnest) and fret in, chart string and fret out. Null: this guitar can't. */
  place: (line: number, fret: number, taken?: readonly number[]) => { string: number; fret: number } | null;
  /** For the player, in full sentences. */
  remarks: string[];
  /** What tuning like the recording would mean, if that differs from the easy way. */
  written?: string;
}

const steps = (n: number): string => `${n} semitone${n === 1 ? '' : 's'}`;

export function planStrings(source: { tuning?: readonly number[]; capo?: number }, used: ReadonlyMap<number, number>, as: TuneAs = 'easy'): StringPlan {
  const from = source.tuning?.length ? source.tuning : STANDARD_LINES;
  const capo = source.capo ?? 0;
  const count = from.length;
  const remarks: string[] = [];
  const notesOn = (line: number): number => used.get(line) ?? 0;

  // Which of the file's strings the six of the guitar stand for.
  let first = 1;
  let up = 0;
  let lines: number[];
  let byPitch = false;
  const bass = count >= 4 && count <= 6 && from[count - 1] < 34 && from[0] < 55;
  if (bass) {
    // A bass sounds an octave below the four thick strings of a guitar, and has the same frets.
    const low = count === 4 || (count === 5 && from[0] <= 45) ? 3 : 4;
    first = low - 4;
    up = 12;
    const own = (i: number): number | undefined => (i + first - 1 <= low ? from[i + first - 1] : undefined);
    // Strings the bass doesn't have keep the usual distance to the others.
    const shift = from[low] + up - STANDARD_LINES[5];
    lines = STANDARD_LINES.map((m, i) => { const o = own(i); return o === undefined ? m + (shift > -3 ? 0 : shift) : o + up; });
    remarks.push('This is a bass part. Play it on the thick strings of your guitar: the frets are the same, it just sounds an octave higher.');
  } else if (count === 6) lines = [...from];
  else if (count > 6) {
    let most = -1;
    for (let a = 1; a + 5 <= count; a++) {
      let n = 0;
      for (let k = 0; k < 6; k++) n += notesOn(a + k);
      if (n > most) [most, first] = [n, a];
    }
    lines = from.slice(first - 1, first + 5);
  } else {
    // Ukulele, banjo and the like: each string takes the guitar string that is closest, whatever the octave.
    const shift = from[0] - STANDARD_LINES[0];
    lines = STANDARD_LINES.map((m, i) => (from[i] === undefined ? m + shift : from[i] - 12 * Math.round((from[i] - m - shift) / 12)));
    byPitch = lines.some((m, i) => Math.abs(m - STANDARD_LINES[i] - shift) > 2);
    if (byPitch) lines = [...STANDARD_LINES];
    remarks.push(byPitch ? `Written for an instrument with ${count} strings. I looked for the same notes on your guitar, so the frets are different.` : `Written for an instrument with ${count} strings. Play it on the ${count} thin strings of your guitar: the frets are the same.`);
  }
  if (lines.every((m) => m < LOWEST_OPEN)) {
    lines = lines.map((m) => m + 12);
    up += 12;
  }

  const real = { tuning: lines, capo: capo || undefined };
  const near = nearStandard(real);
  const shift = commonShift(real);
  const open = openMidi(real);
  const fits = Math.min(...lines) >= LOWEST_OPEN && Math.max(...lines) <= HIGHEST_OPEN;
  const plan = as === 'written' && fits ? { tuning: lines.every((m, i) => m === STANDARD_LINES[i]) ? undefined : lines, capo: capo || undefined } : { tuning: near.tuning, capo: undefined };
  const differs = shift !== 0;
  if (as === 'easy' && differs && count >= 6 && !bass) {
    const what = [lines.every((m, i) => m === STANDARD_LINES[i]) ? '' : `for a guitar tuned ${name(tuningName([...lines].reverse()))}`, capo ? `with a capo on fret ${capo}` : ''].filter(Boolean).join(' and ');
    const stay = near.tuning ? `Tune to ${name(tuningName([...near.tuning].reverse()))} here` : `Stay in standard tuning${capo ? ' without a capo' : ''} here`;
    remarks.push(`Written ${what}. ${stay}: the frets are the same, it just sounds ${steps(Math.abs(shift))} ${shift < 0 ? 'higher' : 'lower'} than the recording.`);
  }
  if (count > 6) remarks.push(first === 1 ? `Written for ${count} strings. What is on the lowest ${count === 7 ? 'one' : `${count - 6}`} goes on the others, an octave higher where needed.` : `Written for ${count} strings. Your six strings take the place of strings ${first} to ${first + 5}, because most notes are there.`);

  const place: StringPlan['place'] = (line, fret, taken = []) => {
    const string = line - first + 1;
    if (!byPitch && string >= 1 && string <= 6 && !(bass && line > from.length - (count === 5 && first < 0 || count === 6 ? 1 : 0))) return fret > MAX_FRET ? null : { string, fret };
    if (!from[line - 1]) return null;
    // A string this guitar doesn't have: the same note somewhere else, an octave away if it must be.
    const pitch = from[line - 1] + capo + up + fret;
    const best = [0, 12, -12, 24, -24].flatMap((octave) => open.map((m, i) => ({ string: 6 - i, fret: pitch + octave - m, cost: Math.abs(octave) + Math.abs(pitch + octave - m - fret) })))
      .filter((s) => s.fret >= 0 && s.fret <= 15 && !taken.includes(s.string)).sort((a, b) => a.cost - b.cost)[0];
    return best ? { string: best.string, fret: best.fret } : null;
  };
  return { tuning: plan.tuning, capo: plan.capo, place, remarks, written: differs && fits && !bass && count >= 6 ? [tuningName([...lines].reverse()), capo ? `Capo ${capo}` : ''].filter(Boolean).join(', ') : undefined };
}

/** Inside a sentence. */
const name = (tuning: string): string => (/Step/.test(tuning) ? tuning.toLowerCase().replace(/^(half|whole)/, 'a $1') : tuning === 'Standard' ? 'standard tuning' : tuning);

/** Notes that start together: the ones that keep their string go first, the others take what is left. */
export function placeAll<T extends { line: number; fret: number }>(notes: readonly T[], plan: StringPlan): { note: T; spot: { string: number; fret: number } | null }[] {
  const taken: number[] = [];
  const direct = (n: T): boolean => { const s = plan.place(n.line, n.fret); return s !== null && s.fret === n.fret; };
  return [...notes].sort((a, b) => Number(direct(b)) - Number(direct(a))).map((note) => {
    const spot = plan.place(note.line, note.fret, taken);
    if (spot) taken.push(spot.string);
    return { note, spot };
  });
}
