/**
 * Finds tab staves: evenly spaced lines, solid as in print or made of dashes as in typed tabs. Works in small vertical
 * strips, so lines may lean and bend as they do on photos.
 */
import { turn, type Ink } from './bitmap';

export interface Staff {
  /** How many lines: 6 = guitar tab, 5 = notes, 4 = bass tab. */
  lines: number;
  /** Middle of each strip. */
  xs: number[];
  /** Top line there. */
  top: number[];
  /** Distance between lines there. */
  gap: number[];
  x0: number;
  x1: number;
}

/** Pixels in the middle of thin horizontal strokes, weighted 0..1. */
function thinLines(g: Ink, thick: number): Uint8Array {
  const { w, h, data } = g;
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const up = Math.max(0, y - thick) * w;
    const down = Math.min(h - 1, y + thick) * w;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const v = data[row + x];
      if (v < 28) continue;
      const rise = Math.min(v - data[up + x], v - data[down + x]);
      if (rise > v * 0.45 && v >= data[row + x - w] && v >= data[row + x + w]) out[row + x] = 1;
    }
  }
  return out;
}

/** Angle by which the picture leans, in radians: the one at which thin strokes line up best. */
export function leanOf(g: Ink, limit = 0.21): { angle: number; strength: number } {
  const thin = thinLines(g, Math.max(3, Math.round(g.w / 260)));
  const px: number[] = [];
  const py: number[] = [];
  // Only strokes that go on for a bit: letters have none, lines and dashes do.
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    if (!thin[y * g.w + x]) continue;
    let run = 0;
    for (let k = -4; k <= 4; k++) {
      const xx = x + k;
      if (xx < 0 || xx >= g.w) continue;
      if (thin[y * g.w + xx] || (y > 0 && thin[(y - 1) * g.w + xx]) || (y < g.h - 1 && thin[(y + 1) * g.w + xx])) run++;
    }
    if (run >= 7) {
      px.push(x);
      py.push(y);
    }
  }
  if (px.length < 50) return { angle: 0, strength: 0 };
  const step = Math.max(1, Math.floor(px.length / 40_000));
  const size = g.h + g.w;
  const bins = new Float64Array(size);
  const score = (a: number): number => {
    bins.fill(0);
    const t = Math.tan(a);
    for (let i = 0; i < px.length; i += step) {
      const b = Math.round(py[i] - px[i] * t + g.w * 0.5);
      if (b >= 0 && b < size) bins[b]++;
    }
    let s = 0;
    for (const b of bins) s += b * b;
    return s;
  };
  let best = 0;
  const flat = score(0);
  let top = flat * 1.02;
  for (const [span, inc] of [[limit, 0.006], [0.006, 0.0008], [0.0008, 0.0002]]) {
    const centre = best;
    for (let a = centre - span; a <= centre + span; a += inc) {
      const s = score(a);
      if (s > top) {
        top = s;
        best = a;
      }
    }
  }
  const n = Math.ceil(px.length / step);
  // A small gain can come from anything. Lines that really lean fall into place all at once.
  if (top < flat * 1.2) return { angle: 0, strength: flat / (n * n) };
  return { angle: best, strength: top / (n * n) };
}

export function straighten(g: Ink): { ink: Ink; angle: number } {
  const { angle } = leanOf(g);
  return Math.abs(angle) < 0.0015 ? { ink: g, angle: 0 } : { ink: turn(g, -angle), angle };
}

const MIN_GAP = 5;
const MAX_GAP = 70;

/** Four evenly spaced lines somewhere on the page. */
interface Seed {
  s: number;
  y: number;
  gap: number;
  /** Pixels down per strip. */
  slope: number;
  score: number;
}

