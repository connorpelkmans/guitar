/** Lines a tab up with a recording: which beat of the recording is the tab's first, and how its beats count. Pure. */
import { barBeats, placeNotes, type Chart } from '../chart';
import { rootOf, tonesOf } from '../shapes';
import { openMidi } from '../tuning';
import { tempos, trackBeats } from './beats';
import { onsetAt, type Features } from './features';

/** How a chart runs along a recording. Everything a player needs, and what can be put right by hand. */
export interface TrackMap {
  /** Seconds of every beat found in the recording. */
  beats: number[];
  /** The beat the tab starts on. Halves are fine. */
  first: number;
  /** Quarter notes of the tab per beat found. */
  per: number;
  /** Seconds everything is moved by hand. */
  nudge: number;
  /** Semitones to move the recording by so that it sounds in the tab's key. */
  shift: number;
}

export interface Fit extends TrackMap {
  /** How well chords and notes agree, about 0 to 1. */
  score: number;
  /** The same for every bar. Null where the tab is silent or the recording is over. */
  bars: (number | null)[];
  sure: boolean;
}

/** Seconds in the recording at a quarter note of the tab. Carries on at the last speed past both ends. */
export function secondsAt(map: TrackMap, quarter: number): number {
  const { beats } = map;
  const p = map.first + quarter / map.per;
  const last = beats.length - 1;
  if (last < 1) return map.nudge + p * 0.5;
  const step = (a: number, b: number): number => (beats[b] - beats[a]) / (b - a);
  if (p <= 0) return map.nudge + beats[0] + p * step(0, Math.min(8, last));
  if (p >= last) return map.nudge + beats[last] + (p - last) * step(Math.max(0, last - 8), last);
  const i = Math.floor(p);
  return map.nudge + beats[i] + (beats[i + 1] - beats[i]) * (p - i);
}

/** Tempo of the recording around the tab, in quarter notes per minute. */
export function trackBpm(map: TrackMap, quarters: number): number {
  return (60 * quarters) / (secondsAt(map, quarters) - secondsAt(map, 0));
}

type Vector = Float64Array;
const flat = (v: ArrayLike<number>): Vector | null => {
  const out = Float64Array.from(v);
  const mean = out.reduce((a, b) => a + b, 0) / 12;
  let e = 0;
  for (let i = 0; i < 12; i++) e += (out[i] -= mean) ** 2;
  if (e < 1e-9) return null;
  const k = 1 / Math.sqrt(e);
  for (let i = 0; i < 12; i++) out[i] *= k;
  return out;
};

/** What sounds in a stretch, and what is new in it. Ringing strings blur the first; the second is sharp in time. */
interface Sound { all: Vector | null; fresh: Vector | null }

/** Which notes the tab has in every stretch of `per` quarters. */
function chartChroma(chart: Chart, per: number): Sound[] {
  const { notes, barStarts, total } = placeNotes(chart);
  const open = openMidi(chart);
  const n = Math.max(1, Math.round(total / per));
  const sums = Array.from({ length: n }, () => new Float64Array(12));
  const starts = Array.from({ length: n }, () => new Float64Array(12));
  const add = (start: number, end: number, pitch: number, weight: number): void => {
    const first = Math.floor(start / per + 1e-6);
    if (first < n) starts[first][((pitch % 12) + 12) % 12] += weight;
    for (let k = Math.max(0, Math.floor(start / per)); k < Math.min(n, Math.ceil(end / per)); k++) {
      const share = (Math.min(end, (k + 1) * per) - Math.max(start, k * per)) / per;
      if (share <= 0) continue;
      // A string also sounds its fifth and its third, more softly.
      for (const [step, w] of [[0, 1], [7, 0.25], [4, 0.1]]) sums[k][(((pitch + step) % 12) + 12) % 12] += weight * w * share;
    }
  };
  for (const x of notes) if (!x.dead) add(x.start, x.end, open[6 - x.string] + x.fret + Math.round(x.bend ?? 0), 1);
  let chord: string | undefined;
  let before: string | undefined;
  chart.bars.forEach((bar, b) => {
    chord = bar.chord ?? chord;
    const root = chord ? rootOf(chord) : null;
    if (root === null) {
      // Without chord names, the notes of a bar say what the band holds under it.
      const own = new Map<number, number>();
      for (const x of bar.notes) if (!x.dead) own.set((open[6 - x.string] + x.fret) % 12, (own.get((open[6 - x.string] + x.fret) % 12) ?? 0) + x.len);
      const most = [...own].sort((p, q) => q[1] - p[1]).slice(0, 4);
      for (const [pitch] of most) add(barStarts[b], barStarts[b] + barBeats(chart, bar), pitch, 0.4);
      return;
    }
    // Chord names are written as they are fingered, so a capo raises them.
    for (const t of tonesOf(chord!)) add(barStarts[b], barStarts[b] + barBeats(chart, bar), root + t + (chart.capo ?? 0), chord === before ? 0.2 : 0.7);
    before = chord;
  });
  return sums.map((x, i) => ({ all: flat(x), fresh: flat(starts[i]) }));
}

