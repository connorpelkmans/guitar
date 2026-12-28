/** Note lengths from stems, beams, flags and dots, under the tab or on the staff of notes above it. */
import type { RhythmHint } from '../sheet';
import type { Ink } from './bitmap';
import type { FretNumber } from './numbers';
import type { Staff } from './staves';
import { GAP, cutStrip, type Strip } from './strip';

const DARK = 95;
/** Two beams with a line of the staff between them run together. */
const THICK = 12;

interface Stem {
  x: number;
  from: number;
  to: number;
}

/** Longest dark run in a column between two rows. `skip` rules out runs, such as bar lines. */
export function runIn(strip: Strip, x: number, y0: number, y1: number, skip?: (from: number, to: number, x: number) => boolean): { from: number; to: number } | null {
  const { w, data } = strip;
  let best: { from: number; to: number } | null = null;
  let start = -1;
  for (let y = y0; y <= y1 + 1; y++) {
    const own = data[y * w + x];
    const side = Math.max(x > 0 ? data[y * w + x - 1] : 0, x < w - 1 ? data[y * w + x + 1] : 0);
    // A thin line can lie between two pixels, each half as dark as the line.
    const on = y <= y1 && Math.max(own, side * 0.8, (own + side) * 0.62) > DARK;
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      if ((!best || y - start > best.to - best.from) && !skip?.(start, y - 1, x)) best = { from: start, to: y - 1 };
      start = -1;
    }
  }
  return best;
}

/** Stems are a few pixels wide; the first column found is their left edge. */
function centred(strip: Strip, stem: Stem): Stem {
  const mid = Math.round((stem.from + stem.to) / 2);
  const dark = (x: number): boolean => {
    let n = 0;
    for (let y = mid - 5; y <= mid + 5; y++) if ((strip.data[y * strip.w + x] ?? 0) > DARK) n++;
    return n >= 10;
  };
  let a = stem.x;
  let b = stem.x;
  while (a > stem.x - 4 && dark(a - 1)) a--;
  while (b < stem.x + 4 && dark(b + 1)) b++;
  return b - a > 5 ? stem : { ...stem, x: Math.round((a + b) / 2) };
}

/** How many separate dark stretches does a column have between two rows? Beams and flags show up as one each. */
function strokes(strip: Strip, x: number, y0: number, y1: number, least: number): number {
  const { w, data } = strip;
  if (x < 0 || x >= w) return 0;
  let n = 0;
  let run = 0;
  for (let y = Math.max(0, y0); y <= Math.min(strip.h - 1, y1); y++) {
    if (data[y * w + x] > DARK) run++;
    else {
      if (run >= least) n += run >= THICK ? 2 : 1;
      run = 0;
    }
  }
  return n + (run >= THICK ? 2 : run >= least ? 1 : 0);
}

/**
 * Beams and flags in one column, from the tip of a stem inwards. The first starts at the tip and the others follow
 * closely; what comes after a wider stretch of paper is a note head.
 */
function fromTip(strip: Strip, x: number, tip: number, dir: 1 | -1, least: number): number {
  const { w, h, data } = strip;
  if (x < 0 || x >= w) return 0;
  let n = 0;
  let run = 0;
  let paper = 0;
  for (let k = -3; k <= GAP * 2.1; k++) {
    const y = Math.round(tip + dir * k);
    if (y < 0 || y >= h) continue;
    if (data[y * w + x] > DARK) run++;
    else {
      if (run >= least) {
        n += run >= THICK ? 2 : 1;
        paper = 0;
      } else if (k >= 0) paper += run;
      run = 0;
      if (k >= 0) paper++;
      if (paper > GAP * (n === 0 ? 0.95 : 0.6)) return n;
    }
  }
  return n + (run >= THICK ? 2 : run >= least ? 1 : 0);
}

/** How many beams or flags hang on the end of a stem, on whichever side has more. */
export const tipStrokes = (strip: Strip, x: number, tip: number, dir: 1 | -1, least: number): number =>
  Math.min(3, Math.max(...[-1, 1].map((side) => [4, 5, 6].map((d) => fromTip(strip, x + side * d, tip, dir, least)).sort((a, b) => a - b)[1])));