export function findStaves(g: Ink): Staff[] {
  const { w, h } = g;
  const strip = Math.max(16, Math.round(w / 48));
  const count = Math.floor(w / strip);
  // How much of each strip is covered by a thin stroke, row by row. The rows next to it count too: lines lean and wobble.
  const fills: Float32Array[] = [];
  const thin = thinLines(g, Math.max(3, Math.round(w / 260)));
  for (let s = 0; s < count; s++) {
    const f = new Float32Array(h);
    for (let y = 1; y < h - 1; y++) {
      let n = 0;
      for (let x = s * strip; x < (s + 1) * strip; x++) n += thin[y * w + x] ? 1 : thin[(y - 1) * w + x] || thin[(y + 1) * w + x] ? 0.6 : 0;
      f[y] = n / strip;
    }
    fills.push(f);
  }
  const at = (f: Float32Array, y: number): number => {
    const r = Math.round(y);
    return r < 0 || r >= h ? 0 : f[r];
  };

  // Where do four evenly spaced lines run? Look at stretches of the page, then follow each find sideways.
  const stretch = Math.max(3, Math.round(count / 8));
  const gaps: number[] = [];
  for (let p = MIN_GAP; p < Math.min(MAX_GAP, h / 4); p *= 1.025) gaps.push(p);
  const middle = Math.floor(stretch / 2);
  /** Finds along lines that go down by so many pixels per strip, best first. */
  const look = (slopes: readonly number[]): Seed[] => {
    const seeds: Seed[] = [];
    for (let s = 0; s + stretch <= count; s += Math.max(1, middle)) for (const slope of slopes) {
      const f = new Float32Array(h);
      for (let k = 0; k < stretch; k++) {
        const off = Math.round((k - middle) * slope);
        for (let y = Math.max(0, -off); y < Math.min(h, h - off); y++) f[y] += fills[s + k][y + off] / stretch;
      }
      const mean = f.reduce((a, b) => a + b, 0) / h;
      for (const gap of gaps) for (let y = 1; y < h - 3 * gap; y++) {
        if (f[y] < 0.3 || f[y] < at(f, y - 1) || f[y] < at(f, y + 1)) continue;
        let low = f[y];
        let between = 0;
        for (let k = 1; k < 4 && low >= 0.3; k++) low = Math.min(low, Math.max(at(f, y + k * gap - 1) * 0.97, at(f, y + k * gap), at(f, y + k * gap + 1) * 0.97));
        if (low < 0.3) continue;
        for (let k = 0; k < 3; k++) between = Math.max(between, at(f, y + (k + 0.5) * gap), gap > 9 ? at(f, y + (k + 0.36) * gap) : 0, gap > 9 ? at(f, y + (k + 0.64) * gap) : 0);
        const score = low - between - mean * 0.5 - Math.abs(slope) * 0.02;
        if (score > 0.18) seeds.push({ s: s + middle, y, gap, slope, score });
      }
    }
    return seeds.sort((a, b) => b.score - a.score);
  };
  // Curved paper leans more in one corner than in another, so sloping lines are looked for too.
  let seeds = look([0, -0.6, 0.6, -1.2, 1.2]);

  let staves: Staff[] = [];
  const covered = (s: number, y: number, gap: number): boolean =>
    staves.some((t) => {
      const i = t.xs.findIndex((x) => Math.abs(x - (s + 0.5) * strip) < strip);
      return i >= 0 && y > t.top[i] - gap * 1.2 && y < t.top[i] + (t.lines - 1) * t.gap[i] + gap * 0.5;
    });
  const collect = (skip: readonly number[]): void => {
    for (const seed of seeds) {
      if (staves.length > 60) break;
      if (skip.some((g) => near(g, seed.gap, 0.06)) || covered(seed.s, seed.y, seed.gap)) continue;
      const staff = follow(seed, fills, strip, h);
      if (staff) staves.push(staff);
    }
  };
  collect([]);
  // On a photo taken at an angle the lean grows from staff to staff. Follow it as far as it goes.
  for (let steep = 1.8; steep < 5; steep += 0.6) {
    const lean = (t: Staff): number => ((t.top[t.top.length - 1] - t.top[0]) / Math.max(1, t.top.length - 1));
    const signs = [-1, 1].filter((d) => staves.some((t) => lean(t) * d > steep - 1));
    if (signs.length === 0) break;
    seeds = [...seeds, ...look(signs.map((d) => d * steep))];
    collect([]);
  }
  // Every second line of two staves can look like one big staff, and so can one line from each of five staves that are
  // evenly spaced. The other staves on the page tell: a real one has no smaller one inside.
  const holds = (s: Staff, t: Staff): boolean => t.gap[0] < s.gap[0] * 0.55 && t.top[0] > s.top[0] - t.gap[0] && t.top[0] + (t.lines - 1) * t.gap[0] < s.top[0] + (s.lines - 1) * s.gap[0] + t.gap[0]
    && Math.min(s.x1, t.x1) - Math.max(s.x0, t.x0) > 0.5 * (t.x1 - t.x0) && staves.filter((o) => near(o.gap[0], t.gap[0], 0.06)).length > 1;
  const skip: number[] = [];
  for (let round = 0; round < 4; round++) {
    const big = staves.filter((s) => staves.filter((t) => near(t.gap[0] * 2, s.gap[0], 0.04)).length > 1 || staves.some((t) => holds(s, t)));
    if (big.length === 0) break;
    staves = staves.filter((s) => !big.includes(s));
    skip.push(...big.map((s) => s.gap[0]));
    collect(skip);
  }
  const all = dropDoubles(mergeSideways(dropDoubles(staves))).sort((a, b) => a.top[0] - b.top[0] || a.x0 - b.x0);
  return all.map((s) => asOthers(g, s, all));
}

