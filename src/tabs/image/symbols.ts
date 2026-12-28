/** Finds what stands on a staff of notes: heads, rests, sharps and flats, dots, clefs and time signatures. */
import { Spread, type Net } from './net';
import { GAP, lineDark, type Flat } from './strip';

export interface Sym {
  /** One of the classes in tools/glyphs/notes.py. */
  kind: string;
  /** Middle, in pixels of the strip. */
  x: number;
  /** Half line distances down from the top line: 0 = top line, 8 = bottom line. */
  row: number;
  p: number;
}

export const isHead = (kind: string): boolean => kind === 'b' || kind === 'h' || kind === 'w' || kind === 'x' || kind === 'g';
export const isSign = (kind: string): boolean => kind === '#' || kind === 'f' || kind === 'n';
export const isRest = (kind: string): boolean => kind[0] === 'r';
export const isClef = (kind: string): boolean => kind === 'G' || kind === 'F' || kind === 'C' || kind === 'P';

/** How wide the lower half of a small number is, in pixels of the strip. */
function widthAt({ w, h, data }: Flat, x: number, y: number): number {
  const reach = Math.round(GAP * 1.9);
  const cols: number[] = [];
  for (let i = -reach; i <= reach; i++) {
    let most = 0;
    if (x + i >= 0 && x + i < w) for (let j = y + 1; j <= Math.min(h - 1, y + 6); j++) most = Math.max(most, data[j * w + x + i]);
    cols.push(most);
  }
  const enough = Math.max(...cols.slice(reach - 12, reach + 13)) * 0.45;
  let from = reach;
  while (from < reach + 8 && cols[from] <= enough) from++;
  const end = (dir: number): number => {
    let last = from;
    for (let i = from, paper = 0; i >= 0 && i < cols.length && paper < 7; i += dir) {
      if (cols[i] > enough) {
        last = i;
        paper = 0;
      } else paper++;
    }
    return last;
  };
  return end(1) - end(-1) + 1;
}

/** How far above and below the staff notes are looked for, in half line distances. */
const REACH = 14;
/** The same for rests. */
const OUTSIDE = 8;
/** In pixels of the half-size picture. The network wants places four pixels apart. */
const STEP = 4;

/** A strip to look for symbols on. This takes most of the time, so a reader hands these out, and others can do them side by side. */
export interface Look {
  strip: Flat;
  shift: number;
}
export type Reading<T> = Generator<Look[], T, Sym[][]>;

/** Does everything a reading asks for here and now. */
export function atOnce<T>(reading: Reading<T>, net: Net): T {
  let step = reading.next();
  while (!step.done) step = reading.next(step.value.map((l) => findSymbols(l.strip, l.shift, net)));
  return step.value;
}

