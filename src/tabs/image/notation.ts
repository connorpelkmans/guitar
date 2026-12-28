/** Reads one staff of ordinary notes: which notes start together, how long they last, which are held from before. */
import type { Box } from '../sheet';
import { findBarLines, type BarLine } from './barlines';
import type { Staff } from './staves';
import { beamBetween, beamOnLine, beamsAt, flagsAt, lineWidth, runIn, tipStrokes } from './stems';
import type { Timed } from '../voices';
import { GAP, cutStrip, leanIn, lineDark, nudge, type Strip } from './strip';
import type { Ink } from './bitmap';
import { isClef, isHead, isRest, isSign, type Reading, type Sym } from './symbols';

export interface Head {
  /** Half line distances down from the top line. */
  row: number;
  /** Share of the short lines it needs that are there. */
  lines: number;
  /** -1, 0, 1 as printed right before it. */
  sign?: number;
  x: number;
  p: number;
  box: Box;
  /** Held from the note before: nothing new is played. */
  tied?: boolean;
  /** How clearly a bow comes from the line before, or goes on to the next one; 0 to 255. */
  comes?: number;
  goes?: number;
}

/** Notes on one stem, or a rest. */
export interface Event {
  x: number;
  heads: Head[];
  /** Length in quarter notes, and what it costs to believe it. */
  options: [len: number, cost: number][];
  stem?: { x: number; from: number; to: number; up: boolean; strokes: number; flags?: number };
  /** Joined to the next event by a beam. */
  beam?: boolean;
  /** Lasts as long as the bar, whatever that is. */
  whole?: boolean;
  /** Part of a triplet, going by the 3 that is printed with it. */
  third?: boolean;
  /** `options` before that, if the 3 can be the number of a finger. A 6 can't. */
  plain?: Event['options'];
  dots: number;
}

export const timed = (e: Event): Timed => ({ x: e.x, options: e.options, whole: e.whole, rest: e.heads.length === 0, beam: e.beam, up: e.stem?.up, third: e.third });
/** As if a 3 above it were the number of a finger. */
export const timedPlain = (e: Event): Timed => timed({ ...e, third: !!e.third && !e.plain, options: e.plain ?? e.options });

export interface Span {
  x0: number;
  x1: number;
  line: BarLine | null;
  events: Event[];
  meter?: [number, number];
  /** Signs that stand alone: the key changes here. */
  key?: number;
  box: Box;
  repeatStart?: boolean;
  /** How many grace notes there are. They aren't read any further. */
  small?: number;
}

export type ClefKind = 'G' | 'F' | 'C' | 'P';
export interface Clef { kind: ClefKind; row: number; octave: -2 | -1 | 0 | 1 }

export interface StaffNotes {
  staff: Staff;
  strip: Strip;
  shift: number;
  symbols: Sym[];
  clef: Clef | null;
  /** Sharps are positive, flats negative. */
  key: number;
  meter?: [number, number];
  /** Where the music begins, after clef, key and time signature. */
  from: number;
  lines: BarLine[];
}

const SHARPS = [0, 3, -1, 2, 5, 1, 4];
const FLATS = [4, 1, 5, 2, 6, 3, 7];
const signOf: Record<string, number> = { '#': 1, f: -1, n: 0 };

/** The number of sharps or flats a row of signs stands for, and how well it fits the usual pattern. */
function keyFrom(signs: readonly Sym[], clef: Clef | null): number {
  if (signs.length === 0) return 0;
  const sharps = signs.filter((s) => s.kind === '#').length;
  const kind = sharps * 2 >= signs.length ? '#' : 'f';
  const own = signs.filter((s) => s.kind === kind);
  const shift = !clef || clef.kind === 'G' ? 0 : clef.kind === 'F' ? 2 : clef.row === 4 ? 1 : clef.row === 2 ? -1 : 0;
  let best = { n: 0, score: 0 };
  for (let n = 1; n <= 7; n++) {
    const want = (kind === '#' ? SHARPS : FLATS).slice(0, n).map((r) => r + shift);
    // A sign can be missed or stand a row off, but their number and order say enough.
    const hit = own.filter((s) => want.some((r) => (r - s.row) % 7 === 0)).length;
    const score = hit * 2 - Math.abs(own.length - n) * 1.2 - (n - Math.min(n, hit)) * 0.3;
    if (score > best.score) best = { n, score };
  }
  return kind === '#' ? best.n : -best.n;
}

export interface Ask {
  staff: Staff;
  /** How far to look above and below, in line distances. */
  above?: number;
  below?: number;
  /** Only the clef and what is right behind it. */
  head?: boolean;
}

export function* readStaves(page: Ink, asks: readonly Ask[]): Reading<StaffNotes[]> {
  const cuts = asks.map((a) => cutOut(page, a));
  const found = yield cuts.map(({ view: { w, h, data, top, lines }, shift }) => ({ strip: { w, h, data, top, lines }, shift }));
  return cuts.map((c, i) => headOf(asks[i].staff, c.strip, c.shift, found[i]));
}

function cutOut(page: Ink, { staff, above = 8.5, below = 8.5, head = false }: Ask): { strip: Strip; view: Strip; shift: number } {
  const strip = cutStrip(page, staff, Math.max(3, above), Math.max(3, below), leanIn(page, staff));
  const shift = nudge(strip);
  const view = head ? { ...strip, w: Math.min(strip.w, Math.round(strip.fromPageX(staff.x0) + GAP * 9)) } : strip;
  if (view.w !== strip.w) {
    view.data = new Uint8Array(view.w * strip.h);
    for (let y = 0; y < strip.h; y++) view.data.set(strip.data.subarray(y * strip.w, y * strip.w + view.w), y * view.w);
  }
  return { strip, view, shift };
}

