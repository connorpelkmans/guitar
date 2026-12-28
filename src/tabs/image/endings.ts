/** First and second endings: a long line above some bars, with a hook at its left end and "1." or "2." under it. */
import type { Ink } from './bitmap';
import type { Net } from './net';
import type { Staff } from './staves';
import { GAP, cutStrip, type Strip } from './strip';

export interface Ending {
  /** From where to where it runs, on the page. */
  x0: number;
  x1: number;
  /** Bit 0 = first time. 0 when the number can't be read. */
  rounds: number;
}

const DARK = 100;
/** Fret numbers are about this tall in a strip, and the network knows them at that size. */
const DIGIT = 11;

/** `staff`: the top one of its system. */
export function endingsAbove(page: Ink, staff: Staff, lean: number, net: Net): Ending[] {
  const strip = cutStrip(page, staff, 7.5, 0, lean);
  const { w, data } = strip;
  const at = (x: number, y: number): number => (x < 0 || x >= w || y < 0 ? 0 : data[y * w + x]);
  const found: (Ending & { y: number })[] = [];
  for (let y = 3; y < strip.top - GAP * 0.6; y++) {
    let from = -1;
    let gap = 0;
    for (let x = 0; x <= w; x++) {
      // Lines wobble by a pixel. Beams, letters and staves are thicker or have company.
      const on = x < w && Math.max(at(x, y - 1), at(x, y), at(x, y + 1)) > DARK && at(x, y - 4) < 70 && at(x, y + 4) < 70;
      if (on) {
        if (from < 0) from = x;
        gap = 0;
        continue;
      }
      // The hook, and the number if it stands close.
      if (from >= 0 && ++gap <= GAP * 0.5 && x < w) continue;
      if (from >= 0 && x - gap - from > GAP * 2.5) {
        const hook = [-3, -2, -1, 0, 1, 2, 3].some((d) => {
          let ink = 0;
          for (let k = 2; k < GAP * 0.65; k++) if (at(from + d, y + k) > DARK) ink++;
          return ink >= GAP * 0.65 - 3;
        });
        // The lines of the staff before are long as well, but never alone.
        const alone = ![...Array(16).keys()].some((d) => {
          let ink = 0;
          for (let k = from; k < x - gap; k += 2) if (Math.max(at(k, y + d + 8), at(k, y - d - 8)) > DARK) ink++;
          return ink * 2 > (x - gap - from) * 0.7;
        });
        if (hook && alone && !found.some((f) => Math.abs(f.y - y) < 4 && Math.abs(strip.fromPageX(f.x0) - from) < GAP)) {
          found.push({ y, x0: strip.toPage(from, y).x, x1: strip.toPage(x - gap, y).x, rounds: numbersUnder(strip, from, y, net) });
        }
      }
      from = -1;
    }
  }
  return found.sort((a, b) => a.x0 - b.x0).map(({ x0, x1, rounds }) => ({ x0, x1, rounds }));
}

/** "1.", "1.2." or "1.-3." right behind the hook. */
function numbersUnder(strip: Strip, left: number, y: number, net: Net): number {
  const { w, data } = strip;
  const right = Math.min(w, left + GAP * 4.5);
  // One line of text: down to the first row of paper. Notes can stand right below.
  const busy = (r: number): boolean => {
    for (let x = Math.round(left + 6); x < right; x++) if (data[r * w + x] > DARK) return true;
    return false;
  };
  const lowest = Math.min(strip.top - 3, y + Math.round(GAP * 1.9));
  let y0 = y + 1;
  // The line itself first.
  while (y0 < y + 6 && busy(y0)) y0++;
  while (y0 < lowest && !busy(y0)) y0++;
  let y1 = y0;
  while (y1 < lowest && busy(y1)) y1++;
  const tall = y1 - y0;
  if (tall < GAP * 0.35 || tall > GAP * 1.5) return 0;
  // Slide along the text: the dots nearly touch the numbers, so there is no telling where one symbol ends.
  const seen: { x: number; n: number; p: number }[] = [];
  for (let x = Math.round(left + 6); x < right; x++) {
    const d = digit(strip, x, (y0 + y1 - 1) / 2, tall, net);
    if (!d) continue;
    const last = seen[seen.length - 1];
    if (!last || x - last.x > tall * 0.5) seen.push({ x, ...d });
    else if (d.p > last.p) Object.assign(last, { x, ...d });
  }
  let rounds = 0;
  seen.forEach(({ x, n }, i) => {
    const before = seen[i - 1];
    // Too far behind the last one: a note, or other words.
    if (before && (x - before.x > tall * 2.6 || n <= before.n)) return;
    // "1.-3." is all of them, "1.3." isn't.
    const middle = Math.round((y0 + y1) / 2);
    let dash = 0;
    if (before) for (let q = Math.round(before.x + tall * 0.4); q < x - tall * 0.4; q++) if (Math.max(data[(middle - 1) * w + q], data[middle * w + q], data[(middle + 1) * w + q]) > DARK) dash++;
    for (let k = before && dash > tall * 0.25 ? before.n + 1 : n; k <= n; k++) rounds |= 1 << (k - 1);
  });
  return rounds;
}

function digit(strip: Strip, cx: number, cy: number, tall: number, net: Net): { n: number; p: number } | null {
  const { w, h, data } = strip;
  const window = new Uint8Array(net.w * net.h);
  let best = { n: 0, p: 0.75 };
  for (const size of [DIGIT - 1, DIGIT + 0.5, DIGIT + 2]) {
    const zoom = tall / size;
    for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
      const x = Math.round(cx + (i + 0.5 - net.w / 2) * zoom);
      const py = cy + (j + 0.5 - net.h / 2) * zoom;
      // Not the line above or a note below.
      const inside = x >= 0 && x < w && Math.abs(py - cy) <= tall / 2 + 0.6;
      window[j * net.w + i] = inside ? data[Math.min(h - 1, Math.max(0, Math.round(py))) * w + x] : 0;
    }
    const p = net.run(window);
    for (let n = 1; n < 9; n++) if (p[n] > best.p) best = { n, p: p[n] };
  }
  return best.n ? best : null;
}