export function findSymbols(strip: Flat, shift: number, net: Net): Sym[] {
  const { w, h, data } = strip;
  const y0 = strip.top + shift;
  // The network sees everything at half the size of the strip.
  const W = w >> 1;
  const H = h >> 1;
  const half = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = 2 * y * w + 2 * x;
    half[y * W + x] = (data[a] + data[a + 1] + data[a + w] + data[a + w + 1]) >> 2;
  }
  const { w: nw, h: nh, classes } = net;
  const topOf = (row: number): number => Math.round((y0 + 0.5) / 2 - nh / 2) + (row * GAP) / 4;
  // Where the next staff is close, the strip is lower.
  const above = Math.min(REACH, Math.round((y0 * 2) / GAP));
  const below = Math.min(REACH, Math.round(((h - y0) * 2) / GAP) - 8);
  const spread = new Spread(net, half, W, H, topOf(-above - 1), topOf(9 + below));
  const seen = new Map<number, Sym | null>();
  /** The best guess at a place. `x` in pixels of the half-size picture. */
  const best = (x: number, row: number, p: Float32Array): Sym | null => {
    let c = 1;
    for (let k = 2; k < classes.length; k++) if (p[k] > p[c]) c = k;
    return 1 - p[0] > 0.25 ? { kind: classes[c], x: x * 2, row, p: p[c] } : null;
  };
  const look: At = (x, row) => {
    const key = (row + 64) * 65536 + x;
    const known = seen.get(key);
    if (known !== undefined) return known;
    const out = best(x, row, spread.at(x - nw / 2, topOf(row)));
    seen.set(key, out);
    return out;
  };
  const closer: At = (x, row) => best(x, row, spread.once(x - nw / 2, topOf(row)));

  // Is there anything besides the lines? Sums of the ink off the lines make that quick to answer.
  const pale = lineDark(strip, shift);
  const thick = Math.max(2, Math.ceil(GAP * 0.16));
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    const off = Math.abs((((y - y0 + GAP / 2) % GAP) + GAP) % GAP - GAP / 2);
    const line = off <= thick && y > y0 - GAP / 2 && y < y0 + 4.5 * GAP;
    let row = 0;
    for (let x = 0; x < w; x++) {
      if (!line) row += data[y * w + x];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  const ink = (x: number, row: number): number => {
    const cy = Math.round(y0 + (row * GAP) / 2);
    const x0 = Math.max(0, x - 8);
    const x1 = Math.min(w, x + 8);
    const a = Math.max(0, cy - 8);
    const b = Math.min(h, cy + 9);
    if (x1 <= x0 || b <= a) return 0;
    const v = sums[b * (w + 1) + x1] - sums[a * (w + 1) + x1] - sums[b * (w + 1) + x0] + sums[a * (w + 1) + x0];
    return v / (16 * 11);
  };
  /** Notes outside the staff stand on or between short lines of their own. */
  const ledgers = (x: number, row: number): boolean => {
    const dir = row > 8 ? 2 : -2;
    for (let r = row > 8 ? 10 : -2; row > 8 ? r <= row : r >= row; r += dir) {
      const y = Math.round(y0 + (r * GAP) / 2);
      let best = 0;
      for (let d = -2; d <= 2; d++) {
        if (y + d < 0 || y + d >= h) continue;
        let sum = 0;
        for (let k = -9; k <= 9; k += 2) sum += Math.min(200, data[(y + d) * w + Math.min(w - 1, Math.max(0, x + k))]);
        best = Math.max(best, sum / 10);
      }
      if (best < Math.min(90, pale * 0.6)) return false;
    }
    return true;
  };

  const hits: Sym[] = [];
  const scan = (x: number, row: number): void => {
    const s = look(x, row);
    if (s) hits.push(s);
  };
  for (let x = STEP; x < W; x += STEP) for (let row = -above; row <= 8 + below; row++) {
    if (ink(2 * x, row) < 9) continue;
    if ((row < -1 || row > 9) && !ledgers(2 * x, row)) {
      // Rests of a second voice can also be outside, and have no such lines.
      const s = row >= -OUTSIDE && row <= 8 + OUTSIDE ? look(x, row) : null;
      if (s && s.p > 0.9 && (s.kind === 'r4' || s.kind === 'r8' || s.kind === 'r16')) hits.push(s);
      continue;
    }
    scan(x, row);
  }
  let found = settle(hits, look, closer);
  // Clefs with an 8 or 15 above or below. That number can be anywhere around the end of the clef.
  for (const clef of found.filter((s) => isClef(s.kind))) {
    const more: Sym[] = [];
    for (let x = 2 * Math.round(clef.x / 4) - 10; x <= clef.x / 2 + 12; x += 2) for (let row = Math.max(-above, -9); row <= Math.min(17, 8 + below); row++) {
      if (row > -4 && row < 9 && clef.kind === 'G') continue;
      if (ink(2 * x, row) < 9) continue;
      const p = spread.at(x - nw / 2, topOf(row));
      const sure = p[classes.indexOf('o8')] + p[classes.indexOf('o15')];
      if (sure > 0.25) more.push({ kind: 'o8', x: 2 * x, row, p: sure });
    }
    // Above there can also be the number of the staff before.
    for (const own of [more.filter((s) => s.row < clef.row), more.filter((s) => s.row > clef.row)]) {
      const top = own.sort((a, b) => b.p - a.p)[0];
      if (!top || top.p < (own.length < 2 ? 0.75 : 0.5)) continue;
      found = found.filter((s) => (s.kind !== 'o8' && s.kind !== 'o15') || Math.abs(s.x - top.x) > GAP * 2 || Math.abs(s.row - top.row) > 4);
      // So small, an 8 and a 15 look much alike, but one is a lot wider.
      found.push({ ...top, kind: widthAt(strip, top.x, Math.round(y0 + (top.row * GAP) / 2)) > GAP * 0.9 ? 'o15' : 'o8' });
    }
  }
  // Signs and dots of notes far outside have no lines of their own: look beside those notes.
  const beside: Sym[] = [];
  for (const head of found.filter((s) => isHead(s.kind) && (s.row < -1 || s.row > 9))) {
    const cx = 4 * Math.round(head.x / 8);
    for (let x = cx - 28; x <= cx + 20; x += STEP) for (const row of [head.row - 1, head.row, head.row + 1]) {
      if (Math.abs(x - cx) < 7 || ink(2 * x, row) < 6) continue;
      const s = look(x, row);
      if (s && ((isSign(s.kind) && x < cx) || (s.kind === '.' && x > cx))) beside.push(s);
    }
  }
  // Some programs put the dot of a note right on a line, where it hardly sticks out.
  for (const head of found.filter((s) => isHead(s.kind) && s.row >= 0 && s.row <= 8 && s.row % 2 === 0)) {
    const cx = 2 * Math.round(head.x / 4);
    for (let x = cx + 6; x <= cx + 14; x += 2) {
      const s = look(x, head.row);
      if (s && s.kind === '.' && s.p > 0.9) beside.push(s);
    }
  }
  found.push(...settle(beside, look, closer).filter((s) => !found.some((o) => Math.abs(o.x - s.x) < GAP * 0.6 && Math.abs(o.row - s.row) < 2)));
  return found.sort((a, b) => a.x - b.x || a.row - b.row);
}