function recordingChroma(f: Features, edges: readonly number[]): Sound[] {
  const sums = edges.slice(0, -1).map((a, i) => {
    const sum = new Float64Array(12);
    // The analysis window is a third of a second long, so frames near the edges hear the neighbours too.
    const margin = Math.min(0.15, 0.3 * (edges[i + 1] - a));
    const from = Math.max(0, Math.round((a + margin) * f.chromaRate));
    const to = Math.min(f.chroma.length - 1, Math.max(from, Math.round((edges[i + 1] - margin) * f.chromaRate)));
    for (let k = from; k <= to; k++) for (let c = 0; c < 12; c++) sum[c] += f.chroma[k][c] / (to - from + 1);
    return sum;
  });
  return sums.map((x, i) => ({ all: flat(x), fresh: flat(x.map((v, c) => Math.max(0, v - (sums[i - 1]?.[c] ?? 0)))) }));
}

const FRESH = 0.45;
const dot = (a: Vector, b: Vector, shift: number): number => {
  let s = 0;
  for (let i = 0; i < 12; i++) s += a[i] * b[(i + shift) % 12];
  return s;
};

const agree = (a: Sound, b: Sound, shift: number): number =>
  (a.all && b.all ? (1 - FRESH) * dot(a.all, b.all, shift) : 0) + (a.fresh && b.fresh ? FRESH * dot(a.fresh, b.fresh, shift) : 0);

/** Moving a recording to another key costs a little, so it has to be clearly better. */
const KEY_COST = 0.05;

/** How strongly the recording is struck where the tab has notes. */
function struck(attacks: readonly number[], f: Features, map: TrackMap): number {
  let sum = 0;
  for (const a of attacks) sum += Math.min(2, Math.max(-0.5, onsetAt(f, secondsAt(map, a))));
  return attacks.length ? sum / attacks.length : 0;
}

/** In syncopated music the tracked beats may lie a sixteenth beside the real ones, so the places in between get a try. */
function between(chart: Chart, f: Features, map: TrackMap, attacks: readonly number[]): TrackMap {
  const step = map.per <= 1 ? 1 : map.per;
  const want = chartChroma(chart, step);
  const turn = ((-map.shift % 12) + 12) % 12;
  const value = (m: TrackMap): number => {
    const have = recordingChroma(f, Array.from({ length: want.length + 1 }, (_, i) => secondsAt(m, i * step)));
    const heard = want.map((w, i) => (w.all ? agree(w, have[i], turn) : null)).filter((x): x is number => x !== null);
    return heard.reduce((a, b) => a + b, 0) / Math.max(1, heard.length) + 0.1 * struck(attacks, f, m);
  };
  let best = map;
  let top = value(map) + 0.03;
  for (const quarters of [-0.5, -0.25, 0.25, 0.5]) {
    const m = { ...map, first: map.first + quarters / map.per };
    const v = value(m);
    if (v > top) [best, top] = [m, v];
  }
  return best;
}

