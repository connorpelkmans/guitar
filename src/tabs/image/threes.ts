/** The little "3" over or under the notes of a triplet, or the 6 of two triplets under one beam. */
import { blobsIn, digitIs } from './digits';
import type { Net } from './net';
import type { Event } from './notation';
import { lineWidth } from './stems';
import { GAP, lineDark, type Strip } from './strip';

export interface Three { x: number; y: number; p: number; six?: boolean }

/** `y0`: row of the top line in the strip. */
export function findThrees(strip: Strip, y0: number, from: number, events: readonly Event[], net: Net): Three[] {
  if (events.length < 2) return [];
  const { w, h } = strip;
  const data = withoutLines(strip, y0);
  const clean = { w, h, data };
  const out: Three[] = [];
  for (const b of blobsIn(clean, 0, h, 80)) {
    const high = b.y1 - b.y0;
    const wide = b.x1 - b.x0;
    if (high < GAP * 0.7 || high > GAP * 2.1 || wide < high * 0.35 || wide > high * 1.15) continue;
    const x = (b.x0 + b.x1) / 2;
    const y = (b.y0 + b.y1) / 2;
    if (x < from) continue;
    // Not a head or an accidental: those stand where notes are. A 3 can look like a hollow head, but has no stem.
    if (events.some((e) => !bare(e) && e.heads.some((q) => isAt(q, x, y, y0)))) continue;
    const p = digitIs(clean, x, y, high, net, '3');
    const six = digitIs(clean, x, y, high, net, '6');
    if (Math.max(p, six) > 0.5) out.push({ x, y, p: Math.max(p, six), ...(six > p ? { six: true } : {}) });
  }
  return out;
}

const bare = (e: Event): boolean => !e.stem && !e.whole && e.heads.length === 1 && e.heads[0].p < 0.8;
const isAt = (q: Event['heads'][number], x: number, y: number, y0: number): boolean => Math.abs(q.x - x) < GAP && Math.abs(y0 + (q.row * GAP) / 2 - y) < GAP * 0.8;

/** Without the "notes" that are a 3. */
export const notThrees = (events: readonly Event[], threes: readonly Three[], y0: number): Event[] => events.filter((e) => !bare(e) || !threes.some((t) => isAt(e.heads[0], t.x, t.y, y0)));

/** Takes away the lines of the staff where nothing crosses them. */
function withoutLines(strip: Strip, y0: number): Uint8Array {
  const { w, h } = strip;
  const data = strip.data.slice();
  const half = Math.ceil(lineWidth(strip) / 2) + 1;
  const dark = Math.max(60, lineDark(strip, y0 - strip.top) * 0.55);
  for (let k = 0; k < strip.lines; k++) {
    const line = y0 + k * GAP;
    for (let x = 0; x < w; x++) {
      const above = strip.data[Math.max(0, line - half - 1) * w + x];
      const below = strip.data[Math.min(h - 1, line + half + 1) * w + x];
      if (above > dark || below > dark) continue;
      for (let y = Math.max(0, line - half); y <= Math.min(h - 1, line + half); y++) data[y * w + x] = 0;
    }
  }
  return data;
}

