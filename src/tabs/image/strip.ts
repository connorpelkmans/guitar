/** Cuts one staff out of the page and lays it flat: straight lines, always the same distance apart. */
import { blur, sample, type Ink } from './bitmap';
import { lineAt, type Staff } from './staves';

/** Pixels between lines in a strip. */
export const GAP = 16;

export interface Strip extends Ink {
  /** Row of the top line. */
  top: number;
  lines: number;
  /** Page position of a strip pixel. */
  toPage(x: number, y: number): { x: number; y: number };
  /** Page pixels per strip pixel. */
  scale: number;
  /** Strip column for a page column. */
  fromPageX(x: number): number;
}

/** `above` and `below`: how much to keep outside the lines, counted in line distances. */
export function cutStrip(page: Ink, staff: Staff, above: number, below: number): Strip {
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
  const toPage = (x: number, y: number): { x: number; y: number } => {
    const px = left + (x + 0.5) * scale - 0.5;
    const line = lineAt(staff, px);
    return { x: px, y: line.top + ((y - top) * line.gap) / GAP };
  };
  for (let x = 0; x < w; x++) {
    const px = left + (x + 0.5) * scale - 0.5;
    const line = lineAt(staff, px);
    for (let y = 0; y < h; y++) data[y * w + x] = sample(src, px, line.top + ((y - top) * line.gap) / GAP);
  }
  return { w, h, data, top, lines: staff.lines, toPage, scale, fromPageX: (x) => (x + 0.5 - left) / scale - 0.5 };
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
