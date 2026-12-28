/**
 * Backing in the sound of today's pop: claps, deep basses, pads and plucked synths. The parts build up the way
 * pop records do: little in a verse, more in a pre-chorus, everything in a chorus. Pure and repeatable.
 */
import { barBeats, type Chart, type PopStyle } from '../engine/chart';
import { rootOf, tonesOf } from '../engine/shapes';
import type { BandEvent, BandSound } from './backing';

/** From which energy on a part plays: 0 always, 1 verse, 2 pre-chorus, 3 chorus. */
type Energy = 0 | 1 | 2 | 3;
interface Part<T> { from: Energy; until?: Energy; play: T[] }

interface Pop {
  kick: Part<number>[];
  back: Part<number>[];
  backSound: BandSound;
  hats: Part<[at: number, gain: number]>[];
  hatSound: BandSound;
  /** Beats of open hats or shakers on top. */
  open?: Part<number>[];
  bass: Part<[at: number, len: number, step: number]>[];
  bassSound: BandSound;
  chords: { from: Energy; until?: Energy; sound: BandSound; gain: number; play: [at: number, len: number][] }[];
  /** Runs up and down the chord. */
  runs?: { from: Energy; until?: Energy; sound: BandSound; gain: number; each: number; order: number[] };
  /** The rest makes room for the bass drum. */
  pump?: boolean;
}

const every = (step: number, from = 0, until = 4): number[] => Array.from({ length: Math.round((until - from) / step) }, (_, i) => from + i * step);
const even = (step: number, strong = 0.34, weak = 0.2): [number, number][] => every(step).map((t) => [t, t % 1 === 0 ? strong : weak]);