/** Finds the notes under each 3 and marks them: together they are written as three equal parts of something. */
export function markThirds(events: readonly Event[], threes: readonly Three[], y0: number): void {
  interface Group { of: number[]; lens: number[]; three: number; cost: number }
  const groups: Group[] = [];
  const grow = (i: number, k: number, of: readonly number[], lens: readonly number[], odd: number): void => {
    const sum = lens.reduce((a, b) => a + b, 0);
    if (of.length > 1 && [0.75, 1.5, 3].some((v) => Math.abs(sum - v) < 1e-6)) close(i, of, lens, sum, odd);
    if (sum >= 3 - 1e-6 || k >= events.length || events[k].whole) return;
    const e = events[k];
    // The other voice, which points the other way, goes on underneath.
    const up = of.map((q) => events[q].stem).find((q) => q)?.up;
    if (e.stem && up !== undefined && e.stem.up !== up) return grow(i, k + 1, of, lens, odd);
    // A dot may be the end of a flag.
    for (const [len, cost] of e.options) if (cost <= 0.35) grow(i, k + 1, [...of, k], [...lens, len], odd + cost);
  };
  const close = (i: number, of: readonly number[], lens: readonly number[], sum: number, odd: number): void => {
    const own = of.map((q) => events[q]);
    const e = own[own.length - 1];
    const fits = (n: number): boolean => !lens.some((v) => v > (sum / n) * 2 + 1e-6) && lens.some((v) => v <= sum / n + 1e-6);
    const ys = own.flatMap((q) => [...(q.stem ? [q.stem.from, q.stem.to] : []), ...q.heads.map((d) => y0 + (d.row * GAP) / 2)]);
    if (ys.length === 0) return;
    const wide = e.x - own[0].x;
    // Half a beam's group is not a triplet.
    const cut = own[own.length - 1].beam || events.some((q, n) => n < i && q.beam && !!q.stem && q.stem.up === own[0].stem?.up && !events.slice(n + 1, i).some((o) => o.stem?.up === q.stem!.up));
    threes.forEach((t, three) => {
      if (!fits(t.six ? 6 : 3) || (t.six && (of.length < 4 || own.some((q) => q.stem && !q.stem.strokes)))) return;
      const outside = t.y < Math.min(...ys) ? Math.min(...ys) - t.y : t.y - Math.max(...ys);
      // Beams that go up or down leave room for the 3 beside the outermost stem.
      if (outside < -GAP * 2.5 || outside > GAP * 3.5) return;
      const off = Math.abs((own[0].x + e.x) / 2 - t.x);
      if (off > GAP * 1.2 + wide * 0.15) return;
      groups.push({ of: [...of], lens: [...lens], three, cost: odd + off / Math.max(GAP, wide / 2) + Math.max(0, outside) / GAP / 8 + (cut ? 0.4 : 0) });
    });
  };
  events.forEach((e, i) => {
    if (!e.whole) grow(i, i, [], [], 0);
  });
  // As many of them as possible, each with its own notes, as close to the middle as possible.
  let best: { cost: number; taken: Group[] } = { cost: Infinity, taken: [] };
  const byThree = threes.map((_, k) => groups.filter((g) => g.three === k).sort((a, b) => a.cost - b.cost).slice(0, 4)).filter((g) => g.length > 0);
  byThree.sort((a, b) => a[0].of[0] - b[0].of[0]);
  const taken = new Set<number>();
  let tries = 0;
  const choose = (k: number, cost: number, own: Group[]): void => {
    if (cost >= best.cost || ++tries > 20000) return;
    if (k === byThree.length) {
      best = { cost, taken: own };
      return;
    }
    for (const g of byThree[k]) {
      if (g.of.some((q) => taken.has(q))) continue;
      g.of.forEach((q) => taken.add(q));
      choose(k + 1, cost + g.cost, [...own, g]);
      g.of.forEach((q) => taken.delete(q));
    }
    choose(k + 1, cost + 3, own);
  };
  choose(0, 0, []);
  const mark = (e: Event, len: number, six?: boolean): void => {
    e.third = true;
    if (!six) e.plain ??= e.options;
    e.options = e.options.map(([l, cost]) => [l, l === len ? 0 : Math.max(cost, 0.4)]);
  };
  for (const g of best.taken) {
    const { six } = threes[g.three];
    g.of.forEach((q, n) => mark(events[q], g.lens[n], six));
    // The other voice can go along with it for three notes or more. It has no 3 of its own then.
    const along = g.of.map((q, n) => events.find((o, i) => !g.of.includes(i) && !o.third && Math.abs(o.x - events[q].x) < GAP * 0.6 && o.options[0][0] === g.lens[n]));
    for (let from = 0; from < along.length; from++) {
      let to = from;
      while (to < along.length && along[to]) to++;
      if (to > from && (to - from) % 3 === 0) for (let n = from; n < to; n++) mark(along[n]!, g.lens[n], six);
      from = to;
    }
  }
}
