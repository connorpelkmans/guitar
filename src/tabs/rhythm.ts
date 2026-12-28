/**
 * Works out when notes are played from where they stand on the sheet.
 *
 * Every bar has to add up, so this looks for the row of note lengths that fills the bar exactly and fits the
 * spacing (and any stems, letters or counting the sheet has) best. Shortest path over positions in the bar.
 */
import type { RhythmHint, SheetBar, SheetNote } from './sheet';
import { fitBar } from './voices';

/** Steps per quarter note: fits 32nds and triplets of 16ths. */
const PER_BEAT = 24;
/** Lengths in steps, with how unusual each one is. */
const LENGTHS: [steps: number, odd: number][] = [
  [96, 0.1], [72, 0.15], [48, 0], [36, 0.1], [24, 0], [18, 0.25], [12, 0], [9, 0.9], [6, 0.1], [3, 0.9], [8, 0.5], [16, 0.6], [4, 1],
];
// Everything else a note can last until the next one, with a tie or a rest in it.
for (let steps = 30; steps <= 192; steps += 6) if (!LENGTHS.some(([l]) => l === steps)) LENGTHS.push([steps, steps % 12 === 0 ? 0.3 : 0.5]);

export interface Moment {
  notes: SheetNote[];
  /** Left edge, and how far past a one-character number it reaches. */
  x: number;
  extra: number;
  at: number;
  len: number;
}

export interface TimedBar {
  moments: Moment[];
  /** 0 = the spacing fits perfectly. Above 1 = I would not bet on it. */
  misfit: number;
}

/** Notes that start together: their numbers overlap from left to right. */
export function momentsOf(bar: SheetBar): Moment[] {
  const out: Moment[] = [];
  // Bends and vibrato make a note wide; only the number itself counts here.
  const middle = (n: SheetNote): number => n.x + Math.min(n.w, digitsOf(n) * unitWidth(n)) / 2;
  for (const n of [...bar.notes].sort((a, b) => middle(a) - middle(b))) {
    const last = out[out.length - 1];
    const digits = digitsOf(n);
    const centre = middle(n);
    if (last && Math.abs(centre - (last.x + unitWidth(last.notes[0]) * (1 + last.extra) / 2)) < unitWidth(n) * 0.75 && !last.notes.some((m) => m.line === n.line)) {
      last.notes.push(n);
      last.x = Math.min(last.x, n.x);
      last.extra = Math.max(last.extra, digits - 1);
    } else out.push({ notes: [n], x: n.x, extra: digits - 1, at: 0, len: 0 });
  }
  return out;
}

const digitsOf = (n: SheetNote): number => (n.dead || n.fret < 10 ? 1 : 2);
/** Width of one digit. Printed sheets say so with `box`; typed ones have 1. */
const unitWidth = (n: SheetNote): number => (n.box ? n.w / digitsOf(n) : 1);

export interface RhythmOptions {
  beats: number;
  spacing: 'even' | 'engraved';
  /** Where a bar's first beat usually stands, measured from its bar line. */
  lead: number;
  /** Take the second digit of "10" out of the count. */
  narrow: boolean;
}

/** Is `steps` allowed to start here? Triplets come in groups, plain notes don't start in the middle of one. */
function fits(at: number, steps: number): boolean {
  const inBeat = at % PER_BEAT;
  if (steps === 8) return inBeat % 8 === 0;
  if (steps === 16) return inBeat === 0 || inBeat === 8;
  if (steps === 4) return inBeat % 4 === 0;
  if (inBeat % 3 !== 0) return false;
  if (steps === 3 || steps === 9) return true;
  if (steps % 6 === 0 && steps % 12 !== 0) return inBeat % 6 === 0;
  return inBeat % 6 === 0;
}

/** Holding across a strong beat is less common than starting on it. */
function offBeat(at: number, steps: number, total: number): number {
  const inBeat = at % PER_BEAT;
  if (at + steps === total && inBeat === 0) return 0;
  if (inBeat !== 0 && inBeat + steps > PER_BEAT) return inBeat === 12 ? 0.12 : 0.3;
  return 0;
}

function hintFor(bar: SheetBar, m: Moment, spacing: 'even' | 'engraved'): RhythmHint | undefined {
  const own = bar.rhythm?.filter((h) => Math.abs(h.x - m.x) <= (spacing === 'even' ? 1.01 : unitWidth(m.notes[0])));
  return own?.sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
}

