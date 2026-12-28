/** Bar lines and repeat signs of any staff. */
import { lineWidth } from './stems';
import { GAP, lineDark, type Strip } from './strip';

export interface BarLine {
  x: number;
  /** Repeat dots on the right (start) or left (end). */
  start: boolean;
  end: boolean;
  /** Thin + thick, or two lines. */
  double: boolean;
  /** The middles of its strokes, when there are several. Digits right next to a line can look like one. */
  strokes?: number[];
}

/** Columns that are inked all the way from the top line to the bottom one. */
export function findBarLines(strip: Strip, shift: number): BarLine[] {
  const { w, data } = strip;
  const y0 = strip.top + shift;
  const y1 = y0 + (strip.lines - 1) * GAP;
  const full: { x: number; to: number }[] = [];
  const cover = new Float32Array(w);
  // Some sheets print their lines in grey, and a thin grey line between two pixels is half as dark again.
  const grey = Math.min(80, lineDark(strip, shift) * 0.45);
  const inkAt = (x: number, y: number): number => Math.max(data[y * w + x], x > 0 ? data[y * w + x - 1] : 0, x < w - 1 ? data[y * w + x + 1] : 0);
  for (let x = 0; x < w; x++) {
    let good = 0;
    for (let y = y0 + 1; y < y1; y++) {
      const v = inkAt(x, y);
      if (v > 80 || (v > grey && x > 6 && x < w - 7 && Math.min(data[y * w + x - 6], data[y * w + x + 6]) < v * 0.5)) good++;
      // Where it crosses a line of the staff there is ink on both sides.
      else if (v > grey && (y - y0 + 2) % GAP < 5) good++;
    }
    cover[x] = good / (y1 - y0 - 1);
  }
  for (let x = 0; x < w; x++) {
    if (cover[x] < 0.93) continue;
    const last = full[full.length - 1];
    if (last && x - last.to <= 1) last.to = x;
    else full.push({ x, to: x });
  }
  const groups: { x: number; to: number; n: number; strokes: number[] }[] = [];
  for (const f of full) {
    const last = groups[groups.length - 1];
    if (last && f.x - last.to < GAP * 0.8) {
      last.to = f.to;
      last.n++;
      last.strokes.push((f.x + f.to) / 2);
    } else groups.push({ ...f, n: 1, strokes: [(f.x + f.to) / 2] });
  }
  const thick = lineWidth(strip);
  const dot = (x: number): boolean => {
    // Two dots, a space or two apart, each with paper around it.
    const at = (y: number): boolean => {
      let ink = 0;
      let n = 0;
      let around = 0;
      let m = 0;
      for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
        const px = Math.round(x + dx);
        const py = Math.round(y + dy);
        if (px < 0 || px >= w) continue;
        const v = data[py * w + px];
        const r = Math.hypot(dx, dy);
        if (r < 2) {
          ink += v;
          n++;
        } else if (r > 4 && r < 5.6 && Math.abs(dy) < 5) {
          around += v;
          m++;
        }
      }
      // Round: not as tall as a stem, and where it stands on a line, clearly taller than that.
      const onLine = Math.abs(((y - y0 + GAP / 2) % GAP) - GAP / 2) < 2;
      const column = (px: number): number => {
        let run = 0;
        for (const dir of [-1, 1]) for (let py = Math.round(y) + (dir > 0 ? 1 : 0); Math.abs(py - y) < 7 && data[py * w + px] > 110; py += dir) run++;
        return run;
      };
      const height = Math.max(...[-1, 0, 1].map((dx) => column(Math.round(x) + dx)));
      return ink / n > 130 && around / m < 70 && height >= (onLine ? Math.max(5, thick + 2) : 3) && height <= 10;
    };
    const mid = (y0 + y1) / 2;
    return [1, 0.5, 1.5].some((d) => at(mid - d * GAP) && at(mid + d * GAP));
  };
  const near = (from: number, dir: number): boolean => {
    for (let d = 3; d < GAP * 1.1; d++) if (dot(from + dir * d)) return true;
    return false;
  };
  return groups.map((g) => {
    // Repeat signs have a thick line or two lines. Numbers of a chord right behind a plain one can look like dots.
    const double = g.n > 1 || g.to - g.x > 5;
    return { x: (g.x + g.to) / 2, start: double && near(g.to, 1), end: double && near(g.x, -1), double, ...(g.n > 1 ? { strokes: g.strokes } : {}) };
  });
}