const STYLES: Record<PopStyle, Pop> = {
  // Fast drum machine, a bass that runs in eighths, wide pads.
  synthwave: {
    kick: [{ from: 1, play: [0, 1, 2, 3] }], back: [{ from: 1, play: [1, 3] }], backSound: 'big-snare',
    hats: [{ from: 2, play: even(0.5, 0.2, 0.3) }], hatSound: 'tick', open: [{ from: 3, play: [0.5, 1.5, 2.5, 3.5] }],
    bass: [{ from: 1, play: every(0.5).map((t) => [t, 0.42, t % 2 === 1.5 ? 12 : 0]) }], bassSound: 'synth-bass',
    chords: [{ from: 0, sound: 'pad', gain: 0.5, play: [[0, 3.95]] }], runs: { from: 3, sound: 'pluck', gain: 0.24, each: 0.5, order: [0, 2, 1, 2, 3, 2, 1, 2] }, pump: true,
  },
  // Four on the floor.
  dance: {
    kick: [{ from: 1, until: 1, play: [0, 2] }, { from: 2, play: [0, 1, 2, 3] }], back: [{ from: 1, play: [1, 3] }], backSound: 'clap',
    hats: [{ from: 1, until: 2, play: even(0.5) }, { from: 3, play: even(0.25, 0.26, 0.15) }], hatSound: 'tick', open: [{ from: 3, play: [0.5, 1.5, 2.5, 3.5] }],
    bass: [{ from: 1, until: 2, play: [[0, 1.9, 0], [2, 1.9, 0]] }, { from: 3, play: [[0.5, 0.45, 0], [1.5, 0.45, 0], [2.5, 0.45, 0], [3, 0.4, 0], [3.5, 0.45, 12]] }], bassSound: 'synth-bass',
    chords: [{ from: 0, sound: 'pad', gain: 0.34, play: [[0, 3.95]] }, { from: 1, sound: 'keys', gain: 0.34, play: [[0, 0.7], [0.75, 0.7], [1.5, 1.2], [2.75, 0.7], [3.5, 0.45]] }],
    pump: true,
  },
  // Three-three-two under everything.
  tropical: {
    kick: [{ from: 1, play: [0, 1, 2, 3] }], back: [{ from: 1, play: [0.75, 1.5, 2.75, 3.5] }], backSound: 'rim',
    hats: [{ from: 2, play: even(0.25, 0.2, 0.13) }], hatSound: 'shaker',
    bass: [{ from: 1, play: [[0, 0.7, 0], [0.75, 0.7, 0], [1.5, 0.45, 7], [2, 0.7, 0], [2.75, 0.7, 0], [3.5, 0.45, 7]] }], bassSound: 'sub',
    chords: [{ from: 0, sound: 'pluck', gain: 0.24, play: [[0, 0.5], [0.75, 0.5], [1.5, 0.5], [2, 0.5], [2.75, 0.5], [3.5, 0.5]] }, { from: 3, sound: 'pad', gain: 0.3, play: [[0, 3.95]] }],
  },
  // Off-beat hats and a bass that jumps octaves.
  disco: {
    kick: [{ from: 1, play: [0, 1, 2, 3] }], back: [{ from: 1, play: [1, 3] }], backSound: 'clap',
    hats: [{ from: 2, play: even(0.25, 0.24, 0.14) }], hatSound: 'tick', open: [{ from: 1, play: [0.5, 1.5, 2.5, 3.5] }],
    bass: [{ from: 1, until: 1, play: [[0, 0.9, 0], [1.5, 0.45, 0], [2, 0.9, 0], [3.5, 0.45, 7]] }, { from: 2, play: every(0.5).map((t) => [t, 0.36, t % 1 ? 12 : 0]) }], bassSound: 'bass',
    chords: [{ from: 0, sound: 'keys', gain: 0.4, play: [[0, 1.4], [1.5, 0.4], [2.5, 1.4]] }, { from: 3, sound: 'pad', gain: 0.26, play: [[0, 3.95]] }],
  },
  // Keys and a big slow beat.
  ballad: {
    kick: [{ from: 1, play: [0, 2.5] }], back: [{ from: 1, until: 1, play: [1, 3] }, { from: 2, play: [1, 3] }], backSound: 'snap',
    hats: [{ from: 2, play: even(0.5, 0.2, 0.12) }], hatSound: 'tick',
    bass: [{ from: 1, play: [[0, 1.9, 0], [2, 0.45, 0], [2.5, 1.4, 0]] }], bassSound: 'sub',
    chords: [{ from: 0, sound: 'keys', gain: 0.44, play: [[0, 0.95], [1, 0.95], [2, 0.95], [3, 0.95]] }, { from: 2, sound: 'pad', gain: 0.32, play: [[0, 3.95]] }],
  },
  // A tight kit and a picked bass, as if in a small room.
  indie: {
    kick: [{ from: 1, play: [0, 1.5, 2, 3.5] }], back: [{ from: 1, until: 2, play: [1, 3] }, { from: 3, play: [1, 3] }], backSound: 'snare',
    hats: [{ from: 1, play: even(0.5, 0.3, 0.22) }], hatSound: 'hat', open: [{ from: 3, play: [3.5] }],
    bass: [{ from: 1, play: every(0.5).map((t) => [t, 0.44, t === 3.5 ? 7 : 0]) }], bassSound: 'bass',
    chords: [{ from: 2, sound: 'pad', gain: 0.26, play: [[0, 3.95]] }], runs: { from: 3, sound: 'keys', gain: 0.22, each: 0.5, order: [0, 1, 2, 3, 2, 1, 2, 1] },
  },
  // Half-time: one clap a bar, rolling hats, a bass you feel.
  trap: {
    kick: [{ from: 1, play: [0, 0.75, 2.5] }], back: [{ from: 1, play: [2] }], backSound: 'clap',
    hats: [{ from: 1, until: 2, play: even(0.5, 0.28, 0.2) }, { from: 3, play: [...even(0.25, 0.28, 0.17), [3.125, 0.12], [3.375, 0.15], [3.625, 0.18], [3.875, 0.2]] }], hatSound: 'tick', open: [{ from: 3, play: [1.5] }],
    bass: [{ from: 1, play: [[0, 1.6, 0], [2.5, 1.4, 0]] }], bassSound: 'sub',
    chords: [{ from: 0, sound: 'keys', gain: 0.4, play: [[0, 1.9], [2, 1.9]] }, { from: 2, sound: 'pad', gain: 0.3, play: [[0, 3.95]] }],
    runs: { from: 3, sound: 'pluck', gain: 0.2, each: 0.5, order: [3, 2, 1, 2, 0, 2, 1, 2] }, pump: true,
  },
};

export function energyOf(section: string | undefined): Energy {
  if (section === undefined) return 1;
  if (/intro|break|bridge|outro|ending|whole/i.test(section)) return 0;
  if (/pre|build/i.test(section)) return 2;
  if (/chorus|hook|drop|full/i.test(section)) return 3;
  return 1;
}

/** Four chord notes between about F3 and F4, moving as little as possible from chord to chord. */
export function voicing(name: string, before: readonly number[] | null): number[] {
  const root = rootOf(name)!;
  const classes = tonesOf(name).map((t) => (root + t) % 12);
  const middle = before ? before.reduce((a, b) => a + b, 0) / before.length : 60;
  let best: number[] = [];
  let cost = Infinity;
  for (let low = 52; low < 65; low++) {
    if (!classes.includes(low % 12)) continue;
    const notes = [low];
    for (let m = low + 1; notes.length < 4; m++) if (classes.includes(m % 12)) notes.push(m);
    const c = Math.abs(notes.reduce((a, b) => a + b, 0) / 4 - middle) + Math.abs(notes[0] - 57) * 0.15;
    if (c < cost) [best, cost] = [notes, c];
  }
  return best;
}