const near = (a: number, b: number, off: number): boolean => Math.abs(a / b - 1) < off;

/**
 * The tabs of a page have equally many lines. One that seems to have a line or two less has them hidden under beams or
 * numbers, one with a line more has a row of dashes next to it.
 */
function asOthers(g: Ink, staff: Staff, all: readonly Staff[]): Staff {
  const alike = all.filter((s) => near(s.gap[0], staff.gap[0], 0.05));
  const count = (n: number): number => alike.filter((s) => s.lines === n).length;
  const usual = [6, 4, 7, 5, 8].reduce((a, b) => (count(b) > count(a) ? b : a));
  if (staff.lines === usual || count(usual) < 2 || count(usual) < count(staff.lines) * 1.5 || usual - staff.lines > 2 || staff.lines - usual > 1) return staff;
  /** The ink along the way where line `k` would run, thick or thin. */
  const inkOn = (k: number): number[] => {
    const out: number[] = [];
    for (let x = staff.x0 + 2; x < staff.x1 - 2; x += 2) {
      const l = lineAt(staff, x);
      const y = Math.round(l.top + k * l.gap);
      out.push(Math.max(...[-1, 0, 1].map((d) => g.data[(y + d) * g.w + x] ?? 0)));
    }
    return out;
  };
  // Lines can be printed in a pale grey.
  const own = Array.from({ length: staff.lines }, (_, k) => inkOn(k)).flat().sort((a, b) => a - b);
  const dark = Math.max(30, Math.min(90, (own[own.length >> 1] ?? 255) * 0.65));
  /** Share of it that is there. */
  const along = (k: number): number => {
    const all = inkOn(k);
    return all.filter((v) => v > dark).length / Math.max(1, all.length);
  };
  if (usual > staff.lines) {
    let up = 0;
    let down = 0;
    while (up + down < usual - staff.lines) {
      const above = along(-1 - up);
      const below = along(staff.lines + down);
      if (Math.max(above, below) < 0.6) return staff;
      if (above > below) up++;
      else down++;
    }
    return { ...staff, lines: usual, top: staff.top.map((t, i) => t - up * staff.gap[i]) };
  }
  return { ...staff, lines: usual, top: along(0) < along(staff.lines - 1) ? staff.top.map((t, i) => t + staff.gap[i]) : staff.top };
}