const centres = (numbers: readonly FretNumber[]): number[] => {
  const xs: number[] = [];
  for (const n of [...numbers].sort((a, b) => a.x + a.w / 2 - b.x - b.w / 2)) {
    const c = n.x + n.w / 2;
    if (!xs.length || c - xs[xs.length - 1] > GAP * 0.55) xs.push(c);
  }
  return xs;
};
/** Rhythm hints are looked up by a note's left edge. */
const leftOf = (numbers: readonly FretNumber[], c: number): number => Math.min(...numbers.filter((n) => Math.abs(n.x + n.w / 2 - c) < GAP * 0.55).map((n) => n.x));

const OPTIONS: Record<number, [number, number][]> = {
  0: [[1, 0], [2, 0.18], [1.5, 0.8], [3, 0.9]],
  1: [[0.5, 0], [0.75, 0.8], [1 / 3, 0.9], [2 / 3, 1.2], [1, 1.1]],
  2: [[0.25, 0], [0.375, 0.9], [0.5, 1.1], [1 / 6, 1.1], [1 / 3, 1.4]],
  3: [[0.125, 0], [0.25, 1.1]],
};

/** Tabs with their own stems hanging under the lines. */
export function stemsBelow(strip: Strip, shift: number, numbers: readonly FretNumber[]): RhythmHint[] {
  const bottom = strip.top + shift + (strip.lines - 1) * GAP;
  const y0 = bottom + 5;
  const y1 = Math.min(strip.h - 1, bottom + Math.round(GAP * 4.6));
  const stems: (Stem & { c: number })[] = [];
  for (const c of centres(numbers)) {
    let best: Stem | null = null;
    for (let x = Math.round(c - GAP * 0.4); x <= c + GAP * 0.4; x++) {
      if (x < 1 || x >= strip.w - 1) continue;
      const r = runIn(strip, x, y0, y1);
      if (r && r.to - r.from >= GAP * 0.55 && (!best || r.to - r.from > best.to - best.from + 1)) best = { x, ...r };
    }
    // A stem is a thin line: there has to be paper right next to it, somewhere along its way.
    if (best && best.from <= bottom + GAP * 1.3) {
      const mid = Math.round(best.from + (best.to - best.from) * 0.35);
      const side = Math.min(strip.data[mid * strip.w + Math.max(0, best.x - 5)], strip.data[mid * strip.w + Math.min(strip.w - 1, best.x + 5)]);
      if (side < DARK) stems.push({ ...best, c });
    }
  }
  if (stems.length === 0) return [];
  // The short stems of half notes begin further down. They are stems when they end where the others do.
  const tips = stems.map((s) => s.to).sort((a, b) => a - b);
  const tipAt = tips[Math.floor(tips.length / 2)];
  for (const c of centres(numbers)) {
    if (stems.some((s) => s.c === c)) continue;
    for (let x = Math.round(c - GAP * 0.4); x <= c + GAP * 0.4; x++) {
      if (x < 6 || x >= strip.w - 6) continue;
      const r = runIn(strip, x, y0, y1);
      if (!r || r.to - r.from < GAP * 0.4 || Math.abs(r.to - tipAt) > GAP * 0.3) continue;
      const mid = (r.from + r.to) >> 1;
      if (strip.data[mid * strip.w + x - 5] >= DARK || strip.data[mid * strip.w + x + 5] >= DARK) continue;
      stems.push({ x, ...r, c });
      break;
    }
  }
  const shades: number[] = [];
  for (const s of stems) for (let y = s.from; y <= s.to; y++) shades.push(Math.max(...[-1, 0, 1, 5].map((d) => strip.data[y * strip.w + Math.min(strip.w - 1, s.x + d)])));
  const ink = shades.sort((a, b) => a - b)[Math.floor(shades.length * 0.9)];
  const lengths = stems.map((s) => s.to - s.from).sort((a, b) => a - b);
  const usual = lengths[Math.floor(lengths.length * 0.7)];
  const rows = stems.map((s) => s.from).sort((a, b) => a - b);
  const start = rows[Math.floor(rows.length / 2)];
  // A held note has a stem like the others, but no number over it.
  const held: Stem[] = [];
  // Chord names of the next line can look like stems too. Only believe that where most numbers have a stem of their own.
  const most = stems.length >= Math.max(2, centres(numbers).length * 0.4);
  const between = (x: number): boolean => stems.every((s) => Math.abs(s.c - x) > GAP * 0.6 && Math.abs(s.x - x) > GAP * 0.5) && numbers.every((n) => Math.abs(n.x + n.w / 2 - x) > GAP * 0.6);
  const right = Math.max(...stems.map((s) => s.x)) + GAP * 12;
  if (most) for (let x = Math.max(2, Math.min(...stems.map((s) => s.x)) - GAP * 12); x < Math.min(strip.w - 2, right); x++) {
    if (!between(x)) continue;
    const r = runIn(strip, x, y0, y1);
    if (!r || Math.abs(r.from - start) > GAP * 0.25 || r.to - r.from < usual * 0.72 || r.to - r.from > usual * 1.4) continue;
    const mid = Math.round(r.from + (r.to - r.from) * 0.35);
    if (strip.data[mid * strip.w + Math.max(0, x - 5)] >= DARK || strip.data[mid * strip.w + Math.min(strip.w - 1, x + 5)] >= DARK) continue;
    if (held.length && x - held[held.length - 1].x < GAP * 0.4) continue;
    held.push({ x, ...r });
  }
  return [...stems, ...held.map((s) => ({ ...s, c: null }))].map((s): RhythmHint => {
    const short = s.to - s.from < usual * 0.72;
    const tip = s.to;
    const count = beams(strip, s.x, tip - Math.round(GAP * 1.35), tip + 3, 3, false);
    const dot = dotBeside(strip, s.x, s.from - 2, s.to + Math.round(GAP * 0.45), ink);
    const options = weigh(count, dot, short && count === 0 ? 'half' : null);
    return s.c === null ? { x: s.x, options, held: true } : { x: leftOf(numbers, s.c), options };
  });
}