/** Time by the staff of notes above the tab. Null when that doesn't say it clearly. */
function byNotesAbove(bar: SheetBar, moments: readonly Moment[], beats: number): TimedBar | null {
  if (!bar.above) return null;
  const { events, apart } = bar.above;
  const fit = fitBar(events, beats, apart);
  if (fit.cost > 1.4) return null;
  const at: number[] = [];
  for (const m of moments) {
    const x = m.x + (unitWidth(m.notes[0]) * (1 + m.extra)) / 2;
    let best = -1;
    let off = apart * 0.8;
    events.forEach((e, i) => {
      if (e.rest) return;
      const d = Math.abs(e.head - x) + (e.held ? apart * 0.3 : 0);
      if (d < off) {
        best = i;
        off = d;
      }
    });
    if (best < 0 || (at.length > 0 && fit.at[best] <= at[at.length - 1])) return null;
    at.push(fit.at[best]);
  }
  return { moments: moments.map((m, i) => ({ ...m, at: round(at[i]), len: round((at[i + 1] ?? beats) - at[i]) })), misfit: fit.cost * 0.5 };
}

/** What the note lengths of a bar add up to, when the sheet shows one for every note. In quarter notes. */
export function writtenLength(bar: SheetBar): number | null {
  const moments = momentsOf(bar);
  if (moments.length === 0) return null;
  if (bar.above && !bar.above.events.some((e) => e.whole)) {
    const fit = fitBar(bar.above.events, null, bar.above.apart);
    if (fit.cost < 0.3) return round(fit.end);
  }
  let sum = hintFor(bar, moments[0], 'engraved')?.at ?? 0;
  for (const m of moments) {
    const options = hintFor(bar, m, 'engraved')?.options;
    if (!options) return null;
    const [first, second] = [...options].sort((a, b) => a[1] - b[1]);
    // Under a tab, half notes often look just like quarters.
    if (second && second[1] - first[1] < 0.3) return null;
    sum += first[0];
  }
  return round(sum);
}

