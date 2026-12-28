/** A page of ordinary notes, with one instrument or a whole band on it. */
import { placeOnNeck } from '../../app/importer/neck';
import type { ChartBar } from '../../engine/chart';
import { USUAL, type Box, type Sheet, type SheetBar, type SheetNote } from '../sheet';
import { fitBar, type Fit } from '../voices';
import type { Ink } from './bitmap';
import { sample } from './bitmap';
import { readSpans, readStaves, timed, timedPlain, type Clef, type Event, type StaffNotes } from './notation';
import type { BarLine } from './barlines';
import { lineAt, toItsEnds, type Staff } from './staves';
import { GAP } from './strip';
import type { Net } from './net';
import { isHead, type Reading } from './symbols';
import { findThrees, markThirds, notThrees } from './threes';

export interface BarNotes {
  events: Event[];
  box: Box;
  x0: number;
  x1: number;
  key?: number;
  small?: number;
}
export interface PartStaff {
  clef: Clef | null;
  drums: boolean;
  key: number;
  /** What stands left of the staff, small, to find the same instrument in the next line. */
  label: number[] | null;
  labelBox: Box | null;
  bars: BarNotes[];
}
export interface SystemNotes {
  staves: PartStaff[];
  /** `double`: a double line or a repeat sign comes after it. */
  bars: { meter?: [number, number]; repeatStart?: boolean; repeatEnd?: boolean; double?: boolean }[];
}
/** Everything read from one page, before the parts are put together over all pages. */
export interface PageNotes {
  systems: SystemNotes[];
  bpm?: number;
}

/** Which staves are played together: those joined by a line at the left. Pages side by side are read one after the other. */
export function systemsOf(page: Ink, staves: readonly Staff[]): Staff[][] {
  const columns: Staff[][] = [];
  for (const s of [...staves].sort((a, b) => a.top[0] - b.top[0])) {
    const own = columns.find((c) => c.some((o) => Math.min(o.x1, s.x1) - Math.max(o.x0, s.x0) > Math.min(o.x1 - o.x0, s.x1 - s.x0) * 0.4));
    if (own) own.push(s);
    else columns.push([s]);
  }
  columns.sort((a, b) => a[0].x0 - b[0].x0);
  const out: Staff[][] = [];
  for (const column of columns) column.forEach((s, i) => {
    if (i > 0 && joined(page, column[i - 1], s)) out[out.length - 1].push(s);
    else out.push([s]);
  });
  return out;
}

/** No note stands between the lines of the next staff: how far to look, in line distances. */
function room(upper: Staff | undefined, lower: Staff | undefined, staff: Staff): number {
  if (!upper || !lower) return 8.5;
  const ends = upper.top.map((y, i) => y + (upper.lines - 1) * upper.gap[i]);
  return Math.min(8.5, Math.max(...ends.map((y, i) => (lower.top[i] ?? lower.top[0]) - y)) / staff.gap[0] + 0.3);
}

function joined(page: Ink, first: Staff, second: Staff): boolean {
  const a = toItsEnds(page, first);
  const b = toItsEnds(page, second);
  const gap = a.gap[0];
  if (Math.abs(a.x0 - b.x0) > gap * 2.5) return false;
  // Brackets around some of the staves can stand further left than the line that joins all.
  const y0 = lineAt(a, a.x0).top + (a.lines - 1) * a.gap[0];
  const y1 = lineAt(b, b.x0).top;
  // Upright, a bit slanted, or along the starts of the two staves, as on a photo.
  for (const lean of [0, -0.015, 0.015, (b.x0 - a.x0) / (y1 - y0)]) for (let off = -gap * 2.2; off <= gap * 2.2; off += 0.5) {
    let on = 0;
    let n = 0;
    for (let y = y0 + 1; y < y1 - 1; y++) {
      const x = a.x0 + (y - y0) * lean + off;
      n++;
      if (Math.max(sample(page, x, y), sample(page, x + 0.7, y)) > 55) on++;
    }
    if (on > n * 0.94) return true;
  }
  return false;
}