/** Tabs whose stems start right at the numbers, up or down, crossing the lines. */
export function stemsAt(strip: Strip, shift: number, numbers: readonly FretNumber[]): RhythmHint[] {
  const { w, h, data } = strip;
  const out: RhythmHint[] = [];
  const lineY = (n: FretNumber): number => strip.top + shift + (n.line - 1) * GAP;
  for (const c of centres(numbers)) {
    const own = numbers.filter((n) => Math.abs(n.x + n.w / 2 - c) < GAP * 0.55).map(lineY);
    let best: (Stem & { up: boolean }) | null = null;
    for (const up of [false, true]) {
      const y = up ? Math.min(...own) : Math.max(...own);
      const y0 = Math.max(0, up ? 0 : y + 6);
      const y1 = Math.min(h - 1, up ? y - 6 : h - 1);
      for (let x = Math.round(c) - 5; x <= c + 5; x++) {
        if (x < 6 || x >= w - 6) continue;
        const r = runIn(strip, x, y0, y1);
        if (!r || r.to - r.from < GAP * 1.2 || (up ? y1 - r.to : r.from - y0) > GAP * 0.55) continue;
        if (!best || r.to - r.from > best.to - best.from + 1) best = { x, ...r, up };
      }
    }
    if (!best) continue;
    // Paper on both sides near the number, or it isn't a line. Two lines close together are a half note.
    const y = best.up ? best.to - 4 : best.from + 4;
    const across: number[] = [];
    let inside = false;
    for (let x = Math.round(c) - 9; x <= c + 9; x++) {
      const on = Math.min(data[(y - 1) * w + x] ?? 0, data[y * w + x] ?? 0, data[(y + 1) * w + x] ?? 0) > 60;
      if (on && !inside) across.push(x);
      inside = on;
    }
    if (across.length === 0 || across.length > 2) continue;
    best = { ...centred(strip, best), up: best.up };
    const tip = best.up ? best.from : best.to;
    const side = across.length === 2 ? 0 : best.up ? beams(strip, best.x, tip - 3, tip + Math.round(GAP * 1.35), 3) : beams(strip, best.x, tip - Math.round(GAP * 1.35), tip + 3, 3);
    const dot = dotBeside(strip, best.x, Math.min(...own) - GAP, Math.max(...own) + GAP) || dotBeside(strip, best.x, tip - GAP * 0.45, tip + GAP * 0.45);
    out.push({ x: leftOf(numbers, c), options: weigh(side, dot, across.length === 2 ? 'half' : null) });
  }
  return out;
}

