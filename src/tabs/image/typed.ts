/** Pictures of typed tabs: every character has the same width, so read them one by one back into text. */
import { blur, sample, type Ink } from './bitmap';
import type { Net } from './net';
import { lineAt, type Staff } from './staves';

/** Width of a character in the network's window. */
const CELL = 12;
const TAB_CHARS = new Set([...'0123456789-|hpbrstvxXoOHPBS~/\\()<>[]{}:*=^.eEAaDdGgCcFf# ,_+tTMmLlinugfw"\'']);

export interface TypedPage {
  rows: string[];
  /** How sure each character is, 0..1. */
  sure: Float32Array[];
  /** Middle of a character on the page. */
  at(row: number, column: number): { x: number; y: number };
  cell: { w: number; h: number };
}

/** Character width and where the grid starts, from the rhythm of the dashes. Null when the lines are solid. */
export function gridOf(page: Ink, staff: Staff): { cell: number; origin: number; strength: number } | null {
  const gap = staff.gap[Math.floor(staff.gap.length / 2)];
  const n = Math.max(0, Math.min(page.w, staff.x1) - staff.x0);
  if (n < gap * 3) return null;
  const rows: Float32Array[] = [];
  for (let k = 0; k < staff.lines; k++) {
    const row = new Float32Array(n);
    let mean = 0;
    for (let i = 0; i < n; i++) {
      const line = lineAt(staff, staff.x0 + i);
      const y = Math.round(line.top + k * line.gap);
      let v = 0;
      for (let d = -1; d <= 1; d++) if (y + d >= 0 && y + d < page.h) v = Math.max(v, page.data[(y + d) * page.w + staff.x0 + i]);
      row[i] = v;
      mean += v / n;
    }
    for (let i = 0; i < n; i++) row[i] -= mean;
    rows.push(row);
  }
  const power = (cell: number): { p: number; phase: number } => {
    let p = 0;
    let re = 0;
    let im = 0;
    for (const row of rows) {
      let a = 0;
      let b = 0;
      let total = 1;
      for (let i = 0; i < n; i++) {
        const w = (2 * Math.PI * i) / cell;
        a += row[i] * Math.cos(w);
        b += row[i] * Math.sin(w);
        total += Math.abs(row[i]);
      }
      p += (a * a + b * b) / (total * total);
      re += a / total;
      im += b / total;
    }
    return { p: p / rows.length, phase: Math.atan2(im, re) };
  };
  let best = { cell: 0, p: 0, phase: 0 };
  for (let cell = gap / 3.4; cell <= gap / 1.5; cell *= 1 + Math.min(0.01, 0.25 * (gap / 2 / n))) {
    const { p, phase } = power(cell);
    if (p > best.p) best = { cell, p, phase };
  }
  for (let f = 0.995; f <= 1.005; f += 0.0002) {
    const { p, phase } = power(best.cell * f);
    if (p > best.p) best = { cell: best.cell * f, p, phase };
  }
  if (best.p < 0.05) return null;
  // The signal is strongest in the middle of a dash.
  const origin = staff.x0 + ((best.phase / (2 * Math.PI)) * best.cell + best.cell) % best.cell;
  return { cell: best.cell, origin: origin - Math.floor(origin / best.cell) * best.cell, strength: best.p };
}

