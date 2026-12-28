/** Printed tabs: fret numbers on solid lines, bar lines, and whatever says how long notes are. */
import type { Box, RhythmHint, SheetBar, SheetNote } from '../sheet';
import type { Ink } from './bitmap';
import type { Net } from './net';
import { findGlyphs, joinDigits, type FretNumber } from './numbers';
import type { Staff } from './staves';
import { lineWidth, stemsAt, stemsBelow, stemsFrom } from './stems';
import { GAP, cutStrip, leanIn, lineDark, nudge, type Strip } from './strip';
import { markTechniques } from './marks';
import { endingsAbove, type Ending } from './endings';

export interface BarLine {
  x: number;
  /** Repeat dots on the right (start) or left (end). */
  start: boolean;
  end: boolean;
  /** Thin + thick, or two lines. */
  double: boolean;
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
  const groups: { x: number; to: number; n: number }[] = [];
  for (const f of full) {
    const last = groups[groups.length - 1];
    if (last && f.x - last.to < GAP * 0.8) {
      last.to = f.to;
      last.n++;
    } else groups.push({ ...f, n: 1 });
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
    return { x: (g.x + g.to) / 2, start: double && near(g.to, 1), end: double && near(g.x, -1), double };
  });
}

/** Stems without a number make the note before them longer. At the start of a bar the first number just comes later. */
function holdOn(hints: RhythmHint[]): RhythmHint[] {
  const out: RhythmHint[] = [];
  let before = 0;
  for (const h of [...hints].sort((a, b) => a.x - b.x)) {
    if (!h.held) {
      out.push(out.length === 0 && before > 0 ? { ...h, at: before } : h);
      continue;
    }
    const own = h.options ?? [];
    const last = out[out.length - 1];
    if (own.length === 0) continue;
    if (!last) before += own[0][0];
    else if (last.options) {
      const sums = last.options.flatMap(([a, x]) => own.map(([b, y]): [number, number] => [a + b, x + y])).sort((a, b) => a[1] - b[1]);
      last.options = sums.filter(([len], i) => sums.findIndex(([l]) => l === len) === i).slice(0, 5);
    }
  }
  return out;
}

const DOUBT = {
  faint: 'I’m not sure about this number.',
  brackets: 'In brackets on the sheet. It may be a held or very soft note.',
  crowded: 'Numbers close together. This could be one fret or two notes.',
};
/** Below this the player is asked to have a look. */
const SURE = 0.86;

export interface PrintedStaff {
  bars: SheetBar[];
  /** Share of numbers read with confidence, to tell a tab from something else. */
  quality: number;
  numbers: number;
}

/**
 * Stems either hang under the tab or start right at the numbers and cross the lines. Numbers on the lowest line look the
 * same both ways, the others tell.
 */
function ownStems(strip: Strip, shift: number, numbers: readonly FretNumber[]): RhythmHint[] {
  const below = stemsBelow(strip, shift, numbers);
  const at = stemsAt(strip, shift, numbers);
  const high = numbers.filter((n) => n.line < strip.lines && !numbers.some((m) => m.line > n.line && Math.abs(m.x + m.w / 2 - n.x - n.w / 2) < GAP * 0.55));
  const touched = high.filter((n) => at.some((r) => Math.abs(r.x - n.x) < GAP * 0.55)).length;
  if (high.length > 1 && touched >= high.length * 0.6) return at;
  return at.length > below.length ? at : below;
}