/** How thick the lines of the staff are where nothing else is. On photos they spread, and must not count as beams. */
const widths = new WeakMap<Strip, number>();
export function lineWidth(strip: Strip): number {
  const known = widths.get(strip);
  if (known !== undefined) return known;
  const runs: number[] = [];
  for (let k = 0; k < strip.lines; k++) for (let x = 4; x < strip.w - 4; x += 7) {
    const y = strip.top + k * GAP;
    let n = 0;
    for (let d = -5; d <= 5; d++) if ((strip.data[(y + d) * strip.w + x] ?? 0) > DARK) n++;
    if (n > 0) runs.push(n);
  }
  runs.sort((a, b) => a - b);
  const width = runs[Math.floor(runs.length * 0.3)] ?? 1;
  widths.set(strip, width);
  return width;
}

/** Beams or flags at the far end of a stem: look a few pixels to either side. `crossed`: the lines of the staff pass there. */
function beams(strip: Strip, x: number, y0: number, y1: number, thin: number, crossed = true): number {
  const least = crossed ? Math.max(thin, lineWidth(strip) + 1) : thin;
  let most = 0;
  for (const side of [-1, 1]) {
    const counts = [4, 5, 6].map((d) => strokes(strip, x + side * d, y0, y1, least)).sort((a, b) => a - b);
    most = Math.max(most, counts[1]);
  }
  return Math.min(3, most);
}

/** `ink`: how dark things are printed here. Some sheets have grey stems, and dots just as grey. */
function dotBeside(strip: Strip, x: number, y0: number, y1: number, ink = 255): boolean {
  const { w, h, data } = strip;
  const f = Math.min(1, ink / 235);
  for (let y = Math.max(6, Math.round(y0)); y < Math.min(h - 6, y1 + 2); y++) for (let dx = 4; dx <= GAP * 1.1; dx++) {
    const px = Math.round(x + dx);
    if (px >= w - 6) break;
    if (data[y * w + px] < 150 * f) continue;
    // The foot of a single flag isn't a dot: a dot has paper between itself and the stem.
    if (dx < 8 && data[y * w + Math.max(0, px - 4)] > 110 * f && data[y * w + px - 3] > 110 * f) continue;
    let around = 0;
    let n = 0;
    for (const [a, b] of [[-6, 0], [6, 0], [0, -6], [0, 6], [-4, -4], [4, -4], [-4, 4], [4, 4]]) {
      const v = data[(y + b) * w + px + a] ?? 0;
      if (v > 80 * f) around++;
      n++;
    }
    // Dots are round and solid: the pixels right next to the middle are dark too.
    if ([[-1, 0], [1, 0], [0, -1], [0, 1]].some(([a, b]) => data[(y + b) * w + px + a] < 130 * f)) continue;
    if (n === 8 && around === 0) return true;
  }
  return false;
}

function weigh(count: number, dot: boolean, head: 'solid' | 'half' | 'whole' | null): [number, number][] {
  let base = OPTIONS[count];
  if (count === 0 && head === 'half') base = [[2, 0], [3, 0.8], [1, 1.2], [4, 1.2]];
  // A filled head on a bare stem: a quarter note. Tabs have no heads, so there a half note can look the same.
  if (count === 0 && head === 'solid') base = [[1, 0], [2, 0.7], [1.5, 0.8], [3, 1.1]];
  if (count === 0 && head === 'whole') base = [[4, 0], [3, 0.6], [2, 1], [1, 1.6]];
  if (!dot) return base;
  const plain = base[0][0];
  return [[plain * 1.5, 0], [plain, 0.9], [plain * 2, 1.4]];
}

/** For looking over the reader's shoulder while working on it. */
export let trace: ((t: { strip: Strip; column: number; stem: { x: number; from: number; to: number }; up: boolean; count: number; dot: boolean; hollow: boolean }) => void) | null = null;
export const setTrace = (f: typeof trace): void => void (trace = f);