export function readTyped(page: Ink, staves: Staff[], net: Net): TypedPage {
  const grids = staves.map((s) => gridOf(page, s));
  const known = grids.filter((g) => g !== null).sort((a, b) => b.strength - a.strength);
  const middle = [...known].sort((a, b) => a.cell - b.cell)[Math.floor(known.length / 2)];
  const rows: { y: (x: number) => number; origin: number; cell: number; tab: boolean; h: number }[] = [];
  let end = 0;
  staves.forEach((staff, i) => {
    const own = grids[i];
    const grid = own && Math.abs(own.cell / middle.cell - 1) < 0.02 ? own : middle;
    const mid = lineAt(staff, (staff.x0 + staff.x1) / 2);
    const above = Math.max(0, Math.floor((mid.top - end) / mid.gap - 0.35));
    const after = i === staves.length - 1 ? Math.max(0, Math.floor((page.h - mid.top) / mid.gap - staff.lines + 0.4)) : 0;
    for (let k = -Math.min(above, 60); k < staff.lines + Math.min(after, 60); k++) {
      rows.push({ y: (x) => { const l = lineAt(staff, x); return l.top + k * l.gap; }, origin: grid.origin, cell: grid.cell, tab: k >= 0 && k < staff.lines, h: mid.gap });
    }
    end = mid.top + (staff.lines - 1) * mid.gap + mid.gap * 0.5;
  });
  const scale = middle.cell / CELL;
  const src = scale > 1.45 ? blur(page, Math.round((scale - 1) / 2 + 0.2)) : page;
  const window = new Uint8Array(net.w * net.h);
  const columns = Math.floor(page.w / middle.cell) + 1;
  const sure: Float32Array[] = [];
  const text = rows.map((row) => {
    const conf = new Float32Array(columns).fill(1);
    let out = '';
    for (let c = 0; c < columns; c++) {
      const cx = row.origin + c * row.cell;
      const cy = row.y(cx);
      let most = 0;
      for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
        const v = sample(src, cx + (i + 0.5 - net.w / 2) * scale, cy + (j + 0.5 - net.h / 2) * scale);
        window[j * net.w + i] = v;
        if (v > most && Math.abs(i + 0.5 - net.w / 2) < CELL * 0.42 && Math.abs(j + 0.5 - net.h / 2) < CELL) most = v;
      }
      if (most < 60) {
        out += ' ';
        continue;
      }
      const p = net.run(window);
      let best = 0;
      let sum = 0;
      for (let k = 0; k < p.length; k++) {
        if (row.tab && !TAB_CHARS.has(net.classes[k])) continue;
        sum += p[k];
        if (p[k] > p[best]) best = k;
      }
      conf[c] = p[best] / Math.max(1e-6, sum);
      out += net.classes[best];
    }
    sure.push(conf);
    return out.trimEnd();
  });
  return { rows: text, sure, at: (r, c) => { const x = rows[r].origin + c * rows[r].cell; return { x, y: rows[r].y(x) }; }, cell: { w: middle.cell, h: rows[0]?.h ?? middle.cell * 2 } };
}

/** Share of the way along the lines that is paper, away from anything standing on them. Zero for a printed line. */
export function dashes(page: Ink, staff: Staff): number {
  const x0 = Math.max(1, staff.x0);
  const x1 = Math.min(page.w - 1, staff.x1);
  let gaps = 0;
  let all = 0;
  for (let k = 0; k < staff.lines; k++) {
    const line: number[] = [];
    const busy: boolean[] = [];
    for (let x = x0; x < x1; x++) {
      const l = lineAt(staff, x);
      const y = l.top + k * l.gap;
      let v = 0;
      for (let d = -1; d <= 1; d++) v = Math.max(v, page.data[Math.min(page.h - 1, Math.max(0, Math.round(y + d))) * page.w + x]);
      line.push(v);
      const above = page.data[Math.max(0, Math.round(y - l.gap * 0.28)) * page.w + x];
      const below = page.data[Math.min(page.h - 1, Math.round(y + l.gap * 0.28)) * page.w + x];
      busy.push(above > 70 || below > 70);
    }
    const high = [...line].sort((a, b) => a - b)[Math.floor(line.length * 0.8)] ?? 0;
    const reach = Math.round(lineAt(staff, x0).gap * 0.8);
    for (let i = 0; i < line.length; i++) {
      let near = false;
      for (let d = -reach; d <= reach && !near; d += 2) near = busy[i + d] ?? true;
      if (near) continue;
      all++;
      if (line[i] < high * 0.6) gaps++;
    }
  }
  return all ? gaps / all : 0;
}

/** Dashes in a steady rhythm, or a printed line? */
export function isTyped(page: Ink, staff: Staff): boolean {
  const grid = gridOf(page, staff);
  return !!grid && (grid.strength > 0.2 || (grid.strength > 0.1 && dashes(page, staff) > 0.12));
}
