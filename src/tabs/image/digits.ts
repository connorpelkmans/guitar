/** Single digits outside the lines of a staff: tempo marks and the "3" of a triplet. */
import { sample, type Ink } from './bitmap';
import type { Net } from './net';

export interface Blob {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Height a digit has in the network's window. */
const DIGIT = 11.5;
const SURE = 0.75;

/** Pieces of connected ink in a part of the page. */
export function blobsIn(ink: Ink, y0: number, y1: number, least = 110): Blob[] {
  const { w, data } = ink;
  const h = y1 - y0;
  const seen = new Uint8Array(w * h);
  const out: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || data[start + y0 * w] < least) continue;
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
        if (seen[j] || data[j + y0 * w] < least) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (size > 2) out.push({ x0: b.x0, x1: b.x1 + 1, y0: b.y0 + y0, y1: b.y1 + 1 + y0 });
  }
  return out;
}

/** How likely the network finds each of its classes for ink of this height in the middle of the window. */
function look(ink: Ink, cx: number, cy: number, tall: number, net: Net): Float32Array {
  const scale = tall / DIGIT;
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
  return sum;
}

/** The digit in the middle of the window, or "?" when it isn't clear. */
export function digitAt(ink: Ink, cx: number, cy: number, tall: number, net: Net): string {
  const sum = look(ink, cx, cy, tall, net);
  let best = -1;
  net.classes.forEach((c, k) => {
    if (/\d/.test(c) && (best < 0 || sum[k] > sum[best])) best = k;
  });
  return sum[best] > SURE ? net.classes[best] : '?';
}

/** How likely it is this very digit. */
export function digitIs(ink: Ink, cx: number, cy: number, tall: number, net: Net, digit: string): number {
  return look(ink, cx, cy, tall, net)[net.classes.indexOf(digit)] ?? 0;
}