/** Clef, key and time signature, then where the music starts. */
function headOf(staff: Staff, strip: Strip, shift: number, symbols: Sym[]): StaffNotes {
  const left = linesFrom(strip, strip.top + shift, strip.fromPageX(staff.x0));
  let clef: Clef | null = null;
  const at = symbols.filter((s) => isClef(s.kind) && s.x < left + GAP * 5).sort((a, b) => b.p - a.p)[0];
  let from = left + GAP * 0.3;
  if (at) {
    // Right below or above the clef. Further up it is the number of the staff above.
    const eights = symbols.filter((s) => (s.kind === 'o8' || s.kind === 'o15') && Math.abs(s.x - at.x) < GAP * 1.6 && s.row > at.row - 13 && s.row < at.row + 9);
    const eight = eights.sort((a, b) => b.row - a.row)[0];
    clef = { kind: at.kind as ClefKind, row: at.row, octave: !eight ? 0 : eight.row < at.row ? (at.kind === 'G' && eight.p > 0.95 ? 1 : 0) : eight.kind === 'o15' ? -2 : -1 };
    from = at.x + GAP * 1.2;
  }
  // Signs one after another right behind the clef are the key. A sign right before a note belongs to that note.
  const music = symbols.filter((s) => (isHead(s.kind) || (isRest(s.kind) && s.kind !== 'r1' && s.kind !== 'r2') || s.kind[0] === 't') && s.x > from);
  const first = Math.min(Infinity, ...music.map((s) => s.x));
  const signs: Sym[] = [];
  let edge = from;
  for (const s of symbols) {
    if (!isSign(s.kind) || s.x < from || s.x > first || s.row < -2 || s.row > 10) continue;
    if (s.x - edge > GAP * (signs.length ? 1.9 : 2.6)) break;
    const next = music.find((m) => m.x > s.x);
    if (next && music.some((m) => isHead(m.kind) && m.row === s.row && m.x > s.x && m.x < Math.min(next.x + GAP * 0.6, s.x + GAP * 1.75)) && signs.length === 0) continue;
    signs.push(s);
    edge = s.x;
  }
  const key = clef ? keyFrom(signs, clef) : 0;
  if (signs.length) from = edge + GAP * 0.6;
  const meter = readTime(symbols, from - GAP, from + GAP * 4);
  if (meter) from = meter.to;
  const lines = findBarLines(strip, shift).filter((l) => l.x > left - GAP && l.x < strip.fromPageX(staff.x1) + GAP * 0.8).flatMap((l): BarLine[] => {
    const digit = (x: number, row: number): boolean => symbols.some((s) => /^t\d/.test(s.kind) && s.p > 0.6 && Math.abs(s.row - row) <= 1 && Math.abs(s.x - x) < GAP * 0.85);
    const own = (x: number): boolean => fromLineToLine(strip, strip.top + shift, x) && !(digit(x, 2) && digit(x, 6));
    if (own(l.x)) return [l];
    const x = l.strokes?.find(own);
    return x === undefined ? [] : [{ x, start: false, end: false, double: false }];
  });
  return { staff, strip, shift, symbols, clef, key, meter: meter?.meter, from, lines };
}

/** Where the lines really begin. In the first row there is often a name or a number before them. */
function linesFrom(strip: Strip, y0: number, left: number): number {
  const { w, h, data } = strip;
  const least = Math.min(80, lineDark(strip, y0 - strip.top) * 0.45);
  const begin = Math.max(0, Math.round(left));
  for (let x = begin; x < Math.min(w, begin + GAP * 24); x += 4) {
    let full = 0;
    for (let k = 0; k < 5; k++) {
      let on = 0;
      for (let c = x; c < x + 40; c += 2) if (c < w && [-2, -1, 0, 1, 2].some((d) => data[Math.max(0, Math.min(h - 1, y0 + k * GAP + d)) * w + c] > least)) on++;
      if (on >= 18) full++;
    }
    if (full >= 4) return x - begin > GAP ? x : left;
  }
  return left;
}

/** A bar line runs from the top line to the bottom one, or on to the next staff. Stems and stacks of heads end elsewhere. */
function fromLineToLine(strip: Strip, y0: number, x: number): boolean {
  const { w, h, data } = strip;
  const least = Math.min(80, lineDark(strip, y0 - strip.top) * 0.45);
  const fits = (over: number): boolean => Math.abs(over) < GAP * 0.45 || over > GAP * 5.2;
  for (const d of [0, -1, 1, -2, 2, -3, 3]) {
    const c = Math.round(x) + d;
    if (c < 1 || c >= w - 1) continue;
    const ink = (y: number): number => (y < 0 || y >= h ? 0 : Math.max(data[y * w + c], (data[y * w + c - 1] + data[y * w + c + 1]) / 2));
    const on = (y: number): boolean => ink(y) > least;
    /** A bow can touch the end of the line. It goes on to both sides, and is a lot thinner than a beam. */
    const bow = (y: number, dir: 1 | -1): boolean => {
      let n = 0;
      for (let k = y, off = 0; off < 3 && n < 9; k += dir) {
        const v = ink(k);
        if (v > least && Math.min(data[k * w + Math.max(0, c - 6)], data[k * w + Math.min(w - 1, c + 6)]) > v * 0.5) n++;
        else off++;
      }
      return n > 0 && n < 7;
    };
    let from = y0 + 2 * GAP;
    let to = from;
    while (on(from - 1)) from--;
    while (on(to + 1)) to++;
    if (y0 - from > GAP * 0.4 && y0 - from < GAP * 1.5 && bow(Math.round(y0) - 3, -1)) from = y0;
    if (to - y0 - 4 * GAP > GAP * 0.4 && to - y0 - 4 * GAP < GAP * 1.5 && bow(Math.round(y0) + 4 * GAP + 3, 1)) to = y0 + 4 * GAP;
    if (to - from > GAP * 3.4 && fits(y0 - from) && fits(to - y0 - 4 * GAP)) return true;
  }
  return false;
}