export function readPrinted(page: Ink, staff: Staff, notes: Staff | null, net: Net, pageNumber: number): PrintedStaff {
  const lean = leanIn(page, staff);
  const strip = cutStrip(page, staff, 4.2, 5, lean);
  const shift = nudge(strip);
  const glyphs = findGlyphs(strip, net);
  let numbers = joinDigits(glyphs);
  const firstX = strip.fromPageX(staff.x0);
  const lastX = strip.fromPageX(staff.x1);
  // Bar lines keep clear of numbers; stems hang on them.
  // Beyond the ends of the lines there is only the edge of the paper.
  const lines = findBarLines(strip, shift).filter((l) => l.x > firstX - GAP * 0.8 && l.x < lastX + GAP * 0.8 && !numbers.some((n) => n.sure > 0.9 && Math.abs(n.x + n.w / 2 - l.x) < GAP * 0.4));

  // Left edge, clef and time signature come before the music.
  const startLine = lines[0] && lines[0].x < firstX + GAP * 3 ? lines[0].x : firstX;
  const { from, meter } = readHead(strip, shift, startLine, net, numbers);
  const all = numbers;
  numbers = numbers.filter((n) => n.x + n.w / 2 > from && n.x < lastX + GAP * 0.5 && !lines.some((l) => Math.abs(l.x - n.x - n.w / 2) < 3 && n.sure < 0.9));

  const bars: SheetBar[] = [];
  const edges = lines.filter((l) => l.x > startLine + GAP * 0.8);
  const music = numbers.map((n) => toNote(n, strip, shift, pageNumber));
  markTechniques(strip, shift, music, numbers);
  const own = notes ? [] : ownStems(strip, shift, numbers);
  const rhythm = notes ? stemsFrom(page, notes, strip, numbers) : own.length >= Math.max(2, columnsOf(numbers) * 0.4) ? own : [];
  // Where there is a staff of notes, the time signature stands there, and rarely on the tab as well.
  const written = (notes ? meterAbove(page, notes, net) : undefined) ?? meter;
  const tall = tallAt(strip, shift);
  let changed = written;
  let x0 = from;
  let open = lines[0] && Math.abs(lines[0].x - startLine) < 1 && lines[0].start;
  const close = (x1: number, line: BarLine | null): void => {
    const inside = music.filter((n) => n.x + n.w / 2 >= x0 && n.x + n.w / 2 < x1);
    if (inside.length > 0 || (x1 - x0 > GAP * 2.5 && line && ruled(strip, shift, x0, x1))) {
      const a = strip.toPage(x0, strip.top - GAP);
      const b = strip.toPage(x1, strip.top + (strip.lines - 1) * GAP + GAP);
      const bar: SheetBar = { x0, x1, notes: inside, chords: [], rhythm: holdOn(rhythm.filter((r) => r.x >= x0 - 2 && r.x < x1)), box: { page: pageNumber, x: a.x, y: Math.min(a.y, b.y - 1), w: b.x - a.x, h: Math.abs(b.y - a.y) } };
      if (changed && holds(changed, inside)) bar.meter = changed;
      changed = undefined;
      if (bars.length === 0) bar.head = true;
      if (notes && rhythm.length === 0) bar.loose = true;
      if (open) bar.repeatStart = true;
      if (line?.end) bar.repeatEnd = 2;
      bars.push(bar);
      open = false;
    }
    x0 = x1;
    // A new time signature right behind the bar line.
    let ink = 0;
    for (let x = Math.round(x1 + 5); x < Math.min(strip.w, x1 + GAP * 2.6); x++) if (tall(x) >= 8) ink++;
    const next = ink >= 5 ? readMeter(strip, shift, x1 + 5, x1 + GAP * 2.6, net, all) : null;
    if (next) {
      changed = next.meter;
      // The first beat stands as far behind the time signature as it otherwise does behind the bar line.
      x0 = Math.max(x1, next.from - GAP * 0.35);
    }
    if (line?.start) open = true;
  };
  for (const l of edges) close(l.x, l);
  if (music.some((n) => n.x > x0)) close(lastX, null);
  markEndings(bars, endingsAbove(page, notes ?? staff, lean, net));
  const good = numbers.filter((n) => n.sure > 0.8).length;
  return { bars, quality: numbers.length ? good / numbers.length : 0, numbers: numbers.length };
}

function markEndings(bars: SheetBar[], endings: readonly Ending[]): void {
  let before = 0;
  let until = -Infinity;
  for (const e of endings) {
    // It begins at a bar line, and only makes sense around the end of a repeat.
    const under = bars.filter((b) => Math.min(b.box!.x + b.box!.w, e.x1) - Math.max(b.box!.x, e.x0) > b.box!.w * 0.5);
    if (under.length === 0 || Math.abs(under[0].box!.x - e.x0) > under[0].box!.w * 0.35) continue;
    if (e.x0 - until > under[0].box!.w) before = 0;
    // A number I can't read is the next one.
    const rounds = e.rounds > before || before === 0 ? e.rounds || 1 << (before ? 32 - Math.clz32(before) : 0) : 1 << (32 - Math.clz32(before));
    for (const b of under) b.endings = rounds;
    before = rounds;
    until = e.x1;
  }
}

