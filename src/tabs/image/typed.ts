/** Pictures of typed tabs: every character has the same width, so read them one by one back into text. */
import { blur, sample, type Ink } from './bitmap';
import type { Net } from './net';
import { lineAt, type Staff } from './staves';
import { pitchClassName } from '../../engine/music';
import { USUAL } from '../sheet';

/** Width of a character in the network's window. */
const CELL = 12;
/** Darker than this belongs to a shape. */
const EDGE = 50;
/** Where to look again, in pixels of the window. */
const LOOKS = [[-1.2, 0], [1.2, 0], [0, -2], [0, 2]];
/** The name of a string in front of its line, and what divides the two. */
const NAME_CHARS = new Set([...'EADGBCFeadgbcf#1234567|:-[]( )']);
/** What can stand on a line behind the name of the string. */
const ON_LINE = new Set([...'0123456789-|hpbrstvxXoOHPBS~/\\()<>[]{}:*=^.+T "\'ful']);
/** Read in small print, these are the same thing. */
const DIVIDER: Record<string, string> = { '.': ':', ';': ':', '!': '|', l: '|', I: '|' };
const SAME: Record<string, string> = { o: '0', O: '0', _: '-', '–': '-', '—': '-', '.': '-' };

export interface TypedPage {
  rows: string[];
  /** How sure each character is, 0..1. */
  sure: Float32Array[];
  /** Middle of a character on the page. */
  at(row: number, column: number): { x: number; y: number };
  cell: { w: number; h: number };
}

export interface Grid {
  cell: number;
  /** Middle of a column on the page, counted from the left edge of it, halfway down the staff. */
  at(column: number): number;
  /** Columns on a photo taken at an angle don't run straight down: pixels to the right for each line further down. */
  lean: number;
  /** How clear the rhythm is over the whole width, and piece by piece. */
  strength: number;
  local: number;
}

/** Character width and where the grid starts, from the rhythm of the dashes. Null when the lines are solid. */
function gridOf(page: Ink, staff: Staff): Grid | null {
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
  // On photos the paper bends, so the rhythm is followed piece by piece. Clean pictures come out the same everywhere.
  const size = Math.min(n, Math.round(gap * 9));
  const steps = Math.max(1, Math.round((n - size) / (size / 2)) + 1);
  const starts = Array.from({ length: steps }, (_, k) => (steps === 1 ? 0 : Math.round((k * (n - size)) / (steps - 1))));
  let lean = 0;
  const half = (rows.length - 1) / 2;
  const wave = (cell: number, from: number, to: number): { p: number; re: number; im: number } => {
    let p = 0;
    let re = 0;
    let im = 0;
    for (const [k, row] of rows.entries()) {
      let a = 0;
      let b = 0;
      let total = 1;
      for (let i = from; i < to; i++) {
        const w = (2 * Math.PI * (i - lean * (k - half))) / cell;
        a += row[i] * Math.cos(w);
        b += row[i] * Math.sin(w);
        total += Math.abs(row[i]);
      }
      p += (a * a + b * b) / (total * total) / rows.length;
      re += a / total;
      im += b / total;
    }
    return { p, re, im };
  };
  const power = (cell: number, whole: boolean): number => (whole ? wave(cell, 0, n).p : starts.reduce((a, x) => a + wave(cell, x, x + size).p / steps, 0));
  const search = (whole: boolean): { cell: number; p: number } => {
    let best = { cell: 0, p: 0 };
    for (let cell = gap / 3.4; cell <= gap / 1.5; cell *= 1 + Math.min(0.01, 0.25 * (gap / 2 / (whole ? n : size)))) {
      const p = power(cell, whole);
      if (p > best.p) best = { cell, p };
    }
    for (let f = 0.995; f <= 1.005; f += 0.0002) {
      const p = power(best.cell * f, whole);
      if (p > best.p) best = { cell: best.cell * f, p };
    }
    return best;
  };
  const even = search(true);
  const local = even.p > 0.45 ? even : search(false);
  if (Math.max(even.p, local.p * 0.6) < 0.05) return null;
  // The signal is strongest in the middle of a dash.
  const cell = local.p > even.p * 1.25 ? local.cell : even.cell;
  const bent = cell === local.cell && local !== even;
  // Lean by which the dashes of all lines fall into step. Straight pictures are left as they are.
  const inStep = (by: number): number => {
    lean = by;
    return starts.reduce((a, x) => { const { re, im } = wave(cell, x, x + size); return a + Math.hypot(re, im); }, 0);
  };
  const straight = inStep(0);
  let most = { by: 0, v: straight * 1.02 };
  for (const [span, step] of [[gap * 0.16, cell / 24], [cell / 24, cell / 120]]) {
    const from = most.by;
    for (let by = from - span; by <= from + span; by += step) {
      const v = inStep(by);
      if (v > most.v) most = { by, v };
    }
  }
  lean = most.by;
  const phases = bent ? starts.map((x) => { const { re, im } = wave(cell, x, x + size); return Math.atan2(im, re); }) : [Math.atan2(wave(cell, 0, n).im, wave(cell, 0, n).re)];
  for (let k = 1; k < phases.length; k++) phases[k] -= 2 * Math.PI * Math.round((phases[k] - phases[k - 1]) / (2 * Math.PI));
  const middles = bent ? starts.map((x) => staff.x0 + x + size / 2) : [staff.x0];
  const offsets = phases.map((p) => (p / (2 * Math.PI)) * cell);
  const drift = (x: number): number => {
    const last = middles.length - 1;
    if (last === 0) return offsets[0];
    let k = 0;
    while (k < last - 1 && x > middles[k + 1]) k++;
    // Carries on past the ends with the slope it had there.
    return offsets[k] + ((x - middles[k]) / (middles[k + 1] - middles[k])) * (offsets[k + 1] - offsets[k]);
  };
  const first = Math.floor((staff.x0 + drift(0)) / cell);
  const at = (column: number): number => {
    const x = staff.x0 + (column - first) * cell;
    return x + drift(x + drift(x));
  };
  return { cell, at, lean, strength: even.p, local: local.p };
}

