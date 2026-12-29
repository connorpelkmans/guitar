/** Slides and slurs between two numbers on one line. */
import type { SheetNote } from '../sheet';
import { GAP, type Strip } from './strip';

/** The strip without the lines of the staff. A slur often runs along one of them, and a line alone isn't a slur. */
interface Bare {
  w: number;
  h: number;
  data: Uint8Array;
  /** Rows where a line is: nothing can be told there. */
  blind: boolean[];
}

const DARK = 80;

function withoutLines(strip: Strip): Bare {
  const { w, h, data } = strip;
  const usual: number[] = [];
  for (let y = 0; y < h; y++) {
    const row: number[] = [];
    for (let x = 3; x < w; x += 5) row.push(data[y * w + x]);
    usual.push(row.sort((a, b) => a - b)[row.length >> 1] ?? 0);
  }
  const line = usual.map((v, y) => Math.max(v, usual[y - 1] ?? 0, usual[y + 1] ?? 0));
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = Math.max(0, data[y * w + x] - line[y]);
  return { w, h, data: out, blind: line.map((v) => v > 110) };
}

export function markTechniques(strip: Strip, shift: number, notes: SheetNote[]): void {
  const bare = withoutLines(strip);
  for (let line = 1; line <= strip.lines; line++) {
    const own = notes.filter((n) => n.line === line).sort((a, b) => a.x - b.x);
    const y = strip.top + shift + (line - 1) * GAP;
    const middle = (n: SheetNote): number => n.x + n.w / 2;
    const link = (a: SheetNote, b: SheetNote): void => void (b[b.fret > a.fret ? 'hammer' : 'pull'] = true);
    const joined = new Set<SheetNote>();
    // One slur over several numbers: only the first of them is picked.
    for (let i = 0; i + 2 < own.length; i++) for (let j = Math.min(own.length - 1, i + 5); j >= i + 2; j--) {
      const part = own.slice(i, j + 1);
      if (part.some((n, k) => n.dead || (k > 0 && n.fret === part[k - 1].fret)) || middle(part[j - i]) - middle(part[0]) > GAP * 16) continue;
      if (!arches(bare, middle(part[0]), middle(part[j - i]), y, true)) continue;
      part.slice(1).forEach((n, k) => {
        link(part[k], n);
        joined.add(n);
      });
      i = j - 1;
      break;
    }
    for (let i = 1; i < own.length; i++) {
      const a = own[i - 1];
      const b = own[i];
      const x0 = Math.round(a.x + a.w);
      const x1 = Math.round(b.x);
      if (joined.has(b) || x1 - x0 < 4 || x1 - x0 > GAP * 14 || a.dead || b.dead || a.fret === b.fret) continue;
      if (a.fret > 0 && b.fret > 0 && slants(bare, x0, x1, y)) b.slide = true;
      else if (arches(bare, middle(a), middle(b), y)) link(a, b);
    }
  }
}

/** A straight stroke that crosses the line at an angle, from one number to the other. */
function slants(bare: Bare, x0: number, x1: number, y: number): boolean {
  const { w, h, data, blind } = bare;
  const span = x1 - x0;
  for (const dir of [1, -1]) for (const lift of [0.28, 0.38, 0.5]) {
    let hit = 0;
    let clear = 0;
    let n = 0;
    for (let k = 0; k <= 12; k++) {
      const f = 0.14 + (k / 12) * 0.72;
      const off = dir * (0.5 - f) * 2 * lift * GAP;
      if (Math.abs(off) < 2 || blind[Math.round(y + off)]) continue;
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
  // On small sheets it hardly leaves the line: look at which side it comes out on, left and right.
  const side = (from: number, to: number, dir: number): number => {
    let columns = 0;
    for (let x = Math.round(x0 + from * span); x <= Math.round(x0 + to * span); x++) {
      let ink = 0;
      for (let d = 3; d <= 5; d++) if (!blind[y + dir * d]) ink = Math.max(ink, data[(y + dir * d) * w + x]);
      if (ink > DARK * 0.7) columns++;
    }
    return columns;
  };
  for (const dir of [1, -1]) if (side(0.1, 0.4, dir) >= 2 && side(0.6, 0.9, -dir) >= 2 && side(0.1, 0.4, -dir) === 0 && side(0.6, 0.9, dir) === 0) return true;
  return false;
}

/** An arc over (or under) the numbers, highest in the middle. With `whole`, its middle must be in plain sight: two short ones look alike at the ends. */
function arches(bare: Bare, x0: number, x1: number, y: number, whole = false): boolean {
  const { w, h, data, blind } = bare;
  const span = x1 - x0;
  if (span < 8) return false;
  const n = 13;
  for (const dir of [-1, 1]) {
    for (let foot = 0.45; foot <= 1.05; foot += 0.12) for (let rise = 0.12; rise <= 0.9; rise += 0.09) {
      let hit = 0;
      let edge = 0;
      let top = 0;
      const told = [0, 0];
      for (let k = 0; k < n; k++) {
        const f = 0.1 + (k / (n - 1)) * 0.8;
        const lift = foot + rise * (1 - (2 * f - 1) ** 2) ** 0.75;
        const row = Math.round(y + dir * lift * GAP);
        const x = Math.round(x0 + f * span);
        let on = 0;
        for (let d = -1; d <= 1; d++) if (row + d >= 0 && row + d < h && x >= 0 && x < w) on = Math.max(on, data[(row + d) * w + x]);
        // Slurs get thin towards their ends.
        const inked = on > (k < 2 || k > n - 3 ? DARK / 2 : DARK);
        if (!inked && (blind[row] || blind[row - dir])) continue;
        told[k < n / 2 ? 0 : 1]++;
        if (inked && k > 3 && k < n - 4) top++;
        // The curve has to stand free: paper above and below it.
        const out = row + dir * 5;
        const inn = row - dir * 5;
        const free = (out < 0 || out >= h || data[out * w + x] < DARK ? 1 : 0) + (inn < 0 || inn >= h || data[inn * w + x] < DARK ? 1 : 0);
        if (inked) hit++;
        if (free >= 1) edge++;
      }
      const all = told[0] + told[1];
      if (Math.min(...told) >= 2 && (!whole || top >= 3) && hit >= all - (all > 8 ? 1 : 0) && edge >= all * 0.7 && bends(bare, x0, x1, y, dir, foot, rise)) return true;
    }
  }
  return false;
}

/** Rules out straight lines and beams: at the height of the middle there must be no ink above the ends. */
function bends(bare: Bare, x0: number, x1: number, y: number, dir: number, foot: number, rise: number): boolean {
  const { w, h, data } = bare;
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
