/** Remembers which string of which chord keeps failing, and brings it back on later days. */
import { CHORDS, STRINGS } from '../engine/music';

export interface WeakSpot {
  chord: string;
  string: number;
  fails: number;
  /** Clean results in a row since the last failure. */
  streak: number;
  lastFailed: string;
  /** Day (ISO date-time) from which it should come back. */
  due: string;
}

/** Days to wait after 0, 1, 2 ... good reviews. */
const INTERVALS = [0.5, 1, 3, 7, 16];
const DAY = 86400000;
/** Clean reviews in a row after which we stop asking. */
export const HEALED_AFTER = INTERVALS.length;

const after = (now: Date, days: number): string => new Date(now.getTime() + days * DAY).toISOString();

export function recordFailure(spots: readonly WeakSpot[], chord: string, string: number, now: Date): WeakSpot[] {
  const old = spots.find((s) => s.chord === chord && s.string === string);
  const next: WeakSpot = {
    chord,
    string,
    fails: (old?.fails ?? 0) + 1,
    streak: 0,
    lastFailed: now.toISOString(),
    due: after(now, INTERVALS[0]),
  };
  return [...spots.filter((s) => s !== old), next];
}

/** The whole chord passed: every spot on it earns a longer break, or is healed. */
export function recordChordPass(spots: readonly WeakSpot[], chord: string, now: Date): WeakSpot[] {
  return spots.flatMap((s) => {
    if (s.chord !== chord) return [s];
    const streak = s.streak + 1;
    if (streak >= HEALED_AFTER) return [];
    return [{ ...s, streak, due: after(now, INTERVALS[streak]) }];
  });
}

export function dueSpots(spots: readonly WeakSpot[], now: Date): WeakSpot[] {
  return spots.filter((s) => new Date(s.due) <= now).sort((a, b) => b.fails - a.fails || a.due.localeCompare(b.due));
}

/** Not due yet, but not healed either: worth showing as "coming back". */
export function restingSpots(spots: readonly WeakSpot[], now: Date): WeakSpot[] {
  return spots.filter((s) => new Date(s.due) > now).sort((a, b) => a.due.localeCompare(b.due));
}

export function describeSpot(s: WeakSpot): string {
  return `${STRINGS[s.string].name} string in ${CHORDS[s.chord]?.id ?? s.chord}`;
}
