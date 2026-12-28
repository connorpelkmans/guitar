/** Finds frets for notes that come without tab, keeping the hand still where it can. */
import type { ChartBar, ChartNote } from '../../engine/chart';
import { fretMidi } from '../../engine/music';

/** Chart strings, thin to thick. */
const STRINGS = [1, 2, 3, 4, 5, 6];
const MAX_FRET = 17;
const REACH = 4;
const BEAM = 24;

interface Grip {
  spots: { string: number; fret: number }[];
  /** Where the first finger sits; null when everything is open. */
  hand: number | null;
  cost: number;
}

/** All ways to play these pitches at once within one hand position. Pitches high to low. */
function grips(pitches: readonly number[]): Grip[] {
  const out: Grip[] = [];
  const walk = (i: number, spots: Grip['spots']): void => {
    if (i === pitches.length) {
      const fretted = spots.map((s) => s.fret).filter((f) => f > 0);
      const low = Math.min(...fretted);
      if (fretted.length && Math.max(...fretted) - low > REACH - 1 + (low >= 7 ? 1 : 0)) return;
      const hand = fretted.length ? low : null;
      out.push({ spots: [...spots], hand, cost: (hand ?? 0) * 0.12 + fretted.length * 0.1 });
      return;
    }
    for (const string of STRINGS) {
      const fret = pitches[i] - fretMidi(6 - string, 0);
      if (fret < 0 || fret > MAX_FRET || spots.some((s) => s.string === string)) continue;
      spots.push({ string, fret });
      walk(i + 1, spots);
      spots.pop();
    }
  };
  walk(0, []);
  return out.sort((a, b) => a.cost - b.cost).slice(0, BEAM);
}

/**
 * Notes arrive with string 0 and the MIDI pitch in `fret`; they leave with real strings and frets.
 * Returns the bars in which notes had to be left out.
 */
export function placeOnNeck(bars: ChartBar[]): Set<number> {
  const lost = new Set<number>();
  const moments: { notes: ChartNote[]; options: Grip[] }[] = [];
  bars.forEach((bar, b) => {
    const at = [...new Set(bar.notes.map((n) => n.at))].sort((x, y) => x - y);
    const kept: ChartNote[] = [];
    for (const t of at) {
      let notes = bar.notes.filter((n) => n.at === t).sort((x, y) => y.fret - x.fret);
      const unique = notes.filter((n, i) => notes.findIndex((m) => m.fret === n.fret) === i);
      if (unique.length < notes.length) lost.add(b);
      notes = unique;
      let options = grips(notes.map((n) => n.fret));
      // Too much for one hand: keep the melody and give up notes from the middle.
      while (options.length === 0 && notes.length > 0) {
        lost.add(b);
        const single = notes.findIndex((n) => grips([n.fret]).length === 0);
        notes.splice(single >= 0 ? single : Math.floor(notes.length / 2), 1);
        options = notes.length ? grips(notes.map((n) => n.fret)) : [];
      }
      if (notes.length === 0) continue;
      kept.push(...notes);
      moments.push({ notes, options });
    }
    bar.notes = kept;
  });

  // Cheapest path through all the choices: moving the hand costs, being high up costs a little.
  const paths: { cost: number; hand: number | null; from: number; grip: number }[][] = [];
  moments.forEach((m, i) => {
    paths.push(m.options.map((g, k) => {
      if (i === 0) return { cost: g.cost, hand: g.hand, from: -1, grip: k };
      let best = 0;
      let bestCost = Infinity;
      paths[i - 1].forEach((p, j) => {
        const move = g.hand === null || p.hand === null ? 0 : Math.max(0, Math.abs(g.hand - p.hand) - 1);
        if (p.cost + move < bestCost) {
          bestCost = p.cost + move;
          best = j;
        }
      });
      return { cost: bestCost + g.cost, hand: g.hand ?? paths[i - 1][best].hand, from: best, grip: k };
    }));
  });
  let k = paths.length ? paths[paths.length - 1].reduce((a, p, j, all) => (p.cost < all[a].cost ? j : a), 0) : -1;
  for (let i = moments.length - 1; i >= 0; i--) {
    const p = paths[i][k];
    moments[i].options[p.grip].spots.forEach((s, j) => Object.assign(moments[i].notes[j], s));
    k = p.from;
  }
  return lost;
}