export function fitChart(chart: Chart, f: Features): Fit | null {
  const compound = chart.meter[1] === 8 && chart.meter[0] % 3 === 0;
  const { notes, total } = placeNotes(chart);
  const attacks = [...new Set(notes.filter((n) => !n.hammerOn && !n.pullOff && !n.slide).map((n) => n.start))].slice(0, 400);
  const all: { map: TrackMap; score: number }[] = [];
  for (const period of tempos(f, chart.bpm, compound)) {
    const beats = trackBeats(f, period);
    if (beats.length < 8) continue;
    for (const per of compound ? [0.5, 1.5] : [1, 2, 0.5]) {
      const bpm = (60 * per) / period;
      if (bpm < 35 || bpm > 260) continue;
      const want = chartChroma(chart, per);
      const asked = want.filter((w) => w.all).length;
      if (asked === 0) continue;
      const likely = 0.04 * Math.exp(-0.5 * (Math.log2(bpm / chart.bpm) / 0.15) ** 2) - 0.02 * Math.abs(Math.log2(bpm / 115));
      for (const half of [0, 0.5]) {
        const edges = half ? beats.slice(0, -1).map((b, i) => (b + beats[i + 1]) / 2) : beats;
        const have = recordingChroma(f, edges);
        // The tab may be longer than the recording or start a little before it, but most of it has to be there.
        for (let k = -2; k <= have.length - Math.min(8, want.length * 0.4); k++) {
          const sums = new Float64Array(12);
          for (let j = Math.max(0, -k); j < want.length && k + j < have.length; j++) {
            for (let s = 0; s < 12; s++) sums[s] += agree(want[j], have[k + j], s);
          }
          const map: TrackMap = { beats, first: k + half, per, nudge: 0, shift: 0 };
          const rhythm = 0.1 * struck(attacks, f, map);
          for (let s = 0; s < 12; s++) {
            const chords = sums[s] / asked;
            if (chords < 0.1) continue;
            // The recording is s semitones above the tab.
            all.push({ map: { ...map, shift: s > 6 ? 12 - s : -s || 0 }, score: chords + rhythm + likely - (s ? KEY_COST : 0) });
          }
        }
      }
    }
  }
  if (all.length === 0) return null;
  const top = all.reduce((a, b) => (b.score > a.score ? b : a));
  // Songs repeat themselves. Of places that fit about as well, the first is where a tab starts.
  const bar = barBeats(chart, chart.bars[Math.min(1, chart.bars.length - 1)]) / top.map.per;
  const whole = (x: { map: TrackMap }): boolean => {
    const bars = (x.map.first - top.map.first) / bar;
    return Math.abs(bars - Math.round(bars)) < 0.01;
  };
  const same = all.filter((x) => x.map.beats === top.map.beats && x.map.per === top.map.per && x.map.shift === top.map.shift && whole(x));
  const best = same.filter((x) => x.score > top.score - 0.035).reduce((a, b) => (b.map.first < a.map.first ? b : a));
  const map = between(chart, f, best.map, attacks);
  const bars = barFits(chart, f, map);
  const known = bars.filter((b): b is number => b !== null);
  const good = known.length ? known.filter((b) => b > 0.4).length / known.length : 0;
  const rival = Math.max(0, ...all.filter((x) => x.map.shift !== top.map.shift || x.map.per !== top.map.per || (x.map.beats === top.map.beats && !whole(x))).map((x) => x.score));
  return { ...map, score: best.score, bars, sure: best.score > 0.5 && good > 0.75 && top.score - rival > 0.02 && total > 0 };
}

/** How well every bar agrees with the recording, to show where the two part ways. */
export function barFits(chart: Chart, f: Features, map: TrackMap): (number | null)[] {
  const { barStarts, total } = placeNotes(chart);
  const step = map.per <= 1 ? 1 : map.per;
  const want = chartChroma(chart, step);
  const have = recordingChroma(f, Array.from({ length: want.length + 1 }, (_, i) => secondsAt(map, i * step)));
  const turn = ((-map.shift % 12) + 12) % 12;
  return chart.bars.map((_, b) => {
    const list: number[] = [];
    for (let k = Math.floor(barStarts[b] / step); k * step < (barStarts[b + 1] ?? total) - 1e-6; k++) {
      const [w, h] = [want[k], have[k]];
      if (w?.all && h?.all && secondsAt(map, k * step) >= 0 && secondsAt(map, (k + 1) * step) <= f.seconds) list.push(dot(w.all, h.all, turn));
    }
    return list.length ? list.reduce((a, x) => a + x, 0) / list.length : null;
  });
}