export function timeBar(bar: SheetBar, o: RhythmOptions): TimedBar {
  if (bar.fixed) {
    const kept = bar.fixed.filter((m) => m.at < o.beats && m.notes.length > 0);
    return { moments: kept.map((m, i) => ({ notes: m.notes, x: m.notes[0].x, extra: 0, at: m.at, len: round((kept[i + 1]?.at ?? o.beats) - m.at) })), misfit: 0 };
  }
  const moments = momentsOf(bar);
  const total = Math.round(o.beats * PER_BEAT);
  const n = moments.length;
  if (n === 0) return { moments, misfit: 0 };
  const read = byNotesAbove(bar, moments, o.beats);
  if (read) return read;

  // Distances with two-digit numbers squeezed, if that is how this sheet was typed.
  let squeezed = 0;
  const xs = moments.map((m) => {
    const x = m.x - bar.x0 - squeezed;
    if (o.narrow) squeezed += m.extra;
    return x;
  });
  const width = bar.x1 - bar.x0 - squeezed;
  const gaps = xs.map((x, i) => Math.max(1e-6, (i + 1 < n ? xs[i + 1] : width) - x));
  const hints = moments.map((m) => hintFor(bar, m, o.spacing));

  const solve = (scale: number, lead: number): { at: number[]; cost: number } => {
    // best[i][p]: cheapest way to have note i start at p.
    const best: Float64Array[] = Array.from({ length: n + 1 }, () => new Float64Array(total + 1).fill(Infinity));
    const from: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(total + 1).fill(-1));
    const place = (i: number, p: number): number => {
      const hint = hints[i];
      let c = 0;
      if (hint?.at !== undefined) c += Math.abs(p / PER_BEAT - hint.at) * 6;
      if (o.spacing === 'even') {
        const want = (xs[i] - lead) * scale;
        c += Math.min(9, ((p / PER_BEAT - want) / 0.22) ** 2) * 0.5;
      }
      return c;
    };
    const maxStart = xs[0] - lead > 1e-6 || hints[0]?.at ? total - 1 : 0;
    for (let p = 0; p <= maxStart; p++) {
      if (p % 6 !== 0 && p % 8 !== 0) continue;
      let early = p === 0 ? 0 : 0.15;
      if (o.spacing === 'engraved') {
        // Music that starts well behind where other bars start: there is a rest before it.
        const room = Math.max(0, xs[0] - lead);
        // A note alone in its bar often stands in the middle, so its place says little.
        const written = hints[0]?.options?.[0][0];
        const alone = n === 1 && hints[0]?.at === undefined && (written === undefined || written * PER_BEAT >= total);
        early = alone ? (p === 0 ? 0 : 2 + p / PER_BEAT) : p === 0 ? Math.min(3, (room / (scale * 0.35)) ** 2 * 0.5) : 0.7 + Math.min(4, (Math.log(Math.max(1e-3, room) / (scale * Math.pow(p / PER_BEAT, 0.6))) / 0.35) ** 2 * 0.5);
      }
      best[0][p] = place(0, p) + early;
    }
    for (let i = 0; i < n; i++) for (let p = 0; p < total; p++) {
      const c = best[i][p];
      if (c === Infinity) continue;
      const lastOne = i === n - 1;
      const options: [number, number][] = lastOne ? [[total - p, 0]] : LENGTHS;
      for (const [steps, odd] of options) {
        const q = p + steps;
        if (q > total || (!lastOne && (q === total || !fits(p, steps)))) continue;
        let cost = c + odd * 0.35 + (lastOne ? 0 : offBeat(p, steps, total));
        const hint = hints[i];
        if (hint?.len) cost += lastOne ? Math.max(0, Math.log2(hint.len / (steps / PER_BEAT))) * 3 : Math.abs(Math.log2(steps / PER_BEAT / hint.len)) * 5;
        if (hint?.options) {
          // The next note can come later than the stem says (a rest in between), hardly ever sooner.
          let least = Infinity;
          for (const [len, extra] of hint.options) {
            const off = Math.log2(steps / PER_BEAT / len);
            least = Math.min(least, extra + (off > 0.01 ? (lastOne ? 0.45 : 0.9 + off * 0.8) : -off * 6));
          }
          cost += least * 1.6;
        }
        if (o.spacing === 'engraved' && !(lastOne && gaps[i] <= 0)) {
          const want = Math.log(scale * Math.pow(steps / PER_BEAT, 0.6));
          cost += ((Math.log(gaps[i]) - want) / 0.28) ** 2 * (lastOne ? 0.25 : 0.5);
        }
        if (!lastOne) cost += place(i + 1, q);
        if (cost < best[i + 1][q]) {
          best[i + 1][q] = cost;
          from[i + 1][q] = p;
        }
      }
    }
    const cost = best[n][total];
    const at: number[] = [];
    let p = total;
    for (let i = n; i > 0 && p >= 0; i--) {
      p = from[i][p];
      at.unshift(p);
    }
    return { at, cost };
  };

  let win = { at: [] as number[], cost: Infinity };
  if (o.spacing === 'even') {
    // Columns per beat as typed. The bar line often comes a dash early or late, so round numbers close by count too.
    for (const lead of xs[0] > o.lead ? [o.lead, xs[0]] : [xs[0]]) {
      const span = Math.max(1e-6, width - lead);
      const own = span / o.beats;
      for (const columns of [own, ...[1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16].filter((c) => c !== own && Math.abs(c * o.beats - span) <= Math.max(1, span * 0.15))]) {
        const r = solve(1 / columns, lead);
        // Starting later than other bars is a rest, unless it's just a dash or two: too little for any rest.
        const late = (lead - o.lead) / columns;
        const cost = r.cost + (Math.abs(columns - own) / own) * 1.5 + (late <= 0 ? 0 : late < 0.2 ? late * 0.5 : 0.15 + late);
        if (cost < win.cost) win = { at: r.at, cost };
      }
    }
  }
  else {
    // How wide a quarter note is isn't known: try a few, let each settle.
    const sorted = [...gaps].sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)];
    for (const beat of [2, 1, 0.5, 0.25]) {
      let scale = typical / Math.pow(beat, 0.6);
      for (let k = 0; k < 3; k++) {
        const r = solve(scale, Math.min(o.lead, xs[0]));
        if (r.cost < win.cost) win = r;
        if (r.cost === Infinity) break;
        const ratio = r.at.map((p, i) => Math.log(gaps[i]) - 0.6 * Math.log(((r.at[i + 1] ?? total) - p) / PER_BEAT));
        scale = Math.exp(ratio.reduce((a, b) => a + b, 0) / ratio.length);
      }
    }
  }
  if (win.cost === Infinity || win.at.length !== n) {
    // More notes than the bar can hold: spread them evenly and say so.
    win = { at: moments.map((_, i) => Math.floor((i * total) / n)), cost: 9 * n };
  }
  moments.forEach((m, i) => {
    m.at = round(win.at[i] / PER_BEAT);
    m.len = round(((win.at[i + 1] ?? total) - win.at[i]) / PER_BEAT);
  });
  return { moments, misfit: win.cost / n };
}

const round = (x: number): number => Math.round(x * 1e4) / 1e4;