/** Two numbers above each other, or a C. */
function readTime(symbols: readonly Sym[], x0: number, x1: number): { meter: [number, number]; to: number } | null {
  const own = symbols.filter((s) => s.kind[0] === 't' && s.x > x0 && s.x < x1 && s.p > 0.6);
  const letter = own.find((s) => (s.kind === 'tC' || s.kind === 'tI') && Math.abs(s.row - 4) <= 1);
  const number = (row: number): { n: number; to: number } | null => {
    const digits = own.filter((s) => /\d/.test(s.kind) && Math.abs(s.row - row) <= 1).sort((a, b) => a.x - b.x);
    // A bar line next to a number looks like a 1 at times, but not a very clear one.
    if (digits.length === 2) for (const d of digits) if (d.p < 0.85 && digits.some((o) => o.p > d.p + 0.1)) digits.splice(digits.indexOf(d), 1);
    if (digits.length === 0 || digits.length > 2) return null;
    return { n: Number(digits.map((d) => d.kind[1]).join('')), to: digits[digits.length - 1].x };
  };
  const over = number(2);
  const under = number(6);
  if (over && under && [1, 2, 4, 8, 16].includes(under.n) && over.n > 0) return { meter: [over.n, under.n], to: Math.max(over.to, under.to) + GAP * 0.9 };
  if (letter) return { meter: letter.kind === 'tC' ? [4, 4] : [2, 2], to: letter.x + GAP * 1.2 };
  return null;
}

/** Everything between two bar lines, note by note. */
export function readSpans(s: StaffNotes, lines: readonly BarLine[], pageNumber: number): Span[] {
  const { strip, shift, symbols } = s;
  const y0 = strip.top + shift;
  const end = strip.fromPageX(s.staff.x1);
  const events = eventsIn(s, lines, pageNumber);
  const out: Span[] = [];
  let x0 = s.from;
  let open = !!lines[0] && lines[0].x < s.from && lines[0].start;
  const close = (x1: number, line: BarLine | null): void => {
    const time = out.length ? readTime(symbols, x0, x0 + GAP * 6) : null;
    const own = events.filter((e) => e.x >= x0 && e.x < x1 && !(time && e.x < time.to));
    const a = strip.toPage(x0, y0 - GAP);
    const b = strip.toPage(x1, y0 + 5 * GAP);
    const span: Span = { x0: time ? time.to : x0, x1, line, events: own, box: { page: pageNumber, x: a.x, y: Math.min(a.y, b.y - 1), w: b.x - a.x, h: Math.abs(b.y - a.y) } };
    if (time) span.meter = time.meter;
    const small = symbols.filter((q) => q.kind === 'g' && q.p > 0.8 && q.x >= x0 && q.x < x1).length;
    if (small) span.small = small;
    const firstNote = Math.min(Infinity, ...own.filter((e) => !e.whole).map((e) => e.x));
    const alone = symbols.filter((q) => isSign(q.kind) && q.x > x0 && q.x < Math.min(x0 + GAP * 9, time ? time.to : Infinity, firstNote - GAP * 1.9));
    if (out.length && alone.length >= 2 && alone[0].x < x0 + GAP * 2.4 && alone.every((q, i) => i === 0 || q.x - alone[i - 1].x < GAP * 1.9)) span.key = keyFrom(alone.filter((q) => q.kind !== 'n'), s.clef);
    if (open) span.repeatStart = true;
    open = !!line?.start;
    out.push(span);
    x0 = x1;
  };
  for (const l of lines) {
    if (l.x <= s.from) continue;
    // A repeat sign at the very beginning has no bar before it.
    if (out.length === 0 && l.start && !l.end && l.x - s.from < GAP * 4 && !events.some((e) => e.x < l.x)) {
      open = true;
      x0 = l.x;
    } else close(l.x, l);
  }
  if (events.some((e) => e.x > x0) && end - x0 > GAP * 2) close(end, null);
  return out;
}

const QUARTERS: Record<string, number> = { r1: 4, r2: 2, r4: 1, r8: 0.5, r16: 0.25, r32: 0.125 };