/** From one find, walk left and right strip by strip, letting position and spacing drift. */
function follow(seed: Seed, fills: Float32Array[], strip: number, h: number): Staff | null {
  const read = (s: number, y: number): number => {
    const r = Math.round(y);
    return r < 0 || r >= h ? 0 : fills[s][r];
  };
  type Cell = { y: number; gap: number };
  const settle = (s: number, y: number, gap: number, loose: number, lines: number): Cell & { fill: number } => {
    let best = { y, gap, fill: -1 };
    let top = -1;
    for (let dy = -loose; dy <= loose; dy += 0.5) for (const f of [0.97, 0.98, 0.99, 1, 1.01, 1.02, 1.03]) {
      const yy = y + dy + ((1 - f) * gap * (lines - 1)) / 2;
      let v = 0;
      for (let k = 0; k < lines; k++) v += read(s, yy + k * gap * f);
      v /= lines;
      const score = v - Math.abs(dy) * 0.012 - Math.abs(f - 1) * 1.5;
      if (score > top) {
        top = score;
        best = { y: yy, gap: gap * f, fill: v };
      }
    }
    return best;
  };
  /** Position and spacing from where each line really is, instead of from a grid of guesses. */
  const refine = (s: number, c: Cell, lines: number): Cell => {
    let n = 0, sk = 0, sy = 0, skk = 0, sky = 0;
    for (let k = 0; k < lines; k++) {
      const y = Math.round(c.y + k * c.gap);
      let sum = 0;
      let row = 0;
      for (let d = -2; d <= 2; d++) {
        const v = read(s, y + d);
        if (v < 0.4) continue;
        sum += v * v;
        row += v * v * (y + d);
      }
      if (sum === 0) continue;
      const at = row / sum;
      n++;
      sk += k;
      sy += at;
      skk += k * k;
      sky += k * at;
    }
    const den = n * skk - sk * sk;
    if (n < 3 || den <= 0) return c;
    const gap = (n * sky - sk * sy) / den;
    return Math.abs(gap / c.gap - 1) > 0.05 ? c : { gap, y: (sy - gap * sk) / n };
  };
  const walk = (from: Cell, lines: number): Map<number, Cell> => {
    let middle: Cell = settle(seed.s, from.y, from.gap, 2, lines);
    for (let k = 0; k < 3; k++) middle = refine(seed.s, settle(seed.s, middle.y, middle.gap, 1, lines), lines);
    const cells = new Map<number, Cell>([[seed.s, middle]]);
    for (const dir of [-1, 1]) {
      let here: Cell = middle;
      let slope = seed.slope * dir;
      let missing = 0;
      for (let s = seed.s + dir; s >= 0 && s < fills.length && missing < 4; s += dir) {
        const { fill, ...near } = settle(s, here.y + slope, here.gap, 2.5, lines);
        const got = refine(s, near, lines);
        if (fill < 0.22) {
          missing++;
          here = { ...here, y: here.y + slope };
          continue;
        }
        missing = 0;
        slope = slope * 0.7 + (got.y - here.y) * 0.3;
        here = { y: got.y, gap: here.gap * 0.6 + got.gap * 0.4 };
        cells.set(s, here);
      }
    }
    return cells;
  };

  // Four lines were found. Follow them, then see which neighbours run along the whole way: a real line does, a beam,
  // a row of words or a slur doesn't.
  let cells = walk(seed, 4);
  if (cells.size < 4) return null;
  let first = 0;
  let last = 3;
  let from: Cell = cells.get(seed.s)!;
  const runs = (k: number): boolean => {
    let good = 0;
    let sum = 0;
    let own = 0;
    for (const [s, c] of cells) {
      // On photos of curved paper the next line is a little off from where the others point.
      const off = Math.max(1, Math.round(c.gap * 0.07));
      let v = 0;
      for (let d = -off; d <= off; d++) v = Math.max(v, read(s, c.y + k * c.gap + d));
      const here = (read(s, c.y) + read(s, c.y + c.gap * (last - first))) / 2;
      // Dashes fill less than a printed line does.
      if (v >= Math.min(0.3, here * 0.55)) good++;
      sum += v;
      own += here;
    }
    // A line crowded with numbers shows little of itself, but it does so all the way.
    return (good >= cells.size * 0.8 && sum > own * 0.6) || (good >= cells.size * 0.9 && sum > own * 0.42);
  };
  for (let changed = true; changed && last - first < 8;) {
    changed = false;
    // Lines are counted from the current top one.
    if (runs(-1)) {
      first--;
      changed = true;
    }
    if (runs(last - first + (changed ? 0 : 1))) {
      last++;
      changed = true;
    }
    if (changed) {
      const c = cells.get(seed.s)!;
      from = { y: c.y + (first < 0 ? first * c.gap : 0), gap: c.gap };
      last -= first;
      first = 0;
      cells = walk(from, last + 1);
      if (cells.size < 4) return null;
    }
  }
  const lines = last + 1;
  const order = [...cells].sort((a, b) => a[0] - b[0]);
  /** Through each point and its neighbours goes a straight line, so leaning lines stay true at the ends too. */
  const smooth = (v: number[]): number[] => v.map((_, i) => {
    const from = Math.max(0, Math.min(i - 2, v.length - 6));
    const near = v.slice(from, Math.max(6, i + 3));
    const mean = near.reduce((a, b) => a + b, 0) / near.length;
    const centre = from + (near.length - 1) / 2;
    const spread = near.reduce((a, _, k) => a + (from + k - centre) ** 2, 0);
    return mean + (spread > 0 ? near.reduce((a, b, k) => a + (from + k - centre) * b, 0) / spread : 0) * (i - centre);
  });
  return {
    lines, xs: order.map(([s]) => (s + 0.5) * strip), top: smooth(order.map(([, c]) => c.y)), gap: smooth(order.map(([, c]) => c.gap)),
    x0: order[0][0] * strip, x1: (order[order.length - 1][0] + 1) * strip,
  };
}

