/** Remembers how the player's guitar is tuned right now, so songs only ask for retuning when it's needed. */
import { STRINGS } from '../engine/music';
import type { Chart } from '../engine/chart';
import { STANDARD_LINES } from '../engine/tuning';

const KEY = 'fretcoach-tuned';

export const STANDARD_OPEN: readonly number[] = STRINGS.map((s) => s.midi);

/** Open strings, thickest first, without a capo. */
export const targetOf = (chart: Pick<Chart, 'tuning'>): number[] => [...(chart.tuning ?? STANDARD_LINES)].reverse();

export function tunedNow(): readonly number[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(saved) && saved.length === 6 && saved.every((m) => typeof m === 'number')) return saved as number[];
  } catch {
    // Nothing worth keeping.
  }
  return STANDARD_OPEN;
}

export const setTuned = (open: readonly number[]): void => localStorage.setItem(KEY, JSON.stringify(open));

export const sameTuning = (a: readonly number[], b: readonly number[]): boolean => a.every((m, i) => m === b[i]);
