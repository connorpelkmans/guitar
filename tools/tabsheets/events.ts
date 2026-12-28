/** A chart as a row of notes and rests that notation programs can print. */
import { barBeats, type Chart, type ChartNote } from '../../src/engine/chart';

export interface Event {
  at: number;
  /** Quarter notes as printed: 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25 ... and thirds when `triplet`. */
  len: number;
  triplet: boolean;
  notes: ChartNote[];
}

const PLAIN = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125];
const TRIPLET = [4 / 3, 2 / 3, 1 / 3];
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;

/** Null when this chart has rhythms the printer below can't write. */
export function eventsOf(chart: Chart): Event[][] | null {
  const bars: Event[][] = [];
  for (const bar of chart.bars) {
    const beats = barBeats(chart, bar);
    const times = [...new Set(bar.notes.map((n) => +n.at.toFixed(4)))].sort((a, b) => a - b);
    const events: Event[] = [];
    const fill = (from: number, to: number, notes: ChartNote[]): boolean => {
      let at = from;
      let own = notes;
      while (to - at > 1e-3) {
        const inBeat = ((at % 1) + 1) % 1;
        const third = !near((inBeat * 8) % 1, 0) && !near((inBeat * 8) % 1, 1);
        const room = to - at;
        const needThird = third || (!near((room * 8) % 1, 0) && !near((room * 8) % 1, 1));
        const len = needThird ? TRIPLET.find((l) => l <= Math.min(room, 1 - inBeat || 1) + 1e-3) : PLAIN.find((l) => l <= room + 1e-3);
        if (!len) return false;
        events.push({ at, len, triplet: needThird, notes: own });
        own = [];
        at += len;
      }
      return true;
    };
    if (times.length === 0 || times[0] > 1e-3) if (!fill(0, times[0] ?? beats, [])) return null;
    for (const [i, t] of times.entries()) if (!fill(t, times[i + 1] ?? beats, bar.notes.filter((n) => near(n.at, t)))) return null;
    // Triplets have to come in complete beats.
    for (let b = 0; b < beats; b++) {
      const own = events.filter((e) => e.triplet && e.at >= b - 1e-3 && e.at < b + 1 - 1e-3);
      if (own.length && !near(own.reduce((a, e) => a + e.len, 0), 1)) return null;
    }
    bars.push(events);
  }
  return bars;
}