export function popBacking(chart: Chart, style: PopStyle, barStarts: readonly number[]): BandEvent[] {
  const pop = STYLES[style];
  const spb = 60 / chart.bpm;
  const out: BandEvent[] = [];
  const push = (beat: number, sound: BandSound, gain: number, more: Partial<BandEvent> = {}): void => void out.push({ time: beat * spb, sound, gain, ...more });
  let chord: string | null = null;
  let notes: number[] | null = null;
  let energy: Energy = energyOf(chart.bars[0]?.section);
  chart.bars.forEach((bar, b) => {
    const start = barStarts[b];
    const beats = barBeats(chart, bar);
    if (bar.section !== undefined) energy = energyOf(bar.section);
    if (bar.chord && rootOf(bar.chord) !== null) {
      chord = bar.chord;
      notes = voicing(bar.chord, notes);
    }
    const on = (p: { from: Energy; until?: Energy }): boolean => energy >= p.from && energy <= (p.until ?? 3);
    const low = chord && chart.backing?.bass !== false ? 28 + ((rootOf(chord)! - 4 + 12) % 12) : null;
    const [n, d] = bar.meter ?? chart.meter;
    const compound = d === 8 && n % 3 === 0;
    if (beats < 2) {
      if (beats >= 1) for (let i = 0; i < beats; i++) push(start + i, 'click', 0.4);
      return;
    }
    // Everything lands on one last chord.
    if (b === chart.bars.length - 1) {
      push(start, 'kick', 0.9);
      push(start, 'crash', 0.4);
      if (low) push(start, pop.bassSound, 0.75, { midi: low, duration: beats * 0.95 * spb });
      for (const m of notes ?? []) push(start, 'pad', 0.4, { midi: m, duration: beats * 0.95 * spb });
      return;
    }
    if (compound || beats === 3) {
      // Slow sixes and threes: keys that roll, a snap in the middle.
      const unit = compound ? 0.5 : 1;
      const steps = Math.round(beats / unit);
      const half = compound ? Math.floor(steps / 2) : steps;
      if (energy > 0) for (let i = 0; i < steps; i += half) push(start + i * unit, (i / half) % 2 ? pop.backSound : 'kick', (i / half) % 2 ? 0.5 : 0.75);
      if (energy > 1) for (let i = 0; i < steps; i++) push(start + i * unit, pop.hatSound, i % 3 ? 0.13 : 0.22);
      if (low && energy > 0) push(start, pop.bassSound, 0.7, { midi: low, duration: beats * 0.92 * spb });
      if (notes) for (let i = 0; i < steps; i++) push(start + i * unit, 'keys', i ? 0.3 : 0.42, { midi: notes[[0, 1, 2, 3, 2, 1][i % 6]], duration: unit * 1.8 * spb });
      if (notes && energy > 2) for (const m of notes) push(start, 'pad', 0.3, { midi: m, duration: beats * 0.98 * spb });
      if (bar.section !== undefined && energy > 2) push(start, 'crash', 0.35);
      return;
    }
    const next = chart.bars[b + 1]?.section;
    // Drums stop just before a chorus, and a roll leads there.
    const build = next !== undefined && energy > 0 && energyOf(next) > energy;
    const until = build ? Math.min(beats, 3) : beats;
    for (const p of pop.kick) if (on(p)) for (const t of p.play) if (t < until) push(start + t, 'kick', 0.8);
    for (const p of pop.back) if (on(p)) for (const t of p.play) if (t < until) push(start + t, pop.backSound, t % 1 ? 0.4 : 0.62);
    for (const p of pop.hats) if (on(p)) for (const [t, g] of p.play) if (t < until) push(start + t, pop.hatSound, g);
    for (const p of pop.open ?? []) if (on(p)) for (const t of p.play) if (t < until) push(start + t, 'open-hat', 0.24);
    if (build) for (const [i, t] of every(0.25, 3, 4).entries()) push(start + t, pop.backSound === 'rim' || pop.backSound === 'snap' ? 'clap' : pop.backSound, 0.26 + i * 0.11);
    if (bar.section !== undefined && energy > 2) push(start, 'crash', 0.42);
    if (low) for (const p of pop.bass) if (on(p)) for (const [t, len, step] of p.play) if (t < until) push(start + t, pop.bassSound, 0.72, { midi: low + step, duration: Math.min(len, beats - t) * spb });
    if (!notes) return;
    for (const c of pop.chords) if (on(c)) for (const [t, len] of c.play) if (t < beats) for (const m of notes) push(start + t, c.sound, c.gain, { midi: c.sound === 'pluck' ? m + 12 : m, duration: Math.min(len, beats - t) * spb });
    const r = pop.runs;
    if (r && on(r)) for (let i = 0; i * r.each < beats - 1e-6; i++) push(start + i * r.each, r.sound, r.gain, { midi: notes[r.order[i % r.order.length]] + 12, duration: r.each * 0.9 * spb });
  });
  return out;
}

/** Does the bass drum push the synths down for a moment? */
export const pumps = (chart: Chart): boolean => !!STYLES[chart.backing?.style as PopStyle]?.pump;