/** Takes out the edge of the paper, a table or a shadow: one connected shape, far taller than any character. */
function withoutEdges(page: Ink, tall: number): Ink {
  const { w, h } = page;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  let data: Uint8Array | null = null;
  // Long shapes cross one of these rows, so looking there finds them all.
  for (let y0 = 0; y0 < h; y0 += Math.max(1, Math.floor(tall / 2))) for (let x0 = 0; x0 < w; x0++) {
    const from = y0 * w + x0;
    if (seen[from] || page.data[from] < EDGE) continue;
    const shape: number[] = [];
    let top = y0;
    let bottom = y0;
    seen[from] = 1;
    stack.push(from);
    while (stack.length) {
      const i = stack.pop()!;
      shape.push(i);
      const x = i % w;
      const y = (i - x) / w;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < seen.length && !seen[j] && page.data[j] >= EDGE) {
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (bottom - top < tall) continue;
    data ??= Uint8Array.from(page.data);
    // Its soft outline goes too.
    for (const i of shape) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = (i % w) + dx;
      const j = i + dy * w + dx;
      if (x >= 0 && x < w && j >= 0 && j < data.length) data[j] = 0;
    }
  }
  return data ? { ...page, data } : page;
}

/** Null when the characters don't stand in even columns, so it isn't typed after all. */
export function readTyped(source: Ink, staves: Staff[], net: Net): TypedPage | null {
  const page = withoutEdges(source, Math.max(...staves.map((s) => s.gap[0] * (s.lines + 2))));
  const grids = staves.map((s) => gridOf(page, s));
  const known = grids.filter((g) => g !== null).sort((a, b) => b.strength - a.strength);
  if (known.length === 0) return null;
  const middle = [...known].sort((a, b) => a.cell - b.cell)[Math.floor(known.length / 2)];
  const rows: { y: (x: number) => number; at: (c: number) => number; cell: number; tab: boolean; h: number; usual: string }[] = [];
  let end = 0;
  staves.forEach((staff, i) => {
    const own = grids[i];
    const grid = own && Math.abs(own.cell / middle.cell - 1) < 0.02 ? own : middle;
    const mid = lineAt(staff, (staff.x0 + staff.x1) / 2);
    const above = Math.max(0, Math.floor((mid.top - end) / mid.gap - 0.35));
    const after = i === staves.length - 1 ? Math.max(0, Math.floor((page.h - mid.top) / mid.gap - staff.lines + 0.4)) : 0;
    for (let k = -Math.min(above, 60); k < staff.lines + Math.min(after, 60); k++) {
      const aside = grid.lean * (k - (staff.lines - 1) / 2);
      rows.push({ y: (x) => { const l = lineAt(staff, x); return l.top + k * l.gap; }, at: (c) => grid.at(c) + aside, cell: grid.cell, tab: k >= 0 && k < staff.lines, h: mid.gap, usual: pitchClassName((USUAL[staff.lines] ?? USUAL[6])[k] ?? 0) });
    }
    end = mid.top + (staff.lines - 1) * mid.gap + mid.gap * 0.5;
  });
  const scale = middle.cell / CELL;
  const src = scale > 1.45 ? blur(page, Math.round((scale - 1) / 2 + 0.2)) : page;
  const window = new Uint8Array(net.w * net.h);
  const line = net.classes.indexOf('-');
  const columns = Math.floor(page.w / middle.cell) + 1;
  const sure: Float32Array[] = [];
  const text = rows.map((row) => {
    const conf = new Float32Array(columns).fill(1);
    let out = '';
    /** Past the name of the string and into the tab itself? */
    let inside = false;
    for (let c = 0; c < columns; c++) {
      const cx = row.at(c);
      const cy = row.y(cx);
      // Half a character at the edge of a screenshot is the edge itself.
      if (cx + row.cell * 0.4 > page.w) break;
      const see = (dx: number, dy: number): Uint8Array => {
        for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) window[j * net.w + i] = sample(src, cx + (i + 0.5 + dx - net.w / 2) * scale, cy + (j + 0.5 + dy - net.h / 2) * scale);
        return window;
      };
      see(0, 0);
      let most = 0;
      for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
        if (window[j * net.w + i] > most && Math.abs(i + 0.5 - net.w / 2) < CELL * 0.42 && Math.abs(j + 0.5 - net.h / 2) < CELL) most = window[j * net.w + i];
      }
      if (most < 60) {
        out += ' ';
        continue;
      }
      const p = net.run(window).slice();
      // Not clear? Then the grid may be a little off here. Look again from around it and take what most views say.
      const dash = p[line] > 0.6;
      if (row.tab && !dash && Math.max(...p) < 0.95) {
        for (const [dx, dy] of LOOKS) net.run(see(dx, dy)).forEach((v, k) => (p[k] += v));
        for (let k = 0; k < p.length; k++) p[k] /= LOOKS.length + 1;
      }
      if (!row.tab) {
        let best = 0;
        for (let k = 0; k < p.length; k++) if (p[k] > p[best]) best = k;
        conf[c] = p[best];
        out += net.classes[best];
        continue;
      }
      const each = new Map<string, number>();
      let sum = 1e-6;
      for (let k = 0; k < p.length; k++) {
        const raw = net.classes[k];
        const char = (inside ? SAME : DIVIDER)[raw] ?? raw;
        if (!(inside ? ON_LINE : NAME_CHARS).has(char)) continue;
        sum += p[k];
        each.set(char, (each.get(char) ?? 0) + p[k]);
      }
      const [char, top] = [...each].reduce((a, b) => (b[1] > a[1] ? b : a), [' ', 0]);
      // What was ruled out counts against it: a clear letter isn't a number.
      conf[c] = (top / sum) * Math.min(1, 0.4 + sum);
      if (inside || !/[a-g]/i.test(char)) {
        out += char;
        if (/[|:\-]/.test(char)) inside = true;
        continue;
      }
      // Another name than usual means another tuning, so it has to be clearly there.
      const letter = (l: string): number => (each.get(l) ?? 0) + (each.get(l.toLowerCase()) ?? 0);
      out += letter(char.toUpperCase()) > 0.65 && letter(row.usual) < 0.05 ? char : row.usual;
    }
    sure.push(conf);
    // Three letters are only there for the word "full" behind a bend.
    if (row.tab) out = out.replace(/f[u0][l1|][l1|]/g, (m, at: number) => (/[b^]\s?$/.test(out.slice(0, at)) ? 'full' : m)).replace(/full|l/g, (m) => (m === 'l' ? '1' : m));
    // A slide stands next to a number. An "s" far from any is a 5.
    if (row.tab) out = out.replace(/(?<=[|\-]{3})s(?=[|\-]{2})/g, (_, at: number) => {
      conf[at] = Math.min(conf[at], 0.3);
      return '5';
    });
    return out.trimEnd();
  });
  return { rows: text, sure, at: (r, c) => { const x = rows[r].at(c); return { x, y: rows[r].y(x) }; }, cell: { w: middle.cell, h: rows[0]?.h ?? middle.cell * 2 } };
}