export function* readNotes(page: Ink, staves: readonly Staff[], pageNumber: number, print: Net): Reading<PageNotes> {
  const systems: SystemNotes[] = [];
  const groups = systemsOf(page, staves);
  const order = groups.flat();
  const heads = yield* readStaves(page, order.map((staff) => ({ staff, above: 6, below: 6, head: true })));
  const drums = new Set(heads.filter((h) => h.clef?.kind === 'P').map((h) => h.staff));
  const full = yield* readStaves(page, groups.flatMap((group) => group.map((staff, i) => ({
    staff,
    above: room(group[i - 1], staff, staff),
    below: room(staff, group[i + 1], staff),
  }))).filter((a) => !drums.has(a.staff)));
  for (const group of groups) {
    const read = group.map((staff): StaffNotes & { drums: boolean } => {
      const own = drums.has(staff);
      return { ...(own ? heads : full).find((r) => r.staff === staff)!, drums: own };
    });
    // An 8 between two staves belongs to the clef above it.
    read.forEach((r, i) => {
      if (i > 0 && r.clef?.octave === 1 && (read[i - 1].clef?.octave ?? 0) < 0) r.clef = { ...r.clef, octave: 0 };
    });
    const lines = commonLines(read);
    const spansOf = read.map((r) => (r.drums ? [] : readSpans(r, lines.map((l): BarLine => ({ ...l, x: r.strip.fromPageX(l.x) })), pageNumber)));
    const rests = new Set(spansOf.flat().flatMap((s) => s.events.filter((e) => e.heads.length === 0)));
    sortHeads(spansOf.map((spans) => spans.flatMap((s) => s.events)), group);
    for (const spans of spansOf) for (const s of spans) s.events = s.events.filter((e) => e.heads.length > 0 || rests.has(e));
    read.forEach((r, i) => {
      if (r.drums) return;
      const y0 = r.strip.top + r.shift;
      const threes = findThrees(r.strip, y0, r.from, spansOf[i].flatMap((s) => s.events), print);
      if (threes.length > 0) for (const s of spansOf[i]) {
        s.events = notThrees(s.events, threes, y0);
        markThirds(s.events, threes, y0);
      }
    });
    const parts = read.map((r, i): PartStaff => {
      const spans = spansOf[i];
      const label = labelOf(page, r.staff, pageNumber);
      return { clef: r.clef, drums: r.drums, key: r.key, label: label?.thumb ?? null, labelBox: label?.box ?? null, bars: spans.map((s) => ({ events: s.events, box: s.box, x0: s.x0, x1: s.x1, key: s.key, small: s.small })) };
    });
    const count = Math.max(0, ...parts.map((p) => p.bars.length));
    const bars = Array.from({ length: count }, (_, b): SystemNotes['bars'][number] => {
      const meters = [...(b === 0 ? read.map((r) => r.meter) : []), ...spansOf.map((s) => s[b]?.meter)].filter((m): m is [number, number] => !!m);
      const meter = most(meters.map((m) => m.join('/')));
      const wanted = meters.length * 2 >= read.filter((r) => !r.drums).length || read.length === 1;
      return {
        ...(meter && wanted ? { meter: meter.split('/').map(Number) as [number, number] } : {}),
        ...(spansOf.some((s) => s[b]?.repeatStart) ? { repeatStart: true } : {}),
        ...(spansOf.some((s) => s[b]?.line?.end) ? { repeatEnd: true } : {}),
        ...(spansOf.some((s) => s[b]?.line && (s[b].line!.double || s[b].line!.end || s[b].line!.start)) ? { double: true } : {}),
      };
    });
    systems.push({ staves: parts, bars });
  }
  return { systems };
}

/**
 * Low notes of one instrument can hang down as far as the high notes of the next, and are then read with both. They belong
 * to the staff they, or the rest of their chord, are closest to.
 */