/** Notes above, tab below: the stems of the notes stand right over the numbers. */
export function stemsFrom(page: Ink, notes: Staff, tab: Strip, numbers: readonly FretNumber[]): RhythmHint[] {
  const strip = cutStrip(page, notes, 6.5, 6.5, tab.lean);
  const { w, h } = strip;
  const out: RhythmHint[] = [];
  const cs = centres(numbers);
  const columns = cs.map((c) => strip.fromPageX(tab.toPage(c, tab.top).x));
  const bottom = strip.top + 4 * GAP;
  // As tall as the staff, and no note head at either end.
  let found = 0;
  const isBarLine = (from: number, to: number, x: number): boolean =>
    Math.abs(from - strip.top) < 5 && (to >= h - 2 || (Math.abs(to - bottom) < 5 && headFill(strip, x - GAP * 0.58, to - 2) < 0.8 && headFill(strip, x + GAP * 0.58, from + 2) < 0.8));
  for (const [i, x] of columns.entries()) {
    const reach = Math.min(GAP * 1.35, i > 0 ? (x - columns[i - 1]) * 0.55 : Infinity, i + 1 < columns.length ? (columns[i + 1] - x) * 0.55 : Infinity);
    let best: Stem | null = null;
    for (let sx = Math.round(x - reach); sx <= x + reach; sx++) {
      if (sx < 1 || sx >= w - 1) continue;
      const r = runIn(strip, sx, 0, h - 1, isBarLine);
      if (r && r.to - r.from >= GAP * 2.2 && (!best || r.to - r.from > best.to - best.from + 1)) best = { x: sx, ...r };
    }
    if (!best) {
      // Only whole notes have no stem.
      out.push({ x: leftOf(numbers, cs[i]), options: weigh(0, false, 'whole') });
      continue;
    }
    found++;
    best = centred(strip, best);
    // An up-stem has its head at the bottom, on the left; a down-stem at the top, on the right.
    const up = headFill(strip, best.x - GAP * 0.58, best.to - 2) >= headFill(strip, best.x + GAP * 0.58, best.from + 2);
    const tip = up ? best.from : best.to;
    const least = Math.max(4, lineWidth(strip) + 1);
    const count = tipStrokes(strip, best.x, tip, up ? 1 : -1, least);
    const base = up ? best.to : best.from;
    const hollow = count === 0 && hollowHead(strip, best.x, base, up);
    const dot = dotBeside(strip, up ? best.x : best.x + GAP * 1.1, base - 9, base + 7);
    trace?.({ strip, column: x, stem: best, up, count, dot, hollow });
    out.push({ x: leftOf(numbers, cs[i]), options: weigh(count, dot, hollow ? 'half' : 'solid') });
  }
  // The notes of a singer over the tab of a guitar: they stand elsewhere, and say nothing about it.
  return found < columns.length * 0.6 && columns.length > 3 ? [] : out;
}

/** How much of an oval the size of a note head is inked. */
function headFill(strip: Strip, cx: number, cy: number): number {
  const { w, h, data } = strip;
  let best = 0;
  for (const oy of [-3, 0, 3]) for (const ox of [-2, 0, 2]) {
    let ink = 0;
    let n = 0;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -8; dx <= 8; dx++) {
      if ((dx / 8) ** 2 + (dy / 6.5) ** 2 > 1) continue;
      const px = Math.round(cx + ox + dx);
      const py = Math.round(cy + oy + dy);
      n++;
      if (px >= 0 && py >= 0 && px < w && py < h && data[py * w + px] > DARK) ink++;
    }
    best = Math.max(best, ink / n);
  }
  return best;
}

/** A patch of paper shut in by ink where the head is: a half or whole note. */
function hollowHead(strip: Strip, x: number, y: number, up: boolean): boolean {
  const { w, h, data } = strip;
  const x0 = Math.round(x + (up ? -GAP * 1.45 : -2));
  const x1 = Math.round(x + (up ? 2 : GAP * 1.45));
  const y0 = Math.round(y - GAP * 0.75);
  const y1 = Math.round(y + GAP * 0.75);
  const W = x1 - x0 + 1;
  const H = y1 - y0 + 1;
  // The hole is small and blurred: call paper what is clearly lighter than the darkest ink here.
  let dark = 0;
  const v = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const px = x0 + i;
    const py = y0 + j;
    v[j * W + i] = px < 0 || py < 0 || px >= w || py >= h ? 0 : data[py * w + px];
    dark = Math.max(dark, v[j * W + i]);
  }
  const paper = dark * 0.62;
  const seen = new Uint8Array(W * H);
  for (let start = 0; start < v.length; start++) {
    if (seen[start] || v[start] >= paper) continue;
    const queue = [start];
    seen[start] = 1;
    let open = false;
    for (let q = 0; q < queue.length; q++) {
      const at = queue[q];
      const i = at % W;
      const j = Math.floor(at / W);
      if (i === 0 || j === 0 || i === W - 1 || j === H - 1) open = true;
      for (const next of [i > 0 ? at - 1 : -1, i < W - 1 ? at + 1 : -1, at - W, at + W]) {
        if (next < 0 || next >= v.length || seen[next] || v[next] >= paper) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    if (!open && queue.length >= 4) return true;
  }
  return false;
}
