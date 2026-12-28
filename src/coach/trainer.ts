/** Riff Trainer: speeds up when it goes well, slows down when it doesn't, and remembers which notes keep failing. */
import type { TimedNote } from '../engine/chart';
import type { JudgedNote } from '../engine/judge';

export const START_SPEED = 60;
export const STEP = 5;
export const IN_A_ROW = 3;
export const MIN_SPEED = 40;
export const MAX_SPEED = 100;
export const CLEAN_ACCURACY = 0.92;
export const FAILED_ACCURACY = 0.75;

export interface TrainerState {
  speed: number;
  clean: number;
  failed: number;
  passes: number;
  /** Per note: outcome of the last few passes, true = missed or wrong. */
  history: Record<number, boolean[]>;
  /** What just changed, for the screen. */
  change: 'up' | 'down' | 'mastered' | null;
}

export const startTrainer = (speed = START_SPEED): TrainerState => ({ speed, clean: 0, failed: 0, passes: 0, history: {}, change: null });

export type PassGrade = 'clean' | 'failed' | 'close';
export const gradePass = (accuracy: number): PassGrade => (accuracy >= CLEAN_ACCURACY ? 'clean' : accuracy < FAILED_ACCURACY ? 'failed' : 'close');

export function afterPass(s: TrainerState, accuracy: number, notes: readonly TimedNote[], judged: ReadonlyMap<number, JudgedNote>): TrainerState {
  const history = { ...s.history };
  for (const n of notes) {
    const v = judged.get(n.id)?.verdict ?? 'miss';
    // "Uncertain" says nothing about the player.
    if (v === 'uncertain') continue;
    history[n.id] = [...(history[n.id] ?? []), v === 'miss' || v === 'wrong'].slice(-5);
  }
  const g = gradePass(accuracy);
  let { speed } = s;
  let clean = g === 'clean' ? s.clean + 1 : g === 'failed' ? 0 : s.clean;
  let failed = g === 'failed' ? s.failed + 1 : g === 'clean' ? 0 : s.failed;
  let change: TrainerState['change'] = null;
  if (clean >= IN_A_ROW) {
    change = speed >= MAX_SPEED ? 'mastered' : 'up';
    speed = Math.min(MAX_SPEED, speed + STEP);
    clean = 0;
  } else if (failed >= IN_A_ROW) {
    if (speed > MIN_SPEED) change = 'down';
    speed = Math.max(MIN_SPEED, speed - STEP);
    failed = 0;
  }
  return { speed, clean, failed, passes: s.passes + 1, history, change };
}

/** Notes missed in at least two of the last passes, and at least half of the time. */
export function troubleNotes(s: TrainerState, notes: readonly TimedNote[]): TimedNote[] {
  return notes.filter((n) => {
    const h = s.history[n.id] ?? [];
    const missed = h.filter(Boolean).length;
    return missed >= 2 && missed / h.length >= 0.5;
  });
}

/**
 * A short loop around the notes that keep failing: one attack before them and one after, on whole beats,
 * at most `maxBeats` long. Times in seconds at written tempo.
 */
export function miniLoop(all: readonly TimedNote[], trouble: readonly TimedNote[], bpm: number, maxBeats = 6): { from: number; to: number } | null {
  if (trouble.length === 0) return null;
  const beat = 60 / bpm;
  const starts = [...new Set(all.map((n) => Math.round(n.time * 1000)))].map((t) => t / 1000).sort((a, b) => a - b);
  // The densest cluster of trouble that fits.
  let best = { count: 0, first: trouble[0].time, last: trouble[0].time };
  for (const t of trouble) {
    const inside = trouble.filter((n) => n.time >= t.time - 1e-3 && n.time <= t.time + (maxBeats - 2) * beat);
    if (inside.length > best.count) best = { count: inside.length, first: t.time, last: Math.max(...inside.map((n) => n.time)) };
  }
  const before = starts.filter((t) => t < best.first - 1e-3).pop() ?? best.first;
  const after = starts.find((t) => t > best.last + 1e-3) ?? best.last;
  const from = Math.floor(before / beat + 1e-3) * beat;
  const to = Math.max(from + 2 * beat, (Math.floor(after / beat + 1e-3) + 1) * beat);
  return { from, to };
}