function sortHeads(events: readonly Event[][], staves: readonly Staff[]): void {
  const middle = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  /** Line distances between a point and the lines of a staff; 0 is in between them. */
  const away = (s: Staff, p: { x: number; y: number }): number => {
    const { top, gap } = lineAt(s, p.x);
    return Math.max(0, (top - p.y) / gap, (p.y - top - (s.lines - 1) * gap) / gap);
  };
  // What stands between the lines of another staff is that staff's.
  events.forEach((own, i) => {
    for (const e of own) if (e.heads.length > 0) e.heads = e.heads.filter((h) => h.lines > 0.25 && !staves.some((s, k) => k !== i && away(s, middle(h.box)) < 0.3));
  });
  for (let i = 0; i + 1 < staves.length; i++) {
    for (const a of events[i]) for (const b of events[i + 1]) {
      if (Math.abs(middle((a.heads[0] ?? { box: { x: -1e6, y: 0, w: 0, h: 0 } }).box).x - middle((b.heads[0] ?? { box: { x: 1e6, y: 0, w: 0, h: 0 } }).box).x) > staves[i].gap[0] * 4) continue;
      const near = staves[i].gap[0] * 0.75;
      const twice = a.heads.filter((h) => b.heads.some((o) => {
        const p = middle(h.box);
        const q = middle(o.box);
        return Math.abs(p.x - q.x) < near && Math.abs(p.y - q.y) < near;
      }));
      if (twice.length === 0) continue;
      const far = (e: Event, s: Staff): [number, number] => {
        const all = e.heads.map((h) => away(s, middle(h.box)));
        return [Math.min(...all), all.reduce((p, q) => p + q, 0) / all.length];
      };
      const [a0, a1] = far(a, staves[i]);
      const [b0, b1] = far(b, staves[i + 1]);
      // Halfway in between, the stem tells: it points towards the staff.
      const up = (a.stem ?? b.stem)?.up;
      const half = Math.abs(a0 - b0) <= 0.6 && up !== undefined && Math.abs(a1 - b1) <= 0.6;
      // Best of all are the short lines that lead back to the staff.
      const linesOf = (e: Event, o: Event): number => {
        const own = e.heads.filter((h) => o.heads.some((q) => Math.hypot(middle(h.box).x - middle(q.box).x, middle(h.box).y - middle(q.box).y) < near * 1.4));
        return own.reduce((p, q) => p + q.lines, 0) / Math.max(1, own.length);
      };
      const more = linesOf(a, b) - linesOf(b, a);
      const lose = Math.abs(more) > 0.25 ? (more > 0 ? b : a) : half ? (up ? b : a) : a0 - b0 > 0.3 || (Math.abs(a0 - b0) <= 0.3 && a1 > b1) ? a : b;
      const spots = twice.map((h) => middle(h.box));
      lose.heads = lose.heads.filter((h) => {
        const p = middle(h.box);
        return !spots.some((q) => Math.abs(p.x - q.x) < near && Math.abs(p.y - q.y) < near);
      });
    }
  }
}