/** Do the lines really go on here? Between the last bar line and the edge of the paper they don't. */
function ruled(strip: Strip, shift: number, x0: number, x1: number): boolean {
  let on = 0;
  let n = 0;
  for (let k = 0; k < strip.lines; k++) for (let x = Math.ceil(x0 + 4); x < x1 - 4; x += 2) {
    const y = strip.top + shift + k * GAP;
    n++;
    if (Math.max(strip.data[(y - 1) * strip.w + x], strip.data[y * strip.w + x], strip.data[(y + 1) * strip.w + x]) > 60) on++;
  }
  return on > n * 0.6;
}

/** Could a bar in this time have so many notes after each other? Counting sixteenths as the shortest. */
export const holds = ([n, d]: readonly [number, number], notes: readonly { x: number }[]): boolean => {
  const starts = [...notes].sort((a, b) => a.x - b.x).filter((m, i, all) => i === 0 || m.x - all[i - 1].x > GAP * 0.6);
  return (n * 16) / d >= starts.length;
};

const columnsOf = (numbers: readonly FretNumber[]): number => {
  let n = 0;
  let last = -Infinity;
  for (const f of numbers) if (f.x - last > GAP * 0.6) {
    n++;
    last = f.x;
  }
  return n;
};

function toNote(n: FretNumber, strip: Strip, shift: number, page: number): SheetNote {
  const y = strip.top + shift + (n.line - 1) * GAP;
  const a = strip.toPage(n.x - 1.5, y - GAP * 0.55);
  const b = strip.toPage(n.x + n.w + 1.5, y + GAP * 0.55);
  const box: Box = { page, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  const doubt = n.sure < SURE ? DOUBT.faint : n.crowded ? DOUBT.crowded : n.brackets ? DOUBT.brackets : undefined;
  return { line: n.line, fret: n.fret, x: n.x, w: n.w, box, ...(n.dead ? { dead: true } : {}), ...(doubt ? { doubt } : {}) };
}

/** How much ink a column has between the lines, all the way down: a lot in clefs and time signatures. */
const tallAt = (strip: Strip, shift: number) => (x: number): number => {
  const y0 = strip.top + shift;
  let n = 0;
  for (let y = y0 + 4; y < y0 + (strip.lines - 1) * GAP - 3; y++) {
    const off = (y - y0) % GAP;
    if (off > 3 && off < GAP - 3 && strip.data[y * strip.w + x] > 90) n++;
  }
  // As if it had six lines, so that everyone can use the same thresholds.
  return (n * 5) / (strip.lines - 1);
};

/** Skips the TAB sign and reads a time signature standing on the lines. */
function readHead(strip: Strip, shift: number, startLine: number, net: Net, numbers: readonly FretNumber[]): { from: number; meter?: [number, number] } {
  const { w } = strip;
  let from = startLine + GAP * 0.2;
  const tall = tallAt(strip, shift);
  // The clef is ink on several lines at once, close to the left edge, taller than any number. One patch of ink from
  // there on: the first number may stand right behind it, so stop at the first bit of paper.
  let clefEnd = -1;
  let clefRun = 0;
  let paper = 0;
  // Without a clef a chord may be the first thing on the line. Clear numbers right above each other are music.
  const clear = numbers.filter((n) => n.sure > 0.9);
  const chord = Math.min(Infinity, ...clear.filter((n) => clear.filter((m) => Math.abs(m.x + m.w / 2 - n.x - n.w / 2) < GAP * 0.3).length >= 2).map((n) => n.x));
  for (let x = Math.round(startLine + 4); x < Math.min(startLine + GAP * 4.5, chord - 2) && x < w; x++) {
    const n = tall(x);
    if (n >= 3) {
      if (clefEnd < 0 && x > startLine + GAP * 2.2) break;
      if (clefEnd > 0 && paper > 3) break;
      clefEnd = x;
      paper = 0;
      if (n >= 6) clefRun++;
    } else paper++;
  }
  if (clefEnd > 0 && clefRun >= 7) from = clefEnd + 3;
  const found = readMeter(strip, shift, Math.max(from + 4, startLine + GAP * 0.7), from + GAP * 4, net, numbers);
  return found ?? { from };
}

/** Two large digits above each other in the middle of the staff. */
function readMeter(strip: Strip, shift: number, x0: number, x1: number, net: Net, numbers: readonly FretNumber[]): { from: number; meter: [number, number] } | null {
  const { w, h, data } = strip;
  const y0 = strip.top + shift;
  const window = new Uint8Array(net.w * net.h);
  /** Best digit around a spot, looking at things `zoom` times larger than fret numbers. */
  const digit = (cx: number, cy: number, zoom: number): { c: number; p: number } => {
    let best = { c: -1, p: 0 };
    for (const dy of [-0.3, -0.15, 0, 0.15, 0.3]) {
      for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
        let v = 0;
        for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
          const px = Math.round(cx + (i + (a + 0.5) / 2 - net.w / 2) * zoom);
          const py = Math.round(cy + dy * GAP + (j + (b + 0.5) / 2 - net.h / 2) * zoom);
          if (px >= 0 && py >= 0 && px < w && py < h) v += data[py * w + px];
        }
        window[j * net.w + i] = v / 4;
      }
      const p = net.run(window);
      for (let c = 0; c < 10; c++) if (p[c] > best.p) best = { c, p: p[c] };
    }
    return best;
  };
  const tall = tallAt(strip, shift);
  const middle = (strip.lines - 6) / 2;
  let found: { x: number; n: number; d: number; p: number } | null = null;
  for (let x = Math.round(x0); x < x1 && x < w - 4; x += 2) {
    // Digits this large leave a lot of ink; most places can be skipped right away.
    let ink = 0;
    for (let k = -4; k <= 4; k += 2) ink = Math.max(ink, tall(Math.max(0, x + k)));
    if (ink < 9) continue;
    // A chord is a stack of digits too, but one on every line.
    if (numbers.filter((n) => n.sure > 0.95 && Math.abs(n.x + n.w / 2 - x) < GAP * 0.6).length >= 2) continue;
    for (const [zoom, up, down] of [[1.9, 1.5, 3.5], [2.3, 1.3, 3.7], [1.5, 1.7, 3.3], [1.25, 1.95, 3.05]] as const) {
      const low = digit(x, y0 + (down + middle) * GAP, zoom);
      if (low.p < 0.8 || ![2, 4, 8].includes(low.c)) continue;
      const high = digit(x, y0 + (up + middle) * GAP, zoom);
      if (high.p < (high.c < 2 ? 0.93 : 0.8) || high.c < 1) continue;
      // Nobody writes 1/2, but a stem over a "2" looks just like it.
      if (high.c === 1 && low.c === 2) continue;
      const p = low.p * high.p;
      if (!found || p > found.p) found = { x, n: high.c, d: low.c, p };
    }
  }
  return found && found.p > 0.75 ? { from: found.x + GAP * 0.75, meter: [found.n, found.d] } : null;
}

