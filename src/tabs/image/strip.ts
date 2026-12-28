/** Cuts one staff out of the page and lays it flat: straight lines, always the same distance apart. */
import { blur, sample, type Ink } from './bitmap';
import { lineAt, type Staff } from './staves';

/** Pixels between lines in a strip. */
export const GAP = 16;

/** The picture of a strip alone, which can be handed to another thread. */
export interface Flat extends Ink {
  /** Row of the top line. */
  top: number;
  lines: number;
}
export interface Strip extends Flat {
  /** Page position of a strip pixel. */
  toPage(x: number, y: number): { x: number; y: number };
  /** Page pixels per strip pixel. */
  scale: number;
  /** How far upright strokes drift sideways, in pixels for each pixel down. */
  lean: number;
  /** Strip column for a page column. */
  fromPageX(x: number): number;
}

/** `above` and `below`: how much to keep outside the lines, counted in line distances. `lean`: from `leanIn`. */
export function cutStrip(page: Ink, staff: Staff, above: number, below: number, lean = 0): Strip {
  const gap = [...staff.gap].sort((a, b) => a - b)[Math.floor(staff.gap.length / 2)];
  const scale = gap / GAP;
  const margin = gap * 2.5;
  const left = Math.max(0, staff.x0 - margin);
  const right = Math.min(page.w, staff.x1 + margin);
  const w = Math.max(1, Math.round((right - left) / scale));
  const top = Math.round(above * GAP);
  const h = top + Math.round((staff.lines - 1 + below) * GAP) + 1;
  const src = scale > 1.45 ? blur(page, Math.round((scale - 1) / 2 + 0.2)) : page;
  const data = new Uint8Array(w * h);
  const middle = top + ((staff.lines - 1) * GAP) / 2;
  const toPage = (x: number, y: number): { x: number; y: number } => {
    const px = left + (x + 0.5 + lean * (y - middle)) * scale - 0.5;
    const line = lineAt(staff, px);
    return { x: px, y: line.top + ((y - top) * line.gap) / GAP };
  };
  for (let x = 0; x < w; x++) {
    const px = left + (x + 0.5) * scale - 0.5;
    const line = lineAt(staff, px);
    // The lines are read off right where the pixel is, so they stay level when the strokes are set upright.
    for (let y = 0; y < h; y++) {
      const drift = lean * (y - middle) * scale;
      const own = drift === 0 ? line : lineAt(staff, px + drift);
      data[y * w + x] = sample(src, px + drift, own.top + ((y - top) * own.gap) / GAP);
    }
  }
  return { w, h, data, top, lines: staff.lines, toPage, scale, lean, fromPageX: (x) => (x + 0.5 - left) / scale - 0.5 };
}

/** How dark the lines of the staff are, going by the darkest pixel across each. */
export function lineDark(strip: Flat, shift = 0): number {
  const all: number[] = [];
  for (let k = 0; k < strip.lines; k++) for (let x = 4; x < strip.w - 4; x += 9) {
    const y = strip.top + shift + k * GAP;
    all.push(Math.max(strip.data[(y - 1) * strip.w + x], strip.data[y * strip.w + x], strip.data[(y + 1) * strip.w + x]));
  }
  return all.sort((a, b) => a - b)[all.length >> 1] ?? 255;
}

/** Which way do bar lines and stems lean here? Photos taken at an angle tilt them, also after the lines are level. */
export function leanIn(page: Ink, staff: Staff): number {
  const strip = cutStrip(page, staff, 0.5, 0.5);
  const { w, data, top } = strip;
  const middle = top + ((strip.lines - 1) * GAP) / 2;
  const rows: number[] = [];
  for (let k = 0; k < strip.lines - 1; k++) for (const d of [4, 6, 8, 10, 12]) rows.push(top + k * GAP + d);
  // Bar lines are often as pale as the lines of the staff, and lie between two pixels.
  const full = Math.max(40, Math.min(120, lineDark(strip)));
  let level = 0;
  let best = { lean: 0, score: 0 };
  for (let s = 0; s <= 24; s++) {
    // 0, 0.005, -0.005, 0.01, …
    const lean = ((s + 1) >> 1) * (s % 2 ? 1 : -1) * 0.007;
    const shifts = rows.map((y) => Math.round(lean * (y - middle)));
    let score = 0;
    for (let x = 8; x < w - 8; x++) {
      let n = 0;
      for (let r = 0; r < rows.length; r++) {
        const at = rows[r] * w + x + shifts[r];
        n += Math.min(full, data[at] + data[at + 1]);
      }
      score += (n / rows.length / full) ** 6;
    }
    if (s === 0) level = score;
    if (score > best.score) best = { lean, score };
  }
  return best.score > level * 1.06 ? best.lean : 0;
}

/** The strip's lines can still be half a pixel off. Where are they really, on average? */
export function nudge(strip: Strip): number {
  let best = 0;
  let top = -1;
  for (let d = -3; d <= 3; d++) {
    let sum = 0;
    for (let k = 0; k < strip.lines; k++) {
      const y = strip.top + k * GAP + d;
      if (y < 0 || y >= strip.h) continue;
      for (let x = 0; x < strip.w; x++) sum += Math.min(120, strip.data[y * strip.w + x]);
    }
    sum *= 1 - Math.abs(d) * 0.02;
    if (sum > top) {
      top = sum;
      best = d;
    }
  }
  return best;
}