const most = (xs: readonly string[]): string | undefined => {
  const count = new Map<string, number>();
  for (const x of xs) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/** Bar lines go through every staff of a line. A stem as tall as the staff doesn't. Positions are those of the page. */
function commonLines(read: readonly StaffNotes[]): BarLine[] {
  const all: { x: number; staff: number; line: BarLine; stem: boolean }[] = [];
  read.forEach((r, staff) => {
    const heads = r.symbols.filter((s) => isHead(s.kind) && s.kind !== 'w' && s.row >= -2 && s.row <= 10);
    for (const line of r.lines) {
      // On either side of a head, or right through a stack of them.
      const stem = heads.some((s) => Math.abs(s.x - line.x) < GAP * 0.96);
      all.push({ x: r.strip.toPage(line.x, r.strip.top + 2 * GAP).x, staff, line, stem });
    }
  });
  all.sort((a, b) => a.x - b.x);
  const gap = read[0].staff.gap[0];
  const groups: (typeof all)[] = [];
  for (const l of all) {
    const last = groups[groups.length - 1];
    if (last && l.x - last[0].x < gap * 0.8) last.push(l);
    else groups.push([l]);
  }
  return groups.filter((g) => {
    // Notes at the same time in several parts have their stems right above each other. No head is next to a bar line.
    const staves = new Set(g.filter((l) => !l.stem).map((l) => l.staff)).size;
    return read.length === 1 ? !g[0].stem : staves >= Math.max(2, read.length * 0.45);
  }).map((g) => {
    const xs = g.map((l) => l.x).sort((a, b) => a - b);
    const many = (f: (l: BarLine) => boolean): boolean => g.filter((l) => f(l.line)).length > (read.length === 1 ? 0 : 1);
    return { x: xs[xs.length >> 1], start: many((l) => l.start), end: many((l) => l.end), double: many((l) => l.double) };
  });
}

const LW = 48;
const LH = 16;
/** The name of the instrument, left of the staff: where it is, and a small copy to compare with others. */
function labelOf(page: Ink, staff: Staff, pageNumber: number): { thumb: number[]; box: Box } | null {
  const gap = staff.gap[0];
  const top = Math.round(staff.top[0] - gap * 0.5);
  const h = Math.round(gap * 5);
  const x1 = Math.round(toItsEnds(page, staff).x0 - gap * 0.3);
  const x0 = Math.max(0, Math.round(x1 - gap * 16));
  const dark = (x: number, y: number): boolean => y >= 0 && y < page.h && page.data[y * page.w + x] > 90;
  // Lines and brackets along the edge aren't part of a name.
  const columns: number[] = [];
  for (let x = x0; x < x1; x++) {
    let n = 0;
    for (let y = top; y < top + h; y++) if (dark(x, y)) n++;
    columns.push(n > h * 0.75 ? 0 : n);
  }
  let to = columns.length - 1;
  while (to >= 0 && columns[to] === 0) to--;
  if (to < 0) return null;
  let from = to;
  let paper = 0;
  for (let x = to; x >= 0; x--) {
    if (columns[x] > 0) {
      from = x;
      paper = 0;
    } else if (++paper > gap * 2) break;
  }
  if (to - from < gap * 0.6) return null;
  const rows: number[] = [];
  for (let y = top; y < top + h; y++) {
    let n = 0;
    for (let x = from; x <= to; x++) if (columns[x] > 0 && dark(x0 + x, y)) n++;
    if (n > 0) rows.push(y);
  }
  if (rows.length < 3) return null;
  const box = { page: pageNumber, x: x0 + from, y: rows[0], w: to - from + 1, h: rows[rows.length - 1] - rows[0] + 1 };
  // Same scale for all, in staff heights, so that long and short names stay apart.
  const thumb: number[] = [];
  const unit = (gap * 12) / LW;
  for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) {
    let v = 0;
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const x = box.x + (i + a) * unit;
      const y = box.y + (j + b) * unit;
      if (x < box.x + box.w && y < box.y + box.h) v += sample(page, x, y);
    }
    thumb.push(Math.round(v / 4));
  }
  return { thumb, box };
}

export interface ScorePart {
  /** Where its name is on the page. */
  label: Box | null;
  name?: string;
  clef: Clef | null;
  /** How many notes it has. */
  notes: number;
  sheet: Sheet;
  /** Every note that starts, as it sounds going by the clef, before anything is moved to fit the neck. */
  heard: { bar: number; at: number; len: number; midi: number }[];
}

/** How alike two names look, from -1 to 1. */
function alike(a: readonly number[], b: readonly number[]): number {
  let best = -1;
  const mean = (v: readonly number[]): number => v.reduce((p, q) => p + q, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 1; dy++) {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
      const p = a[y * LW + x] - ma;
      const q = (x + dx < 0 || x + dx >= LW || y + dy < 0 || y + dy >= LH ? 0 : b[(y + dy) * LW + x + dx]) - mb;
      ab += p * q;
      aa += p * p;
      bb += q * q;
    }
    best = Math.max(best, ab / Math.sqrt(aa * bb + 1e-6));
  }
  return best;
}