/** The time signature on the staff of notes: two digits, each two spaces tall, right after the clef. */
function meterAbove(page: Ink, notes: Staff, net: Net): [number, number] | undefined {
  const strip = cutStrip(page, notes, GAP, GAP);
  const { w, h, data } = strip;
  const window = new Uint8Array(net.w * net.h);
  const digit = (cx: number, cy: number): { c: number; p: number } => {
    let best = { c: -1, p: 0 };
    for (const zoom of [2, 2.4, 2.8]) for (const dy of [-2, 0, 2]) {
      for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
        const px = Math.round(cx + (i + 0.5 - net.w / 2) * zoom);
        const py = Math.round(cy + dy + (j + 0.5 - net.h / 2) * zoom);
        // Only this digit: the other one stands right above or below.
        window[j * net.w + i] = px < 0 || py < 0 || px >= w || py >= h || Math.abs(py - cy) > GAP * 1.02 ? 0 : data[py * w + px];
      }
      const p = net.run(window);
      for (let c = 0; c < 10; c++) if (p[c] > best.p) best = { c, p: p[c] };
    }
    return best;
  };
  let found: { n: number; d: number; p: number } | null = null;
  for (let x = GAP * 2.5; x < GAP * 9 && x < w; x += 3) {
    const low = digit(x, strip.top + 3 * GAP);
    if (low.p < 0.8 || ![2, 4, 8].includes(low.c)) continue;
    const high = digit(x, strip.top + GAP);
    if (high.p < 0.8 || high.c < 2) continue;
    if (!found || low.p * high.p > found.p) found = { n: high.c, d: low.c, p: low.p * high.p };
  }
  return found && found.p > 0.75 ? [found.n, found.d] : undefined;
}