/** The same staff found twice: keep the one with more lines, then the longer one. */
function dropDoubles(staves: Staff[]): Staff[] {
  const out: Staff[] = [];
  for (const s of [...staves].sort((a, b) => b.lines * 1e5 + b.x1 - b.x0 - (a.lines * 1e5 + a.x1 - a.x0))) {
    const mid = (s.x0 + s.x1) / 2;
    const own = lineAt(s, mid);
    const twice = out.some((t) => {
      if (Math.min(t.x1, s.x1) - Math.max(t.x0, s.x0) < 0.3 * (s.x1 - s.x0)) return false;
      const x = Math.min(t.x1, Math.max(t.x0, mid));
      const other = lineAt(t, x);
      return own.top < other.top + (t.lines - 1) * other.gap + 0.3 * other.gap && own.top + (s.lines - 1) * own.gap > other.top - 0.3 * other.gap;
    });
    if (!twice) out.push(s);
  }
  return out;
}

/** Pieces of one staff that were found separately. */
function mergeSideways(staves: Staff[]): Staff[] {
  const out: Staff[] = [];
  for (const s of [...staves].sort((a, b) => a.x0 - b.x0)) {
    const before = out.find((t) => {
      const gap = t.gap[t.gap.length - 1];
      const end = t.top[t.top.length - 1];
      return t.lines === s.lines && t.x1 <= s.x0 + gap * 2 && s.x0 - t.x1 < gap * 6 && Math.abs(end - s.top[0]) < gap * 0.35 && Math.abs(gap / s.gap[0] - 1) < 0.08;
    });
    if (before) {
      before.xs.push(...s.xs);
      before.top.push(...s.top);
      before.gap.push(...s.gap);
      before.x1 = s.x1;
    } else out.push(s);
  }
  return out;
}

/** Top line and spacing at any x. */
export function lineAt(staff: Staff, x: number): { top: number; gap: number } {
  const { xs, top, gap } = staff;
  let i = xs.findIndex((v) => v > x);
  if (i < 0) i = xs.length;
  if (i === 0) i = 1;
  if (i === xs.length) i = xs.length - 1;
  const f = (x - xs[i - 1]) / Math.max(1, xs[i] - xs[i - 1]);
  const bounded = Math.max(-1.5, Math.min(2.5, f));
  return { top: top[i - 1] + (top[i] - top[i - 1]) * bounded, gap: gap[i - 1] + (gap[i] - gap[i - 1]) * Math.max(0, Math.min(1, f)) };
}

/** How much of its length each line is really there, 0 to 1. Thin grey lines count as much as black ones. */
export function lineCover(g: Ink, staff: Staff): number[] {
  const lines = Array.from({ length: staff.lines }, (_, k) => {
    const ink: number[] = [];
    for (let x = Math.max(0, staff.x0); x < Math.min(g.w, staff.x1); x += 2) {
      const l = lineAt(staff, x);
      const y = Math.round(l.top + k * l.gap);
      let v = 0;
      for (let d = -2; d <= 2; d++) if (y + d >= 0 && y + d < g.h) v = Math.max(v, g.data[(y + d) * g.w + x]);
      ink.push(v);
    }
    return { ink, usual: [...ink].sort((a, b) => a - b)[Math.floor(ink.length * 0.6)] ?? 0 };
  });
  // Black beams along one line don't make the grey of the others count less.
  const common = lines.map((l) => l.usual).sort((a, b) => a - b)[staff.lines >> 1] ?? 0;
  return lines.map(({ ink, usual }) => {
    const enough = Math.min(70, Math.max(22, Math.min(usual, common) * 0.5));
    return ink.filter((v) => v > enough).length / Math.max(1, ink.length);
  });
}