/** The staves of all lines, sorted by who plays them. Instruments that rest are often left out for a line. */
function tracks(systems: readonly SystemNotes[]): (PartStaff | null)[][] {
  const width = Math.max(...systems.map((s) => s.staves.length));
  if (systems.every((s) => s.staves.length === width)) return Array.from({ length: width }, (_, i) => systems.map((s) => s.staves[i]));
  const order: { staves: (PartStaff | null)[] }[] = [];
  systems.forEach((system, k) => {
    const like = (t: (typeof order)[number], s: PartStaff): number => {
      let label = 0;
      let clef = 0;
      let seen = 0;
      for (const o of t.staves) if (o) {
        if (o.label && s.label) label = seen++ === 0 ? alike(o.label, s.label) : Math.max(label, alike(o.label, s.label));
        clef = o.drums === s.drums && o.clef?.kind === s.clef?.kind && o.clef?.octave === s.clef?.octave ? 0.6 : o.drums !== s.drums ? -3 : -0.8;
      }
      return clef + (seen ? (label - 0.55) * 3 : 0.1);
    };
    // Same order in every line: the best way to lay the two lists along each other.
    const n = order.length;
    const m = system.staves.length;
    const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) score[i][j] = Math.max(score[i + 1][j], score[i][j + 1], score[i + 1][j + 1] + like(order[i], system.staves[j]));
    const next: typeof order = [];
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && score[i][j] === score[i + 1][j + 1] + like(order[i], system.staves[j]) && score[i][j] > Math.max(score[i + 1][j], score[i][j + 1]) - 1e-9) {
        next.push({ staves: [...order[i++].staves, system.staves[j++]] });
      } else if (i < n && (j >= m || score[i][j] === score[i + 1][j])) next.push({ staves: [...order[i++].staves, null] });
      else next.push({ staves: [...Array.from({ length: k }, () => null), system.staves[j++]] });
    }
    order.splice(0, order.length, ...next);
  });
  return order.map((t) => t.staves);
}

const STEPS = [0, 2, 4, 5, 7, 9, 11];
const NATURAL_SHARPS = [3, 0, 4, 1, 5, 2, 6];

/** MIDI number of a row, as printed. `signs`: what earlier signs in the bar say. */
function pitchOf(row: number, sign: number | undefined, clef: Clef, key: number, signs: Map<number, number>): number {
  const [step, octave, at] = clef.kind === 'F' ? [3, 3, 2] : clef.kind === 'C' ? [0, 4, clef.row] : [4, 4, 6];
  const place = octave * 7 + step + (at - row);
  const letter = ((place % 7) + 7) % 7;
  if (sign !== undefined) signs.set(row, sign);
  const inKey = key > 0 ? (NATURAL_SHARPS.slice(0, key).includes(letter) ? 1 : 0) : NATURAL_SHARPS.slice(7 + key).includes(letter) && key < 0 ? -1 : 0;
  return 12 * (Math.floor(place / 7) + 1) + STEPS[letter] + (signs.get(row) ?? inKey) + 12 * clef.octave;
}

const PLAIN: Clef = { kind: 'G', row: 6, octave: 0 };
const LOW = USUAL[6][5];
const HIGH = USUAL[6][0] + 17;

/** Puts the pages together and makes a playable sheet of every part. */
export function partsOf(pages: readonly PageNotes[]): ScorePart[] {
  const systems = pages.flatMap((p) => p.systems);
  if (systems.length === 0) return [];
  const beats = metersOf(systems);
  return tracks(systems).flatMap((staves): ScorePart[] => {
    if (staves.every((s) => !s || s.drums)) return [];
    return [partOf(systems, staves, beats)];
  });
}

const beatsOf = ([n, d]: readonly [number, number]): number => (n * 4) / d;

