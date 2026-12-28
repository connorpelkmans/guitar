/** Finds "= 120" above the music: the one piece of text on a printed sheet that says how fast it goes. */
import type { Ink } from './bitmap';
import { blobsIn, digitAt, type Blob } from './digits';
import type { Net } from './net';

/** `y1`: where the first line of music begins. `gap`: distance between its lines. In quarter notes per minute. */
export function findTempo(ink: Ink, y1: number, gap: number, net: Net): number | undefined {
  const bottom = Math.min(ink.h, Math.round(y1 + gap));
  const top = Math.max(0, Math.round(y1 - gap * 24));
  if (bottom - top < 8) return undefined;
  const blobs = blobsIn(ink, top, bottom).filter((b) => b.x1 - b.x0 < gap * 5 && b.y1 - b.y0 < gap * 5);
  const wide = (b: Blob): number => b.x1 - b.x0;
  const high = (b: Blob): number => b.y1 - b.y0;
  for (const a of blobs) {
    // Two flat strokes of the same length, one above the other.
    if (wide(a) < gap * 0.3 || wide(a) > gap * 1.8 || high(a) > wide(a) * 0.4) continue;
    const b = blobs.find((o) => o.y0 > a.y0 && o.y0 - a.y0 < wide(a) && o.y0 >= a.y1 && Math.abs(o.x0 - a.x0) <= wide(a) * 0.2 && Math.abs(o.x1 - a.x1) <= wide(a) * 0.2 && high(o) <= wide(o) * 0.4);
    if (!b) continue;
    const mid = (a.y0 + b.y1) / 2;
    const w = wide(a);
    const behind = blobs.filter((o) => o.x0 > a.x1 - 1 && o.x0 - a.x1 < w * 6 && Math.abs((o.y0 + o.y1) / 2 - mid) < w * 0.6 && high(o) > w * 0.8 && high(o) < w * 2.6).sort((p, q) => p.x0 - q.x0);
    if (behind.length === 0 || behind[0].x0 - a.x1 > w * 1.6) continue;
    const tall = high(behind[0]);
    let digits = '';
    let last = behind[0].x0;
    for (const d of behind) {
      if (d.x0 - last > tall * 0.45 || Math.abs(high(d) - tall) > tall * 0.2) break;
      last = d.x1;
      const n = Math.max(1, Math.round(wide(d) / (tall * 0.72)));
      for (let k = 0; k < n; k++) digits += digitAt(ink, d.x0 + (wide(d) * (k + 0.5)) / n, (d.y0 + d.y1) / 2, tall, net);
    }
    const value = /^\d{2,3}$/.test(digits) ? Number(digits) : 0;
    if (value < 30 || value > 300) continue;
    // A dot in front of the "=" belongs to a dotted quarter.
    const dotted = blobs.some((o) => o.x1 <= a.x0 && a.x0 - o.x1 < w * 0.9 && wide(o) < tall * 0.33 && high(o) < tall * 0.33 && wide(o) > tall * 0.08 && Math.abs(wide(o) - high(o)) <= 2 && o.y0 > mid - tall * 0.35 && o.y1 < mid + tall);
    return Math.round(dotted ? value * 1.5 : value);
  }
  return undefined;
}
