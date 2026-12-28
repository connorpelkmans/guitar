/** Finds "= 120" above the music: the one piece of text on a printed sheet that says how fast it goes. */
import { sample, type Ink } from './bitmap';
import type { Net } from './net';

interface Blob {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Height a digit has in the network's window. */
const DIGIT = 11.5;
const SURE = 0.75;

/** Pieces of connected ink in a part of the page. */
function blobsIn(ink: Ink, y0: number, y1: number): Blob[] {
  const { w, data } = ink;
  const h = y1 - y0;
  const seen = new Uint8Array(w * h);
  const out: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || data[start + y0 * w] < 110) continue;
    const b: Blob = { x0: w, y0: h, x1: 0, y1: 0 };
    let size = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      size++;
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y);
      b.y1 = Math.max(b.y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || data[j + y0 * w] < 110) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (size > 2) out.push({ x0: b.x0, x1: b.x1 + 1, y0: b.y0 + y0, y1: b.y1 + 1 + y0 });
  }
  return out;
}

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
      for (let k = 0; k < n; k++) digits += read(ink, d.x0 + (wide(d) * (k + 0.5)) / n, (d.y0 + d.y1) / 2, tall / DIGIT, net);
    }
    const value = /^\d{2,3}$/.test(digits) ? Number(digits) : 0;
    if (value < 30 || value > 300) continue;
    // A dot in front of the "=" belongs to a dotted quarter.
    const dotted = blobs.some((o) => o.x1 <= a.x0 && a.x0 - o.x1 < w * 0.9 && wide(o) < tall * 0.33 && high(o) < tall * 0.33 && wide(o) > tall * 0.08 && Math.abs(wide(o) - high(o)) <= 2 && o.y0 > mid - tall * 0.35 && o.y1 < mid + tall);
    return Math.round(dotted ? value * 1.5 : value);
  }
  return undefined;
}

function read(ink: Ink, cx: number, cy: number, scale: number, net: Net): string {
  const window = new Uint8Array(net.w * net.h);
  const sum = new Float32Array(net.classes.length);
  const tries = [-1, 0, 1];
  for (const dx of tries) {
    for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
      // The neighbours of a digit would only confuse.
      const off = (i + 0.5 - net.w / 2) * scale;
      window[j * net.w + i] = Math.abs(off) > scale * 5.4 ? 0 : sample(ink, cx + off + dx * scale * 0.7, cy + (j + 0.5 - net.h / 2) * scale);
    }
    net.run(window).forEach((p, k) => (sum[k] += p / tries.length));
  }
  let best = -1;
  net.classes.forEach((c, k) => {
    if (/\d/.test(c) && (best < 0 || sum[k] > sum[best])) best = k;
  });
  return sum[best] > SURE ? net.classes[best] : '?';
}
