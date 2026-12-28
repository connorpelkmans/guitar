/** Decides which camera shows the stage, bar by bar. Plain data, so a test can check the cuts. */
export type ShotId = 'wide' | 'you' | 'youLow' | 'neck' | 'hands' | 'drums' | 'drumsSide' | 'bass' | 'singer' | 'second' | 'back' | 'balcony';
export interface Cut { time: number; end: number; shot: ShotId }

/** Small repeatable random numbers from a text. */
export function dice(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/**
 * Cuts fall on bar lines, at least `least` seconds apart, and on new sections where there are any.
 * Every other shot is about you. The piece opens and closes with the whole stage.
 */
export function schedule(bars: readonly number[], seed: string, shots: readonly ShotId[], sections: readonly boolean[] = [], least = 6.5): Cut[] {
  const end = bars[bars.length - 1];
  const random = dice(seed);
  const own: ShotId[] = shots.filter((s) => s === 'you' || s === 'youLow' || s === 'neck' || s === 'hands');
  const others = shots.filter((s) => !own.includes(s) && s !== 'wide');
  const cuts: Cut[] = [{ time: 0, end, shot: 'wide' }];
  let mine = true;
  const used: ShotId[] = [];
  for (let b = 1; b < bars.length - 1; b++) {
    const last = cuts[cuts.length - 1];
    const age = bars[b] - last.time;
    const soon = sections.slice(b + 1, b + 3).findIndex(Boolean);
    if (age < least || (!sections[b] && soon >= 0 && age < least * 1.6)) continue;
    if (!sections[b] && age < least * 1.7 && random() < 0.35) continue;
    if (end - bars[b] < least * 0.7) break;
    const pool = (mine || others.length === 0 ? own : others).filter((s) => s !== last.shot && s !== used[used.length - 2]);
    const from = pool.length ? pool : own.length ? own : shots;
    // Now and then back to the full picture.
    const shot = !mine && random() < 0.22 ? 'wide' : from[Math.floor(random() * from.length)];
    last.end = bars[b];
    cuts.push({ time: bars[b], end, shot });
    used.push(shot);
    mine = !mine;
  }
  // Finish wide when there is time for it.
  const last = cuts[cuts.length - 1];
  if (last.shot !== 'wide' && end - last.time > least * 2) {
    let b = bars.length - 1;
    while (b > 0 && bars[b] > end - least) b--;
    if (b > 0 && bars[b] > last.time + least * 0.8) {
      last.end = bars[b];
      cuts.push({ time: bars[b], end, shot: 'wide' });
    }
  }
  return cuts;
}

export function cutAt(cuts: readonly Cut[], t: number): { cut: Cut; index: number; along: number } {
  let i = 0;
  while (i + 1 < cuts.length && cuts[i + 1].time <= t) i++;
  const cut = cuts[i];
  return { cut, index: i, along: Math.max(0, Math.min(1, (t - cut.time) / Math.max(0.1, cut.end - cut.time))) };
}
