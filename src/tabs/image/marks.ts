/** Slides and slurs between two numbers on one line. */
import type { SheetNote } from '../sheet';
import type { FretNumber } from './numbers';
import { GAP, type Strip } from './strip';

const DARK = 90;

export function markTechniques(strip: Strip, shift: number, notes: SheetNote[], numbers: readonly FretNumber[]): void {
  void numbers;
  for (let line = 1; line <= strip.lines; line++) {
    const own = notes.filter((n) => n.line === line).sort((a, b) => a.x - b.x);
    for (let i = 1; i < own.length; i++) {
      const a = own[i - 1];
      const b = own[i];
      const x0 = Math.round(a.x + a.w);
      const x1 = Math.round(b.x);
      if (x1 - x0 < 4 || x1 - x0 > GAP * 14 || a.dead || b.dead || a.fret === b.fret) continue;
      const y = strip.top + shift + (line - 1) * GAP;
      if (a.fret > 0 && b.fret > 0 && slants(strip, x0, x1, y)) b.slide = true;
      else if (arches(strip, a.x + a.w / 2, b.x + b.w / 2, y)) b[b.fret > a.fret ? 'hammer' : 'pull'] = true;
    }
  }
}

/** A straight stroke that crosses the line at an angle, from one number to the other. */
function slants(strip: Strip, x0: number, x1: number, y: number): boolean {
  const { w, h, data } = strip;
  const span = x1 - x0;
  for (const dir of [1, -1]) for (const lift of [0.28, 0.38, 0.5]) {
    let hit = 0;
    let clear = 0;
    let n = 0;
    for (let k = 0; k <= 12; k++) {
      const f = 0.14 + (k / 12) * 0.72;
      const off = dir * (0.5 - f) * 2 * lift * GAP;
      if (Math.abs(off) < 2.6) continue;
      const x = Math.round(x0 + f * span);
      let on = 0;
      let other = 255;
      for (let d = -1; d <= 1; d++) {
        const p = Math.round(y + off) + d;
        const q = Math.round(y - off) + d;
        if (p >= 0 && p < h) on = Math.max(on, data[p * w + x]);
        if (q >= 0 && q < h) other = Math.min(other, data[q * w + x]);
      }
      n++;
      if (on > DARK) hit++;
      if (other < DARK) clear++;
    }
    if (n >= 4 && hit >= n * 0.85 && clear >= n * 0.8) return true;
  }
  return false;
}

/** An arc over (or under) both numbers, highest in the middle. */
function arches(strip: Strip, x0: number, x1: number, y: number): boolean {
  const { w, h, data } = strip;
  const span = x1 - x0;
  if (span < 8) return false;
  for (const dir of [-1, 1]) {
    for (let foot = 0.45; foot <= 1.05; foot += 0.12) for (let rise = 0.12; rise <= 0.9; rise += 0.09) {
      let hit = 0;
      const n = 13;
      let edge = 0;
      for (let k = 0; k < n; k++) {
        const f = 0.1 + (k / (n - 1)) * 0.8;
        const lift = foot + rise * (1 - (2 * f - 1) ** 2) ** 0.75;
        const row = Math.round(y + dir * lift * GAP);
        const x = Math.round(x0 + f * span);
        let on = 0;
        for (let d = -1; d <= 1; d++) if (row + d >= 0 && row + d < h && x >= 0 && x < w) on = Math.max(on, data[(row + d) * w + x]);
        // The curve has to stand free: paper above and below it.
        const out = row + dir * 5;
        const inn = row - dir * 5;
        const free = (out < 0 || out >= h || data[out * w + x] < DARK ? 1 : 0) + (inn < 0 || inn >= h || data[inn * w + x] < DARK ? 1 : 0);
        if (on > DARK) hit++;
        if (free >= 1) edge++;
      }
      // A string line isn't an arc: the middle must be clearly further out than the ends.
      if (hit >= n - 1 && edge >= n * 0.7 && bends(strip, x0, x1, y, dir, foot, rise)) return true;
    }
  }
  return false;
}

/** Rules out straight lines and beams: at the height of the middle there must be no ink above the ends. */
function bends(strip: Strip, x0: number, x1: number, y: number, dir: number, foot: number, rise: number): boolean {
  const { w, h, data } = strip;
  const row = Math.round(y + dir * (foot + rise) * GAP);
  if (rise * GAP < 2.5) return false;
  let ink = 0;
  let n = 0;
  for (const f of [0.02, 0.06, 0.94, 0.98]) {
    const x = Math.round(x0 + f * (x1 - x0));
    if (row < 0 || row >= h || x < 0 || x >= w) continue;
    n++;
    if (data[row * w + x] > DARK) ink++;
  }
  return n > 0 && ink <= n * 0.25;
}