function eventsIn(s: StaffNotes, lines: readonly BarLine[], pageNumber: number): Event[] {
  const { strip, shift, symbols } = s;
  const { w, h, data } = strip;
  const y0 = strip.top + shift;
  const yOf = (row: number): number => y0 + (row * GAP) / 2;
  const some = symbols.filter((q) => isHead(q.kind) && q.kind !== 'g' && q.x > s.from);
  const small = symbols.filter((q) => q.kind === 'g');
  const nearLine = (x: number): boolean => lines.some((l) => Math.abs(l.x - x) < 2.5);

  // In small print a stem can be much paler than the lines, when it falls between two pixels.
  const faint = Math.max(40, Math.min(95, lineDark(strip, shift) * 0.42));
  // Flags in small print can look like the hollow head of a half note. But they are at the end of the stem of a solid one.
  // So can the gap between two beams, on either side of the stem.
  const heads = some.filter((q) => q.kind !== 'h' || !some.some((o) => {
    if (o.kind !== 'b' || Math.abs(o.row - q.row) < 3) return false;
    const down = q.row > o.row;
    if (Math.abs(o.x - q.x) > GAP * 0.7 && Math.abs((o.x - q.x) * (down ? 1 : -1) - 19) > 5) return false;
    for (let d = 6; d <= 13; d++) {
      const r = runIn(strip, Math.round(o.x + (down ? -d : d)), 0, h - 1, (from, to) => from > yOf(o.row) + 6 || to < yOf(o.row) - 6, faint);
      const beyond = r ? (down ? r.to - yOf(q.row) : yOf(q.row) - r.from) : -GAP;
      if (beyond > -GAP * 0.4 && beyond < GAP * 1.7) return true;
    }
    return false;
  }));
  /** The upright stroke through or next to a head, on its right going up or on its left going down. */
  const stemOf = (head: Sym, up: boolean): { x: number; from: number; to: number } | null => {
    const y = yOf(head.row);
    let best: { x: number; from: number; to: number; off: number } | null = null;
    for (let d = 5; d <= 14; d++) {
      const x = Math.round(head.x + (up ? d : -d));
      if (x < 1 || x >= w - 1 || nearLine(x)) continue;
      const r = runIn(strip, x, 0, h - 1, (from, to) => from > y + 6 || to < y - 6, faint);
      if (!r) continue;
      const reach = up ? y - r.from : r.to - y;
      if (reach < GAP * 1.9) continue;
      // It sticks out beyond the whole chord. The edges of heads right above each other look like a stroke as well.
      const chord = heads.filter((q) => Math.abs(q.x - head.x) < GAP * 0.4 && yOf(q.row) > r.from - 4 && yOf(q.row) < r.to + 4).map((q) => yOf(q.row));
      if ((up ? Math.min(...chord, y) - r.from : r.to - Math.max(...chord, y)) < GAP * 1.4) continue;
      // Beams make it look longer on one side only, so length alone doesn't decide.
      const off = Math.abs(d - 9.5);
      const far = best ? (up ? y - best.from : best.to - y) : 0;
      // Only this way counts: on the other side hang the flags of a second stem.
      if (!best || reach > far + 3 || (reach > far - 3 && off < best.off)) best = { x, ...r, off };
    }
    return best && { x: best.x, from: best.from, to: best.to };
  };
  interface Group { heads: Sym[]; stem: { x: number; from: number; to: number; up: boolean } | null }
  const groups: Group[] = [];
  const bare: Sym[] = [];
  const join = (head: Sym, stem: { x: number; from: number; to: number }, up: boolean): void => {
    const same = groups.find((g) => g.stem && g.stem.up === up && Math.abs(g.stem.x - stem.x) <= 3 && Math.min(g.stem.to, stem.to) - Math.max(g.stem.from, stem.from) > GAP);
    if (same) {
      if (!same.heads.includes(head)) same.heads.push(head);
      same.stem!.from = Math.min(same.stem!.from, stem.from);
      same.stem!.to = Math.max(same.stem!.to, stem.to);
    } else groups.push({ heads: [head], stem: { ...stem, up } });
  };
  for (const head of heads) {
    if (head.kind === 'w') {
      bare.push(head);
      continue;
    }
    const up = stemOf(head, true);
    const down = stemOf(head, false);
    if (!up && !down) {
      // The stroke through the flag of a grace note is no muted note.
      if (head.kind === 'x' && small.some((q) => head.x > q.x && head.x < q.x + GAP * 1.6 && q.row - head.row > 1 && q.row - head.row < 8)) continue;
      bare.push(head);
      continue;
    }
    const y = yOf(head.row);
    const upTall = up ? y - up.from : 0;
    const downTall = down ? down.to - y : 0;
    // The stem of a neighbour can come close. One of its own sits right at the edge.
    if (up && down) {
      const own = (st: { x: number }): number => Math.abs(Math.abs(st.x - head.x) - 9.5);
      // Another head further along a stem is reason enough for that stem to be there.
      const others = (st: { from: number; to: number }, dir: 1 | -1): number => (heads.some((q) => q !== head && Math.abs(q.x - head.x) < GAP * 0.4 && (yOf(q.row) - y) * dir > 4 && yOf(q.row) > st.from - 4 && yOf(q.row) < st.to + 4) ? 4 : 0);
      // Outside the staff some printers make them quite short.
      const upCost = own(up) + (upTall < GAP * 2.2 ? 2 : 0) + others(up, -1);
      const downCost = own(down) + (downTall < GAP * 2.2 ? 2 : 0) + others(down, 1);
      if (upTall > GAP * 2.2 && downTall > GAP * 2.2 && own(up) < 2 && own(down) < 2 && upCost < 4 && downCost < 4) {
        join(head, up, true);
        join(head, down, false);
      } else if (upCost <= downCost) join(head, up, true);
      else join(head, down, false);
    } else if (up) join(head, up, true);
    else join(head, down!, false);
  }
  // Heads on the wrong side of a stem, where two notes of a chord are neighbours, have found that stem from the other side.
  for (let i = 0; i < groups.length; i++) for (let k = groups.length - 1; k > i; k--) {
    const a = groups[i];
    const b = groups[k];
    if (!a.stem || !b.stem || a.stem.up === b.stem.up || Math.abs(a.stem.x - b.stem.x) > 3) continue;
    if (Math.min(a.stem.to, b.stem.to) - Math.max(a.stem.from, b.stem.from) < Math.min(a.stem.to - a.stem.from, b.stem.to - b.stem.from) * 0.8) continue;
    const [keep, give] = a.heads.length >= b.heads.length ? [a, b] : [b, a];
    for (const head of give.heads) if (!keep.heads.includes(head)) keep.heads.push(head);
    // The end with paper around it is the tip.
    const rows = keep.heads.map((q) => yOf(q.row));
    keep.stem!.up = Math.min(...rows) - keep.stem!.from >= keep.stem!.to - Math.max(...rows);
    groups.splice(groups.indexOf(give), 1);
    if (give === a) {
      i--;
      break;
    }
  }
  // A head with a stem either way belongs to two voices, but its edge also meets the stem of the note right below or above.
  for (const g of groups) if (g.heads.length > 1) {
    const rest = g.heads.filter((q) => !groups.some((o) => o !== g && o.heads.includes(q)));
    if (rest.length) g.heads = rest;
  }
  // Whole notes, and heads whose stem I can't see.
  for (const head of bare) {
    const near = groups.find((g) => !g.stem && Math.abs(g.heads[0].x - head.x) < GAP * 1.35 && (g.heads[0].kind === 'w') === (head.kind === 'w'));
    if (near) near.heads.push(head);
    else {
      const on = head.kind === 'w' ? undefined : groups.find((g) => g.stem && Math.abs(Math.abs(g.stem.x - head.x) - 9.5) < 5 && yOf(head.row) > g.stem.from - GAP && yOf(head.row) < g.stem.to + GAP);
      if (on) on.heads.push(head);
      else groups.push({ heads: [head], stem: null });
    }
  }

  const boxOf = (q: Sym): Box => {
    const a = strip.toPage(q.x - GAP * 0.68, yOf(q.row) - GAP * 0.55);
    const b = strip.toPage(q.x + GAP * 0.68, yOf(q.row) + GAP * 0.55);
    return { page: pageNumber, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  };
  const dots = symbols.filter((q) => q.kind === '.');
  const least = Math.max(4, lineWidth(strip) + 1);
  const out: Event[] = [];
  /** Stems up and down on one head: it belongs to two voices, and is a short note in one and a long one in the other. */
  const twin = (g: Group): Group | undefined => groups.find((o) => o !== g && o.stem && g.stem && o.heads.some((q) => g.heads.includes(q)));
  const made = new Map<Group, Event>();
  for (const g of groups) {
    const kinds = g.heads.map((q) => q.kind);
    const open = kinds.filter((k) => k === 'h').length > kinds.length / 2;
    let hollow = open && !twin(g);
    const right = Math.max(...g.heads.map((q) => q.x));
    const dot = (reach: number, from: number): Sym | undefined => dots.find((d) => d.x > from && d.x < from + reach && g.heads.some((q) => d.row === q.row || d.row === q.row - 1 || (d.row === q.row + 1 && q.row % 2 === 0)));
    const one = dot(GAP * 2.1, right + GAP * 0.55);
    const two = one && dot(GAP * 0.95, one.x + GAP * 0.25);
    const count = one ? (two ? 2 : 1) : 0;
    let strokes = 0;
    let flags = 0;
    if (g.stem) {
      const tip = g.stem.up ? g.stem.from : g.stem.to;
      const dir = g.stem.up ? 1 : -1;
      const beams = hollow ? { n: 0, off: 0 } : beamsAt(strip, g.stem.x, tip, dir, y0, least - 1);
      strokes = hollow ? 0 : beams.off < 0.2 && beams.n > 0 ? beams.n : (flags = flagsAt(strip, g.stem.x, tip, dir, Math.min(...g.heads.map((q) => Math.abs(yOf(q.row) - tip))) - GAP / 2)) || (beams.n > 0 ? tipStrokes(strip, g.stem.x, tip, dir, least) : 0);
      if (!hollow && strokes === 0 && beamOnLine(strip, g.stem.x, tip, y0, least - 1)) strokes = 1;
    }
    // The stem of a half note has no beam. One with a beam belongs to the other voice.
    if (open && strokes === 0) hollow = true;
    const plain = kinds[0] === 'w' ? 4 : hollow ? 2 : g.stem ? 1 / 2 ** strokes : 1;
    const heads = g.heads.sort((a, b) => a.row - b.row).filter((q, i, all) => i === 0 || q.row !== all[i - 1].row).map((q): Head => ({ row: q.row, lines: shortLines(strip, y0, q.x, q.row), x: q.x, p: q.p, box: boxOf(q) }));
    const x = g.stem ? g.stem.x + (g.stem.up ? -1 : 1) * GAP * 0.6 : heads[0].x;
    const options = optionsFor(plain, count, !!g.stem || plain === 4, one?.p);
    // Of a voice printed in grey, a dot on a line of the staff is hardly there.
    const grey = g.heads.every((q) => {
      let most = 0;
      for (let d = -6; d <= 6; d += 2) most = Math.max(most, strip.data[Math.max(0, Math.min(h - 1, Math.round(yOf(q.row)) - 3)) * w + Math.max(0, Math.min(w - 1, Math.round(q.x) + d))]);
      return most < 175;
    });
    if (grey && count === 0) for (const o of options) if (o[0] === plain * 1.5) o[1] = Math.min(o[1], 0.45);
    const event: Event = { x, heads, options, stem: g.stem ? { ...g.stem, strokes, flags } : undefined, dots: count };
    made.set(g, event);
    out.push(event);
  }
  // A dot behind such a head is most likely meant for the longer note.
  for (const [g, e] of made) {
    const o = made.get(twin(g)!);
    if (!o || !e.dots || !o.dots || e.stem!.strokes <= o.stem!.strokes) continue;
    const own = e.options[0][0] / 1.5;
    e.dots = 0;
    e.options = [[own, 0], [own * 1.5, 0.15], ...e.options.filter(([l]) => l !== own && l !== own * 1.5)];
    o.options = o.options.map(([l, c], k) => [l, k === 1 ? Math.min(c, 0.15) : c]);
  }
  for (const r of symbols.filter((q) => isRest(q.kind) && q.x > s.from)) {
    // A rest for the whole bar says nothing when there are notes in it.
    if (r.kind === 'r1') {
      const a = Math.max(s.from, ...lines.filter((l) => l.x < r.x).map((l) => l.x));
      const b = Math.min(Infinity, ...lines.filter((l) => l.x > r.x).map((l) => l.x));
      if (out.some((e) => e.x > a && e.x < b)) continue;
    }
    // A rest among the heads of a chord isn't one.
    if (r.p < 0.75 && out.some((e) => Math.abs(e.x - r.x) < GAP * 0.8)) continue;
    const dot = dots.find((d) => d.x > r.x + GAP * 0.4 && d.x < r.x + GAP * 2 && Math.abs(d.row - 3) <= 1);
    out.push({ x: r.x, heads: [], options: optionsFor(QUARTERS[r.kind], dot ? 1 : 0, true, dot?.p), dots: dot ? 1 : 0, ...(r.kind === 'r1' ? { whole: true } : {}) });
  }
  out.sort((a, b) => a.x - b.x);

  // Signs belong to the next head on their row. The number of a finger can look a little like a flat.
  for (const sign of symbols.filter((q) => isSign(q.kind) && q.p > 0.65 && q.x > s.from)) {
    let best: Head | null = null;
    for (const e of out) for (const head of e.heads) {
      if (head.row !== sign.row || head.x < sign.x + GAP * 0.6 || head.x > sign.x + GAP * 5.2) continue;
      if (!best || head.x < best.x) best = head;
    }
    if (best) best.sign = signOf[sign.kind];
  }
  // A beam that lies on a line of the staff is easily missed at the stems, but it is thicker than the line all the way.
  const black = (e: Event | undefined): boolean => !!e?.stem && !(e.options[0][0] >= 2 && e.options[0][0] !== 3) && !e.stem.flags;
  out.forEach((e, i) => {
    const next = out.slice(i + 1).find((o) => o.stem && o.stem.up === e.stem?.up && o.x > e.x);
    if (!black(e) || !black(next) || (e.stem!.strokes > 0 && next!.stem!.strokes > 0) || lines.some((l) => l.x > e.x && l.x < next!.x)) return;
    if (!beamBetween(strip, e.stem!, next!.stem!, least)) return;
    for (const q of [e, next!]) if (q.stem!.strokes === 0) {
      q.stem!.strokes = 1;
      q.options = optionsFor(0.5, q.dots, true);
    }
  });
  // Beams: ink all the way from the tip of one stem to the tip of the next.
  const joined = new Map<Event, Event>();
  out.forEach((e, i) => {
    if (!e.stem || e.stem.strokes === 0) return;
    const next = out.slice(i + 1).find((o) => o.stem && o.stem.up === e.stem!.up && o.x > e.x);
    if (!next?.stem?.strokes || lines.some((l) => l.x > e.x && l.x < next.x)) return;
    const a = { x: e.stem.x, y: e.stem.up ? e.stem.from : e.stem.to };
    const b = { x: next.stem.x, y: next.stem.up ? next.stem.from : next.stem.to };
    let on = 0;
    let n = 0;
    for (let x = a.x + 2; x < b.x - 1; x += 2) {
      const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) + (e.stem.up ? 2 : -2);
      let dark = 0;
      for (let d = -3; d <= 3; d++) dark = Math.max(dark, data[Math.min(h - 1, Math.max(0, Math.round(y + d))) * w + x]);
      n++;
      if (dark > 95) on++;
    }
    // A line of the staff that happens to run past both tips is no beam.
    if (n > 0 && on > n * 0.93 && beamBetween(strip, e.stem, next.stem, least)) {
      e.beam = true;
      joined.set(e, next);
    }
  });
  // So can the second beam lie on a line of the staff.
  for (const [a, b] of joined) for (let k = Math.min(a.stem!.strokes, b.stem!.strokes); k < 3 && beamBetween(strip, a.stem!, b.stem!, least, k); k++) {
    for (const q of [a, b]) if (q.stem!.strokes === k) {
      q.stem!.strokes = k + 1;
      q.options = optionsFor(1 / 2 ** (k + 1), q.dots, true);
    }
  }
  // What looks like a hollow head without a stem in there is the gap between two beams.
  for (const [a, b] of joined) for (let i = out.length - 1; i >= 0; i--) {
    const e = out[i];
    if (e.stem || e.heads.length !== 1 || e.whole || e.options[0][0] !== 2 || e.heads[0].x < a.stem!.x || e.heads[0].x > b.stem!.x) continue;
    const tip = (q: Event): number => (q.stem!.up ? q.stem!.from : q.stem!.to);
    const y = tip(a) + ((tip(b) - tip(a)) * (e.heads[0].x - a.stem!.x)) / Math.max(1, b.stem!.x - a.stem!.x);
    const inside = (yOf(e.heads[0].row) - y) * (a.stem!.up ? 1 : -1);
    if (inside > -GAP * 0.6 && inside < GAP * (0.4 + 0.75 * Math.max(a.stem!.strokes, b.stem!.strokes))) out.splice(i, 1);
  }
  // Two notes under one beam are equally long, unless one has a dot. A line of the staff can look like a second beam.
  for (const [a, b] of joined) {
    if (joined.has(b) || [...joined.values()].includes(a)) continue;
    // A dotted eighth and a sixteenth: the little second beam comes close to the longer note.
    if (a.dots !== b.dots && a.stem!.strokes === 2 && b.stem!.strokes === 2) {
      const dotted = a.dots ? a : b;
      if (dotted.dots === 1) dotted.options = [...dotted.options.filter(([l]) => l !== 0.75), [0.75, 0.2]];
    }
    if (a.dots || b.dots || a.stem!.strokes === b.stem!.strokes) continue;
    const [short, long] = a.stem!.strokes > b.stem!.strokes ? [a, b] : [b, a];
    const len = 1 / 2 ** long.stem!.strokes;
    short.options = [...short.options.filter(([l]) => l !== len), [len, 0.2]];
  }
  markTies(out, strip, y0, s.from, strip.fromPageX(s.staff.x1));
  return out;
}