/** The time signature of every bar, and which ones say so themselves. */
function metersOf(systems: readonly SystemNotes[]): { of: [number, number][][]; pickup: boolean } {
  let now: [number, number] | null = null;
  const printed = systems.map((s) => s.bars.map((b) => (now = b.meter ?? now)));
  // What the bars add up to when nobody says.
  const sums: string[] = [];
  const all = systems.map((s, k) => s.bars.map((_, b) => {
    const ends = s.staves.flatMap((p) => {
      const e = p.bars[b]?.events ?? [];
      return e.length === 0 || e.some((q) => q.whole) ? [] : [fitFree(e, printed[k][b]).end];
    });
    const end = Number(most(ends.map(String)) ?? 0);
    if (end > 0) sums.push(String(end));
    return end;
  }));
  const usual = Number(most(sums) ?? 4);
  const eighths = Math.round(usual * 2);
  const own: [number, number] = eighths >= 2 && eighths <= 16 && Math.abs(usual * 2 - eighths) < 0.01 ? (eighths % 2 ? [eighths, 8] : eighths === 6 && inTwo(systems) ? [6, 8] : [eighths / 2, 4]) : [4, 4];
  const of = printed.map((bars) => bars.map((m) => m ?? own));
  const first = all[0]?.[0] ?? 0;
  const pickup = first > 0 && of[0]?.[0] && first < beatsOf(of[0][0]) - 0.01 && all.flat().length > 2;
  if (pickup) {
    const e = Math.round(first * 2);
    if (Math.abs(first * 2 - e) < 0.01 && e > 0) of[0][0] = e % 2 ? [e, 8] : [e / 2, 4];
  }
  // Where a part ends or is repeated, its last bar and the first one of the next part can be short: together they are one.
  const flat = systems.flatMap((s, k) => s.bars.map((info, b) => ({ s, k, b, info })));
  const short = new Map<number, number>();
  flat.forEach(({ s, k, b, info }, i) => {
    if (i === 0) {
      if (pickup) short.set(0, first);
      return;
    }
    if (info.meter || !(info.double || info.repeatStart || flat[i - 1].info.double || i === flat.length - 1)) return;
    const fits = s.staves.flatMap((p) => {
      const e = p.bars[b]?.events ?? [];
      return e.length === 0 ? [] : [e.some((q) => q.whole) ? null : fitFree(e, of[k][b])];
    });
    const end = fits[0]?.end ?? 0;
    if (end <= 0 || end > beatsOf(of[k][b]) - 0.2 || !fits.every((f) => f && f.cost < 0.25 && Math.abs(f.end - end) < 0.01)) return;
    if (Math.abs(end * 4 - Math.round(end * 4)) < 0.01) short.set(i, end);
  });
  for (const [i, end] of short) {
    const { k, b } = flat[i];
    if (i === 0 || ![...short].some(([o, part]) => o !== i && Math.abs(end + part - beatsOf(of[k][b])) < 0.01)) continue;
    const n = Math.round(end * 4);
    of[k][b] = n % 4 === 0 ? [n / 4, 4] : n % 2 === 0 ? [n / 2, 8] : [n, 16];
  }
  return { of, pickup: !!pickup };
}

/** Three quarters or six eighths: do notes and beams keep to the middle of the bar, or run across it? */
function inTwo(systems: readonly SystemNotes[]): boolean {
  let six = 0;
  let three = 0;
  for (const s of systems) for (const staff of s.staves) for (const bar of staff.bars) {
    if (bar.events.length < 2 || bar.events.some((e) => e.whole)) continue;
    const fit = fitNotes(bar.events, 3);
    if (fit.cost > 0.75) continue;
    let from = -1;
    bar.events.forEach((e, i) => {
      if (from < 0) from = fit.at[i];
      if (e.beam) return;
      const to = fit.at[i] + fit.len[i];
      if (from < 1.49 && to > 1.51) {
        if (to - from < 2.99) three++;
      } else if ((from < 0.99 && to > 1.01 && to > 1.49) || (from > 1.49 && from < 1.99 && to > 2.01)) six += from > 1.49 ? 1 : 0.5;
      from = -1;
    });
  }
  return six > three * 1.5 && six >= 2;
}