/** Low notes stand on short lines of their own. Those can look like a sixth line, but most of it is missing. */
export function dropLedgers(g: Ink, staff: Staff): Staff {
  const cover = lineCover(g, staff);
  const inner = [...cover].sort((a, b) => b - a)[Math.min(3, cover.length - 1)];
  let first = 0;
  let last = staff.lines - 1;
  while (last - first > 3 && cover[last] < inner * 0.72) last--;
  while (last - first > 3 && cover[first] < inner * 0.72) first++;
  if (first === 0 && last === staff.lines - 1) return staff;
  // Something above was taken for a line, such as the dashes after "P.M.". Then the real last line was left out.
  if (first > 0 && last === staff.lines - 1 && staff.lines < 8) {
    const more = lineCover(g, { ...staff, lines: staff.lines + first });
    while (last + 1 < more.length && more[last + 1] > inner * 0.85) last++;
  }
  return { ...staff, lines: last - first + 1, top: staff.top.map((t, i) => t + first * staff.gap[i]) };
}

/**
 * A row of low or high notes one after the other has nearly a whole line of short ones, and five lines look like six.
 * The staff without that line, if there is one that has gaps.
 */
export function withoutRow(g: Ink, staff: Staff): Staff | null {
  const cover = lineCover(g, staff);
  const usual = [...cover].sort((a, b) => b - a)[Math.min(3, cover.length - 1)];
  const last = staff.lines - 1;
  const [from, k] = cover[0] < cover[last] ? [1, 0] : [0, last];
  if (cover[k] > usual * 0.93) return null;
  return { ...staff, lines: last, top: staff.top.map((t, i) => t + from * staff.gap[i]) };
}

/** Lines that run out of the picture, up to its very edge: a chord right before it hides them, but at the edge they are there again. */
export function toTheEdge(g: Ink, staff: Staff): Staff {
  const most = staff.gap[0] * 4;
  const lined = (x: number): boolean => {
    const l = lineAt(staff, x);
    let n = 0;
    for (let k = 0; k < staff.lines; k++) {
      const y = Math.round(l.top + k * l.gap);
      const at = (d: number): number => g.data[Math.min(g.h - 1, Math.max(0, y + Math.round(d))) * g.w + x];
      if (Math.max(at(-1), at(0), at(1)) > Math.max(40, Math.max(at(-l.gap * 0.4), at(l.gap * 0.4)) + 30)) n++;
    }
    return n >= staff.lines - 1;
  };
  const runsOut = (edge: number, dir: number): boolean => [1, 2, 3].filter((d) => lined(edge + dir * d)).length >= 2;
  return {
    ...staff,
    x0: staff.x0 > 0 && staff.x0 < most && runsOut(0, 1) ? 0 : staff.x0,
    x1: staff.x1 < g.w - 1 && g.w - staff.x1 < most && runsOut(g.w - 1, -1) ? g.w - 1 : staff.x1,
  };
}