function optionsFor(plain: number, dots: number, sure: boolean, dot = 1): [number, number][] {
  const own = plain * (dots === 2 ? 1.75 : dots === 1 ? 1.5 : 1);
  const extra = sure ? 0 : 0.4;
  // The end of a flag or a bow can look like a dot, but not like a very clear one.
  const vague = dots === 1 && dot < 0.85;
  const out: [number, number][] = [[own, extra + (vague ? 0.35 : 0)], ...(dots ? [[plain, vague ? 0.2 : 0.9] as [number, number]] : [[plain * 1.5, 1] as [number, number]])];
  // Two dots are rare.
  if (dots === 2) out.push([plain * 1.5, 0.15]);
  if (plain < 4) out.push([plain * 2 * (dots ? 1.5 : 1), sure ? 1.3 : 0.7]);
  if (plain <= 1) out.push([(plain / 2) * (dots ? 1.5 : 1), sure ? 1.2 : 0.6]);
  return out;
}

/**
 * Notes outside the staff stand on short lines that reach back to it. How many of those are there, from 0 to 1?
 * 1 also for notes that need none. The note in "♩ = 92" and those of the next staff don't have them.
 */
export function shortLines(strip: Strip, y0: number, x: number, row: number): number {
  const { w, h, data } = strip;
  const rows: number[] = [];
  for (let r = -2; r >= row; r -= 2) rows.push(r);
  for (let r = 10; r <= row; r += 2) rows.push(r);
  if (rows.length === 0) return 1;
  /** The darkest pixel within a pixel of this height. */
  const at = (px: number, y: number): number => {
    let most = 0;
    const c = Math.round(px);
    if (c < 0 || c >= w) return 0;
    for (let d = -2; d <= 2; d++) {
      const r = Math.round(y) + d;
      if (r >= 0 && r < h) most = Math.max(most, data[r * w + c]);
    }
    return most;
  };
  const least = Math.max(28, Math.min(80, lineDark(strip, y0 - strip.top) * 0.45));
  let seen = 0;
  for (const r of rows) {
    const y = y0 + (r * GAP) / 2;
    // Next to the head, where only the line itself is.
    const on = (d: number): boolean => {
      const ink = at(x + d, y);
      return ink > least && Math.min(at(x + d, y - 6), at(x + d, y + 6)) < ink * 0.6;
    };
    if ([-13, -14.5].some(on) || [13, 14.5].some(on)) seen++;
  }
  return seen / rows.length;
}