/** When each note of a bar starts. A small 3 can also be a finger: if the bar only adds up without triplets, it is. */
function fitNotes(events: readonly Event[], beats: number): Fit {
  const fit = fitBar(events.map(timed), beats, GAP * 1.1);
  if (fit.cost < 0.3 || !events.some((e) => e.third)) return fit;
  const other = fitBar(events.map(timedPlain), beats, GAP * 1.1);
  return other.cost < fit.cost - 0.1 ? other : fit;
}

/** The same for a bar that may be shorter than `meter`. */
function fitFree(events: readonly Event[], meter?: [number, number] | null): Fit {
  const fit = fitBar(events.map(timed), null, GAP * 1.1);
  if (!events.some((e) => e.third && e.plain)) return fit;
  const other = fitBar(events.map(timedPlain), null, GAP * 1.1);
  const full = [fit, other].find((f) => meter && f.cost < 0.3 && Math.abs(f.end - beatsOf(meter)) < 0.01);
  return full ?? (other.cost <= fit.cost + 0.1 ? other : fit);
}

interface Played { at: number; len: number; midi: number; box: Box; doubt?: string; bar: number; goes?: number }

function partOf(systems: readonly SystemNotes[], staves: readonly (PartStaff | null)[], meters: ReturnType<typeof metersOf>): ScorePart {
  const bars: SheetBar[] = [];
  const played: Played[] = [];
  const remarks = new Set<string>();
  const known = staves.filter((s): s is PartStaff => !!s && !!s.clef);
  const first = known[0]?.clef ?? PLAIN;
  // The little number under a clef is easily missed or misread, but it is the same in every line.
  const clef: Clef = { ...first, octave: Number(most(known.filter((s) => s.clef!.kind === first.kind).map((s) => String(s.clef!.octave))) ?? 0) as Clef['octave'] };
  let holding: Played[] = [];
  systems.forEach((system, k) => {
    const staff = staves[k];
    // All instruments of a line share the key, so the most common reading wins.
    let key = Number(most(system.staves.filter((s) => !s.drums && s.clef).map((s) => String(s.key))) ?? 0);
    const own = staff?.clef && staff.clef.kind !== clef.kind ? staff.clef : { ...(staff?.clef ?? clef), octave: clef.octave };
    system.bars.forEach((info, b) => {
      const meter = meters.of[k][b];
      const from = staff?.bars[b];
      const keys = system.staves.map((s) => s.bars[b]?.key).filter((v): v is number => v !== undefined);
      if (keys.length * 2 > system.staves.filter((s) => !s.drums).length) key = Number(most(keys.map(String)));
      const box = from?.box ?? system.staves.find((s) => s.bars[b])?.bars[b].box;
      const bar: SheetBar = { x0: from?.x0 ?? 0, x1: from?.x1 ?? 1, notes: [], chords: [], meter, ...(box ? { box } : {}), fixed: [] };
      if (b === 0) bar.head = true;
      if (info.repeatStart) bar.repeatStart = true;
      if (info.repeatEnd) bar.repeatEnd = 2;
      const index = bars.push(bar) - 1;
      const events = from?.events ?? [];
      const fit = fitNotes(events, beatsOf(meter));
      const unsure = fit.cost > 0.75;
      const signs = new Map<number, number>();
      const now: Played[] = [];
      events.forEach((e, i) => {
        const at = fit.at[i];
        for (const head of e.heads) {
          const midi = pitchOf(head.row, head.sign, own, key, signs);
          // Held over from the line before: the bow is cut in two.
          const over = b === 0 && k > 0 && at < 0.01 && holding.some((p) => p.midi === midi && Math.min(255, p.goes ?? 0) + Math.min(255, head.comes ?? 0) > 200);
          if (head.tied || over) {
            const before = [...holding, ...now].reverse().find((p) => p.midi === midi || Math.abs(p.midi - midi) === 1);
            if (before) {
              if (before.bar === index) before.len = Math.max(before.len, at + fit.len[i] - before.at);
              continue;
            }
          }
          const doubt = head.p < 0.8 ? 'I’m not sure about this note.' : unsure ? 'The note lengths of this bar don’t add up the way I read them.' : undefined;
          now.push({ at, len: fit.len[i], midi, box: head.box, bar: index, goes: head.goes, ...(doubt ? { doubt } : {}) });
        }
      });
      // Two voices can meet on one note; it is played once.
      now.splice(0, now.length, ...now.filter((p, i) => {
        const same = now.findIndex((q) => q.midi === p.midi && Math.abs(q.at - p.at) < 0.01);
        if (same < i) now[same].len = Math.max(now[same].len, p.len);
        return same === i;
      }));
      played.push(...now);
      if (now.length || events.length) holding = now;
    });
  });

  // Guitar music is printed an octave higher than it sounds. What doesn't fit the neck moves by whole octaves.
  const base = clef.kind === 'G' && clef.octave === 0 ? -12 : 0;
  const outside = (s: number): number => played.filter((p) => p.midi + s < LOW || p.midi + s > HIGH).length;
  const shift = [0, 12, -12, 24, -24].map((s) => ({ s: base + s, cost: outside(base + s) + Math.abs(s) * played.length * 0.002 })).sort((a, b) => a.cost - b.cost)[0].s;
  if (shift !== base) remarks.add(`This part lies ${shift > base ? 'below' : 'above'} what a guitar can play, so I moved it ${Math.abs(shift - base) === 12 ? 'an octave' : 'two octaves'} ${shift > base ? 'up' : 'down'}.`);
  const chart = bars.map((_, b): ChartBar => ({ notes: played.filter((p) => p.bar === b).map((p) => ({ at: p.at, len: p.len, string: 0, fret: p.midi + shift, from: p }) as ChartBar['notes'][number] & { from: Played }) }));
  const lost = placeOnNeck(chart);
  const small = systems.reduce((sum, _, k) => sum + (staves[k]?.bars.reduce((n, b) => n + (b.small ?? 0), 0) ?? 0), 0);
  if (small) remarks.add(`Small grace notes aren't played. I left out ${small === 1 ? 'one' : small}.`);
  if (lost.size) remarks.add(`Some chords were too wide for one hand, so I left out notes in ${lost.size === 1 ? 'one bar' : `${lost.size} bars`}.`);
  chart.forEach((bar, b) => {
    const notes = (bar.notes as (ChartBar['notes'][number] & { from: Played })[]).map((n): SheetNote & { at: number } => ({
      at: n.at, line: n.string, fret: n.fret, x: n.from.box.x, w: n.from.box.w, box: n.from.box, len: n.len, ...(n.from.doubt ? { doubt: n.from.doubt } : {}),
    }));
    bars[b].notes = notes.map(({ at: _, ...n }) => n);
    const times = [...new Set(notes.map((n) => n.at))].sort((p, q) => p - q);
    const flat = bars[b].notes;
    bars[b].fixed = times.map((at) => ({ at, notes: flat.filter((_, q) => notes[q].at === at) }));
  });
  const usual = most(bars.map((b) => b.meter!.join('/')))!;
  for (const b of bars) if (b.meter!.join('/') === usual) delete b.meter;
  const label = staves.find((s) => s?.labelBox)?.labelBox ?? null;
  return { label, clef: known.length ? clef : null, notes: played.length, sheet: { spacing: 'engraved', meter: usual.split('/').map(Number) as [number, number], bars, remarks: [...remarks] }, heard: played.map(({ bar, at, len, midi }) => ({ bar, at, len, midi: midi + base })) };
}

/** The part a guitarist most likely wants: the guitar clef with the small 8, then whatever has most to play. */
export function likely(parts: readonly ScorePart[]): number {
  const score = (p: ScorePart): number => p.notes * (p.clef?.octave === -1 ? 3 : p.clef?.octave === -2 ? 2 : p.clef?.kind === 'G' ? 1 : 0.6);
  return parts.reduce((best, p, i) => (score(p) > score(parts[best]) ? i : best), 0);
}