/** The staff with its exact ends. It was found in steps, and starts late where a wrong line next to it was first seen. */
export function toItsEnds(g: Ink, staff: Staff): Staff {
  /** The second palest of the lines at this point. */
  const ink = (x: number): number => {
    const l = lineAt(staff, x);
    return Array.from({ length: staff.lines }, (_, k) => {
      const y = Math.round(l.top + k * l.gap);
      return Math.max(...[-1, 0, 1].map((d) => g.data[(y + d) * g.w + x] ?? 0));
    }).sort((a, b) => a - b)[1];
  };
  const all: number[] = [];
  for (let x = staff.x0; x < staff.x1; x += 7) all.push(ink(x));
  const enough = Math.max(20, all.sort((a, b) => a - b)[all.length >> 1] * 0.45);
  const inked = (x: number): boolean => ink(x) > enough;
  const most = Math.round(staff.gap[0] * 12);
  let { x0, x1 } = staff;
  if (inked(x0)) while (x0 > 0 && staff.x0 - x0 < most && inked(x0 - 1)) x0--;
  else while (x0 - staff.x0 < most && !inked(x0)) x0++;
  if (inked(x1)) while (x1 < g.w - 1 && x1 - staff.x1 < most && inked(x1 + 1)) x1++;
  else while (staff.x1 - x1 < most && !inked(x1)) x1--;
  // Too faint or broken to tell.
  if (x0 - staff.x0 >= most) x0 = staff.x0;
  if (staff.x1 - x1 >= most) x1 = staff.x1;
  return { ...staff, x0, x1 };
}

/**
 * The staff with its lines where they really are. Next to clefs and ledger lines the spacing is easily a few percent off,
 * and a note high above the staff then lands on the wrong step. Printed lines are straight and evenly spaced, so all the
 * paper-thin ink along them is used at once. On curved paper that doesn't fit, and the staff stays as it was found.
 */
export function straightLines(g: Ink, staff: Staff, all: readonly Staff[]): Staff {
  const n = staff.lines;
  const mid = (staff.x0 + staff.x1) / 2;
  const half = Math.max(1, (staff.x1 - staff.x0) / 2);
  const middle = (list: readonly number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1];
  const own = middle(staff.gap);
  // The staves of a page are mostly equally big.
  const page = middle(all.map((s) => middle(s.gap)));
  const usual = near(own, page, 0.09) ? page : own;
  const points: [k: number, u: number, y: number][] = [];
  for (let x = Math.ceil(staff.x0); x <= staff.x1; x += 2) {
    const l = lineAt(staff, x);
    // From the middle line outwards, where a wrong spacing does the least harm.
    const centre = l.top + ((n - 1) / 2) * l.gap;
    for (let k = 0; k < n; k++) {
      const y = centre + (k - (n - 1) / 2) * usual;
      const from = Math.round(y - usual * 0.42);
      const to = Math.round(y + usual * 0.42);
      let sum = 0;
      let row = 0;
      let dark = 0;
      for (let q = from; q <= to; q++) {
        const v = g.data[q * g.w + x] ?? 0;
        dark = Math.max(dark, v);
        sum += v;
        row += v * q;
      }
      // Beams, heads and stems fill more than a line does.
      if (dark < 60 || sum > dark * Math.max(2.6, usual * 0.3)) continue;
      points.push([k - (n - 1) / 2, (x - mid) / half, row / sum]);
    }
  }
  if (points.length < 60) return staff;
  // y = a + b u + k (c + d u), leaving out what is far off after each round.
  let fit = [0, 0, 0, 0];
  let used = points;
  for (let round = 0; round < 4; round++) {
    const m = Array.from({ length: 4 }, () => new Float64Array(5));
    for (const [k, u, y] of used) {
      const v = [1, u, k, k * u];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) m[i][j] += v[i] * v[j];
        m[i][4] += v[i] * y;
      }
    }
    for (let i = 0; i < 4; i++) {
      if (Math.abs(m[i][i]) < 1e-9) return staff;
      for (let r = 0; r < 4; r++) if (r !== i) {
        const f = m[r][i] / m[i][i];
        for (let c = i; c < 5; c++) m[r][c] -= f * m[i][c];
      }
    }
    fit = m.map((r, i) => r[4] / r[i]);
    const off = usual * (round === 0 ? 0.25 : 0.12);
    const next = points.filter(([k, u, y]) => Math.abs(fit[0] + fit[1] * u + k * (fit[2] + fit[3] * u) - y) < off);
    if (next.length < points.length * 0.8) return staff;
    used = next;
  }
  const gap = staff.xs.map((x) => fit[2] + (fit[3] * (x - mid)) / half);
  if (gap.some((v) => Math.abs(v / usual - 1) > 0.06)) return staff;
  return { ...staff, gap, top: staff.xs.map((x, i) => fit[0] + (fit[1] * (x - mid)) / half - ((n - 1) / 2) * gap[i]) };
}