/** From one height to another. */
type Reach = readonly [number, number];

/** A bow between two heads on the same row, one chord after the other: the second is held, not played. */
function markTies(events: readonly Event[], strip: Strip, y0: number, from: number, end: number): void {
  const { w, h, data } = strip;
  const thick = Math.max(2, lineWidth(strip) / 2 + 1);
  /** On a line of the staff there is ink anyway, so that says nothing. */
  const onLine = (y: number, out: boolean): boolean => (out || (y > y0 - thick - 1 && y < y0 + 4 * GAP + thick + 1)) && Math.abs((((y - y0 + GAP / 2) % GAP) + GAP) % GAP - GAP / 2) <= thick + 1;
  const at = (x: number, y: number): number => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= w || yi < 1 || yi >= h - 1) return 0;
    return Math.max(data[yi * w + xi], data[(yi - 1) * w + xi], data[(yi + 1) * w + xi]);
  };
  // On a blurred page the lines are wide and pale at the sides. That much ink is there without any bow.
  const pale = Array.from({ length: 5 * GAP }, (_, d) => {
    const all: number[] = [];
    for (let x = 5; x < w; x += 7) all.push(at(x, y0 + d - GAP / 2));
    return all.sort((a, b) => a - b)[Math.floor(all.length * 0.35)] ?? 0;
  });
  const paper = (y: number): number => {
    const d = Math.round(y - y0) + GAP / 2;
    // Short lines above and below look like the outer ones.
    return pale[d < 0 ? ((d % GAP) + GAP) % GAP : d < 5 * GAP ? d : 4 * GAP + (d % GAP)];
  };
  /** How well a bow from x0 to x1 is drawn there: ink all along it, paper on both sides. */
  const bow = (x0: number, x1: number, y: number, far: boolean, rows: readonly number[], covered: (x: number) => readonly Reach[]): number => {
    // The short lines of notes outside the staff nearly touch when they stand close. They also run past the inner notes of a chord.
    const out = y < y0 - GAP * 0.9 || y > y0 + GAP * 4.9 || (y > y0 + GAP * 2.9 && rows.some((r) => r >= 10)) || (y < y0 + GAP * 1.1 && rows.some((r) => r <= -2));
    const len = x1 - x0;
    if (len < 5) return 0;
    let best = 0;
    const parts = 7;
    const places = Array.from({ length: parts * 6 }, (_, j) => {
      const t = (Math.floor(j / 6) + ((j % 6) + 0.5) / 6) / parts;
      return { x: x0 + len * t, bend: Math.pow(4 * t * (1 - t), 0.75), hidden: covered(x0 + len * t) };
    });
    for (const side of [-1, 1]) for (let start = 1; start <= (far ? 19 : 15); start += 2) for (let high = 3; high <= Math.min(26, 7 + len * 0.28); high += 1.5) {
      let least = 255;
      let sides = 0;
      let known = 0;
      let blind = 0;
      for (let k = 0; k < parts && least > Math.max(best, 40); k++) {
        let sum = 0;
        let n = 0;
        for (let i = 0; i < 6; i++) {
          const { x: px, bend, hidden } = places[k * 6 + i];
          const py = y + side * (start + high * bend);
          if (onLine(py, out) || hidden.some(([a, b]) => py > a && py < b)) continue;
          sum += Math.max(0, at(px, py) - (out || (py > y0 - GAP / 2 && py < y0 + 4.5 * GAP) ? paper(py) : 0));
          n++;
          known++;
          // Thin: a few pixels to either side there is paper, or a line of the staff.
          const free = (d: number): boolean => onLine(py + d, out) || at(px, py + d) < 80;
          if (free(5.5) && free(-5.5)) sides++;
        }
        if (n < 2) blind++;
        else least = Math.min(least, sum / n);
      }
      if (least > best && blind <= (len < 40 ? 3 : 2) && known >= 18 && sides > known * 0.62) best = least;
    }
    return best;
  };
  /** Heads, stems and flags are dark too, and say nothing about a bow between them. */
  const covers = (ink: readonly Event[], x: number): Reach[] => ink.flatMap(({ stem, heads }): Reach[] => {
    const out: Reach[] = [];
    if (stem && Math.abs(x - stem.x) <= 2.5) out.push([stem.from - 1, stem.to + 1]);
    if (stem?.flags && x > stem.x && x < stem.x + GAP * 1.2) {
      const long = GAP * ((stem.up ? 1.4 : 1.95) + stem.flags * 0.75);
      out.push(stem.up ? [-Infinity, stem.from + long] : [stem.to - long, Infinity]);
    }
    for (const q of heads) if (Math.abs(x - q.x) < 11.5) out.push([y0 + (q.row * GAP) / 2 - 9, y0 + (q.row * GAP) / 2 + 9]);
    return out;
  });
  const darkOf = (q: Head): number => {
    let most = 0;
    for (let x = -9; x <= 9; x += 2) most = Math.max(most, at(q.x + x, y0 + (q.row * GAP) / 2));
    return most;
  };
  const chords = events.filter((e) => e.heads.length > 0);
  /** Somewhere near, one voice stands above another. */
  const two = (from: number, to: number): boolean => chords.some((a, i) => a.x > from - GAP * 14 && a.x < to + GAP * 14 && a.stem && chords[i + 1]?.stem && chords[i + 1].stem!.up !== a.stem.up && chords[i + 1].x - a.x < GAP * 0.6);
  chords.forEach((e, i) => {
    // The next chord, in either voice.
    const next = chords.slice(i + 1).filter((o) => o.x > e.x + GAP * 0.9 && o.x < e.x + GAP * 60).slice(0, 8);
    const scores = new Map<Head, number>();
    const ink = [e, ...next];
    const hidden = (x: number): Reach[] => covers(ink, x);
    /** Two notes with stems the same way at once: there are three voices. */
    const third = chords.some((o) => o !== e && Math.abs(o.x - e.x) < GAP * 0.6 && !!o.stem && o.stem.up === e.stem?.up);
    for (const head of e.heads) {
      /** The same note in the other voice. A longer bow can go on to the next one of its own voice. */
      let other: Head | null = null;
      for (const [k, o] of next.entries()) {
        if (k > 0 && !two(e.x, o.x)) break;
        const to = o.heads.find((q) => q.row === head.row && (q.sign === undefined || q.sign === head.sign));
        const same = !o.stem || !e.stem || o.stem.up === e.stem.up;
        // Bows need room, and printers make it. What seems to be one between notes closer than this is something else.
        if (to && to.x - head.x > GAP * 1.78) {
          const y = y0 + (head.row * GAP) / 2;
          const wide = to.x - head.x;
          const rows = [...e.heads, ...o.heads].map((q) => q.row);
          let score = 0;
          for (const a of [0.15, 0.45, 0.65, 0.85, 1.2]) for (const b of [0.15, 0.45, 0.65, 0.85]) if (wide > (a + b + 0.35) * GAP) score = Math.max(score, bow(head.x + a * GAP, to.x - b * GAP, y, wide < GAP * 3.2 && e.heads.length < 3, rows, hidden));
          // Behind a flag there is little room: the bow starts late and ends over the next head.
          if (score <= 52 && e.stem?.up && e.stem.flags && wide < GAP * 3.2) for (const a of [1.4, 1.6]) for (const b of [-0.6, -0.35, -0.1]) score = Math.max(score, bow(head.x + a * GAP, to.x - b * GAP, y, true, rows, hidden));
          // A voice printed in grey has grey bows.
          score /= Math.max(0.4, Math.min(1, darkOf(head) / 215));
          scores.set(to, score);
          if (score > 54.5) {
            if (!same) other ??= to;
            else {
              to.tied = true;
              other = null;
            }
          }
        }
        // Only the very next chord, unless that is another voice.
        if (same && !third) break;
      }
      if (other) other.tied = true;
    }
    // When a whole chord comes back and one of its notes is held, the others are too, even if their bows are hidden.
    for (const o of next) {
      const n = o.heads.length;
      const both = o.heads.filter((q) => scores.has(q));
      if (both.length > 2 && both.filter((q) => q.tied).length < both.length * 0.4) for (const q of both) delete q.tied;
      if (n < 2 || n !== e.heads.length || !o.heads.every((q, k) => q.row === e.heads[k].row && q.sign === undefined && scores.has(q))) continue;
      const held = o.heads.filter((q) => q.tied).length;
      if (n > 2 ? held >= n * 0.4 : o.heads.some((q) => scores.get(q)! > 150) || (held > 0 && o.heads.every((q) => scores.get(q)! > 40))) for (const q of o.heads) q.tied = true;
    }
    // The start of a bow, right behind the note, can look like the dot of a longer one.
    if (e.dots === 1 && next.some((o) => o.heads.some((q) => q.tied && e.heads.some((p) => p.row === q.row)))) e.options = e.options.map(([len, cost], k) => [len, k === 1 ? Math.min(cost, 0.3) : cost]);
  });

  // From one line of the page to the next, half of the bow stands at the end of the first and half in front of the second.
  const at0 = chords[0]?.x ?? 0;
  for (const e of chords.filter((c) => c.x < at0 + GAP)) for (const head of e.heads) {
    const near = chords.filter((c) => Math.abs(c.x - e.x) < GAP * 2);
    let score = 0;
    for (const a of [1.6, 2, 2.6, 3.4, 4.4]) for (const b of [0.15, 0.45, 0.7, 1]) if (head.x - a * GAP > from - GAP * 0.6) score = Math.max(score, bow(head.x - a * GAP, head.x - b * GAP, y0 + (head.row * GAP) / 2, false, e.heads.map((q) => q.row), (x) => covers(near, x)));
    head.comes = score;
  }
  chords.forEach((e, i) => {
    // The last note of its voice.
    if (chords.slice(i + 1).some((o) => o.x > e.x + GAP * 0.9 && (!o.stem || !e.stem || o.stem.up === e.stem.up))) return;
    const near = chords.slice(i);
    for (const head of e.heads) {
      let score = 0;
      for (const a of [0.15, 0.45, 0.65, 0.85, 1.2]) for (const x of [end - GAP * 0.7, end - GAP * 0.3, end, end + GAP * 0.4, end + GAP * 0.8]) if (x > head.x + (a + 0.6) * GAP) score = Math.max(score, bow(head.x + a * GAP, x, y0 + (head.row * GAP) / 2, false, e.heads.map((q) => q.row), (px) => (Math.abs(px - end) < 5 ? [[-Infinity, Infinity]] : covers(near, px))));
      head.goes = score;
    }
  });
}