type At = (x: number, row: number) => Sym | null;

/** Several looks at the same thing become one, placed in the middle of them. */
function settle(hits: Sym[], look: At, closer: At): Sym[] {
  // Looks between those of the first round, where something is.
  const more: Sym[] = [];
  for (const s of hits) for (const d of [-STEP / 2, STEP / 2]) {
    const m = look(Math.max(0, s.x / 2 + d), s.row);
    if (m) more.push(m);
  }
  const all = [...hits, ...more];
  const groups = new Map<Sym, number>();
  for (const s of all) {
    // How much agrees with this one close by.
    let sum = 0;
    for (const o of all) if (o.kind === s.kind && o.row === s.row && Math.abs(o.x - s.x) <= 8) sum += o.p;
    groups.set(s, sum);
  }
  const out: Sym[] = [];
  for (const [s] of [...groups].sort((a, b) => b[1] - a[1])) {
    if (out.some((o) => Math.abs(o.x - s.x) < GAP * (o.kind === '.' || s.kind === '.' || o.kind === ':' ? 0.5 : 0.72) && Math.abs(o.row - s.row) < 2)) continue;
    const near = all.filter((o) => o.kind === s.kind && o.row === s.row && Math.abs(o.x - s.x) <= 8);
    // Pale or half covered things can be clear from one place and not from the next. Have a closer look.
    if (isHead(s.kind) && near.every((o) => o.p < 0.8)) for (const d of [-3, -1, 1, 3]) {
      const m = closer(Math.max(0, Math.round(s.x / 2) + d), s.row);
      if (m && m.kind === s.kind) near.push(m);
    }
    const weight = near.reduce((a, o) => a + o.p, 0);
    const p = Math.max(...near.map((o) => o.p));
    if (near.length < 2 || p < 0.5) continue;
    out.push({ kind: s.kind, row: s.row, x: near.reduce((a, o) => a + o.x * o.p, 0) / weight, p });
  }
  return out;
}
