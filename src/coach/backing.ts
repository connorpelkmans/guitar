/** Writes a drum and bass part for a chart from its chord names and style. Pure and repeatable. */
import { POP_STYLES, barBeats, placeNotes, type BackingStyle, type Chart, type PopStyle } from '../engine/chart';
import { rootOf } from '../engine/shapes';
import { popBacking } from './pop';

export type DrumSound = 'kick' | 'snare' | 'big-snare' | 'clap' | 'snap' | 'rim' | 'hat' | 'tick' | 'open-hat' | 'ride' | 'crash' | 'shaker' | 'click' | 'accent';
/** Sounds with a pitch. */
export type ToneSound = 'bass' | 'sub' | 'synth-bass' | 'pad' | 'keys' | 'pluck' | 'voice';
export type BandSound = DrumSound | ToneSound;
export const isBass = (s: BandSound): boolean => s === 'bass' || s === 'sub' || s === 'synth-bass';

export interface BandEvent {
  /** Seconds from the start of the piece at written tempo. */
  time: number;
  sound: BandSound;
  /** 0..1 */
  gain: number;
  midi?: number;
  /** Seconds at written tempo. */
  duration?: number;
}

/** Beats inside a 4-beat bar. Bass steps carry semitones above the root. */
interface Groove {
  kick: number[];
  snare: number[];
  hat: number[];
  hatSound?: BandSound;
  bass: [at: number, len: number, step: number][];
}

const eighths = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const T = 1 / 3;

const GROOVES: Record<Exclude<BackingStyle, 'none' | 'click' | 'waltz' | PopStyle>, Groove> = {
  folk: { kick: [0, 2], snare: [], hat: [1, 3], hatSound: 'shaker', bass: [[0, 1.8, 0], [2, 1.8, 7]] },
  pop: { kick: [0, 2, 2.5], snare: [1, 3], hat: eighths, bass: [[0, 0.9, 0], [1.5, 0.45, 0], [2, 0.9, 0], [3, 0.9, 7]] },
  rock: { kick: [0, 1.5, 2], snare: [1, 3], hat: eighths, bass: eighths.map((t) => [t, 0.42, 0]) },
  blues: { kick: [0, 2], snare: [1, 3], hat: [0, 2 * T, 1, 1 + 2 * T, 2, 2 + 2 * T, 3, 3 + 2 * T], hatSound: 'ride', bass: [[0, 0.9, 0], [1, 0.9, 4], [2, 0.9, 7], [3, 0.9, 9]] },
  metal: { kick: [0, 0.5, 0.75, 1.5, 1.75, 2, 2.5, 2.75, 3.5, 3.75], snare: [1, 3], hat: [0, 1, 2, 3], hatSound: 'ride', bass: eighths.map((t) => [t, 0.4, 0]) },
  funk: { kick: [0, 0.75, 2.5], snare: [1, 3], hat: [...eighths, 3.75], bass: [[0, 0.4, 0], [0.75, 0.2, 0], [1.5, 0.4, 10], [2.5, 0.4, 12], [3.5, 0.4, 7]] },
  punk: { kick: [0, 0.5, 1.5, 2, 2.5, 3.5], snare: [1, 3], hat: eighths, hatSound: 'open-hat', bass: eighths.map((t) => [t, 0.42, 0]) },
  march: { kick: [0, 2], snare: [1, 1.5, 3, 3.5, 3.75], hat: [], bass: [[0, 0.9, 0], [2, 0.9, 7]] },
};

/** Bass notes sit between E1 and D#2, where a bass guitar's open E string starts. */
const bassMidi = (root: number, step: number): number => 28 + ((root - 4 + 12) % 12) + step;

export function backingFor(chart: Chart): BandEvent[] {
  const style = chart.backing?.style ?? 'click';
  if (style === 'none') return [];
  const { barStarts } = placeNotes(chart);
  const spb = 60 / chart.bpm;
  const sung = chart.bars.flatMap((bar, b) => (bar.sung ?? []).map((n): BandEvent => ({ time: (barStarts[b] + n.at) * spb, sound: 'voice', gain: 0.6, midi: n.midi, duration: n.len * spb * 0.96 })));
  if ((POP_STYLES as readonly string[]).includes(style)) return [...popBacking(chart, style as PopStyle, barStarts), ...sung].sort((a, b) => a.time - b.time);
  const out: BandEvent[] = sung;
  const push = (beat: number, sound: BandSound, gain: number, more: Partial<BandEvent> = {}): void => void out.push({ time: beat * spb, sound, gain, ...more });
  let root: number | null = null;
  chart.bars.forEach((bar, b) => {
    const start = barStarts[b];
    const beats = barBeats(chart, bar);
    root = bar.chord ? rootOf(bar.chord) : root;
    const [n, d] = bar.meter ?? chart.meter;
    const compound = d === 8 && n % 3 === 0;
    if (style === 'click' || beats < 2) {
      if (beats >= 1) for (let i = 0; i < n; i++) if (!compound || i % 3 === 0) push(start + (i * 4) / d, i === 0 ? 'accent' : 'click', 0.5);
      return;
    }
    const withBass = chart.backing?.bass !== false && root !== null;
    if (style === 'waltz' || compound || beats === 3) {
      const pulses = compound ? n / 3 : beats;
      const unit = beats / pulses;
      for (let i = 0; i < pulses; i++) push(start + i * unit, i === 0 ? 'kick' : 'shaker', i === 0 ? 0.5 : 0.35);
      if (compound) for (let i = 0; i < n; i++) if (i % 3) push(start + i * 0.5, 'shaker', 0.16);
      if (withBass) push(start, 'bass', 0.7, { midi: bassMidi(root!, 0), duration: beats * 0.9 * spb });
      return;
    }
    const g = GROOVES[style as keyof typeof GROOVES];
    const last = b === chart.bars.length - 1;
    if (last) {
      push(start, 'kick', 0.9);
      push(start, 'open-hat', 0.5);
      if (withBass) push(start, 'bass', 0.8, { midi: bassMidi(root!, 0), duration: beats * 0.9 * spb });
      return;
    }
    // A small fill leads into every new section.
    const fill = style !== 'folk' && chart.bars[b + 1]?.section !== undefined;
    const soft = style === 'folk' ? 0.6 : 1;
    for (const t of g.kick) if (t < beats) push(start + t, 'kick', 0.85 * soft);
    for (const t of g.snare) if (t < beats) push(start + t, 'snare', (t % 1 ? 0.4 : 0.7) * soft);
    for (const t of g.hat) if (t < beats && !(fill && t >= 3)) push(start + t, g.hatSound ?? 'hat', (t % 1 ? 0.22 : 0.34) * soft);
    if (fill) for (const t of [3, 3.25, 3.5, 3.75]) push(start + t, 'snare', 0.35 + (t - 3) * 0.4);
    if (withBass) for (const [t, len, step] of g.bass) if (t < beats) push(start + t, 'bass', 0.72, { midi: bassMidi(root!, step), duration: len * spb });
  });
  return out.sort((a, b) => a.time - b.time);
}