/** Share of the way along the lines that is paper, away from anything standing on them. Zero for a printed line. */
function dashes(page: Ink, staff: Staff): number {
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

/** Which of the tabs on a page are typed. Rows full of numbers show few dashes, but their characters are as wide as in the others. */
export function typedOnes(page: Ink, staves: Staff[]): Staff[] {
  const sure = staves.filter((s) => isTyped(page, s));
  if (sure.length === 0 || sure.length === staves.length) return sure;
  const cells = sure.map((s) => gridOf(page, s)!.cell);
  return staves.filter((s) => {
    if (sure.includes(s)) return true;
    const grid = gridOf(page, s);
    return !!grid && grid.strength > 0.13 && cells.some((c) => Math.abs(grid.cell / c - 1) < 0.02);
  });
}

/** Dashes in a steady rhythm, or a printed line? */
export function isTyped(page: Ink, staff: Staff): boolean {
  const grid = gridOf(page, staff);
  if (!grid) return false;
  // Printed lines have no gaps. Numbers alone, evenly spaced, can look like typing on a line with few of them.
  const cut = dashes(page, staff);
  return grid.strength > (cut > 0.03 ? 0.2 : 0.35) || (Math.max(grid.strength, grid.local * 0.7) > 0.1 && cut > 0.12);
}
