/** Reads the fret numbers standing on the lines of a flattened staff. */
import { Net } from './net';
import { GAP, nudge, type Strip } from './strip';

export interface Glyph {
  /** 0-9, x, ( or ). */
  char: string;
  /** Middle, in strip pixels. */
  x: number;
  /** 1 = top line. */
  line: number;
  sure: number;
  /** How much of the line is left right beside it, 0 to 1. Most sheets interrupt the line for a number. */
  line0: number;
}

export interface FretNumber {
  fret: number;
  dead: boolean;
  line: number;
  /** Left edge and width, strip pixels. */
  x: number;
  w: number;
  sure: number;
  brackets: boolean;
  /** The digits stand so far apart, or so close to the next ones, that they could belong together differently. */
  crowded: boolean;
}

const SMALL = 0.5;

/** Slides the network along every line. */
export function findGlyphs(strip: Strip, net: Net): Glyph[] {
  const { w, h, data } = strip;
  const shift = nudge(strip);
  const none = net.classes.length - 1;
  const out: Glyph[] = [];
  const window = new Uint8Array(net.w * net.h);
  const level = lineLevel(strip, shift);
  for (let k = 0; k < strip.lines; k++) {
    const y = strip.top + k * GAP + shift;
    // Only look where there is ink beside the line itself, or where the line is interrupted.
    const busy = new Uint8Array(w);
    for (let x = 0; x < w; x++) {
      let ink = 0;
      for (const d of [-6, -5, -4, 4, 5, 6]) {
        const r = y + d;
        if (r >= 0 && r < h && data[r * w + x] > 70) ink++;
      }
      if (ink > 0) busy[x] = 1;
      else if (level[k] > 60 && data[y * w + x] < level[k] * 0.35 && data[Math.max(0, y - 1) * w + x] < level[k] * 0.35 && data[Math.min(h - 1, y + 1) * w + x] < level[k] * 0.35) busy[x] = 1;
    }
    const scores = new Map<number, Float32Array>();
    const look = (x: number): Float32Array => {
      let s = scores.get(x);
      if (s) return s;
      const x0 = x - net.w / 2;
      const y0 = y - net.h / 2;
      for (let j = 0; j < net.h; j++) for (let i = 0; i < net.w; i++) {
        const px = x0 + i;
        const py = y0 + j;
        window[j * net.w + i] = px < 0 || py < 0 || px >= w || py >= h ? 0 : data[py * w + px];
      }
      s = Float32Array.from(net.run(window));
      scores.set(x, s);
      return s;
    };
    for (let x = 2; x < w - 2; x += 2) {
      let near = 0;
      for (let d = -5; d <= 5; d++) near += busy[Math.min(w - 1, Math.max(0, x + d))];
      if (near >= 2 && look(x)[none] < 0.9) {
        look(x - 1);
        look(x + 1);
      }
    }
    // Neighbouring columns that agree are one symbol.
    const xs = [...scores.keys()].sort((a, b) => a - b);
    let run: { c: number; from: number; to: number; sum: number; mid: number; top: number } | null = null;
    const flush = (): void => {
      if (run && run.top > SMALL) out.push({ char: net.classes[run.c], x: run.mid / run.sum, line: k + 1, line0: beside(strip, y, run.mid / run.sum, level[k]), sure: Math.min(1, run.top) * Math.min(1, 0.55 + 0.15 * (run.to - run.from + 1)) });
      run = null;
    };
    for (const x of xs) {
      const s = scores.get(x)!;
      let c = none;
      for (let i = 0; i < s.length; i++) if (s[i] > s[c]) c = i;
      if (c === none || s[c] < 0.4) {
        flush();
        continue;
      }
      if (run && run.c === c && x - run.to <= 2 && x - run.from < 9) {
        run.to = x;
        run.sum += s[c];
        run.mid += s[c] * x;
        run.top = Math.max(run.top, s[c]);
      } else {
        flush();
        run = { c, from: x, to: x, sum: s[c], mid: s[c] * x, top: s[c] };
      }
    }
    flush();
  }
  return interrupted(standAlone(strip, shift, suppress(out)).filter((g) => (g.char !== '1' && g.char !== '7') || !passesThrough(strip, strip.top + (g.line - 1) * GAP + shift, g.x)));
}

/** Fret numbers have paper above and below, or a thin stem. Parts of beams, clefs and time signatures don't. */
function standAlone(strip: Strip, shift: number, glyphs: Glyph[]): Glyph[] {
  const { w, h, data } = strip;
  const free = (g: Glyph): boolean => {
    const y = strip.top + (g.line - 1) * GAP + shift;
    const x = Math.round(g.x);
    // Beams go on sideways, much further than a digit is wide.
    for (const d of [-5, -4, -3, 3, 4, 5]) for (const dir of [-1, 1]) {
      let k = 2;
      while (k < 15 && (data[(y + d) * w + x + dir * k] ?? 0) > 110) k++;
      if (k >= 15) return false;
    }
    return [-1, 1].every((dir) => {
      let least = 99;
      for (let d = 7; d <= 10; d++) {
        const r = y + dir * d;
        if (r < 0 || r >= h) return true;
        let n = 0;
        for (let px = Math.max(0, x - 5); px <= Math.min(w - 1, x + 5); px++) if (data[r * w + px] > 90) n++;
        least = Math.min(least, n);
      }
      return least <= 4;
    });
  };
  const clear = glyphs.map(free);
  const good = glyphs.filter((g) => g.sure > 0.9);
  // Some sheets print the numbers so large that they touch. Then this says nothing.
  if (good.filter((g) => clear[glyphs.indexOf(g)]).length < good.length * 0.75) return glyphs;
  return glyphs.filter((_, i) => clear[i]);
}

/** Stems, bend arrows and bar lines go on above or below; a "1" or "7" ends within its line. */
function passesThrough(strip: Strip, y: number, x: number): boolean {
  const { w, h, data } = strip;
  // In a blurred picture the gap to the number below isn't white. A stem stays as dark as it was.
  const dark = (d: number): number => {
    let v = 0;
    for (let px = Math.round(x) - 4; px <= x + 4; px++) v = Math.max(v, data[(y + d) * w + px] ?? 0);
    return v;
  };
  const ink = Math.max(60, Math.min(dark(-4), dark(4)) * 0.45);
  const follow = (from: number, dir: number): number => {
    let px = from;
    let n = 0;
    for (let r = y + dir; r >= 0 && r < h && n < GAP * 2; r += dir, n++) {
      let next = -1;
      for (const d of [0, -1, 1]) if (next < 0 && px + d > 0 && px + d < w && data[r * w + px + d] > ink) next = px + d;
      if (next < 0) break;
      px = next;
    }
    return n;
  };
  for (let start = Math.round(x) - 4; start <= x + 4; start++) {
    if ((data[y * w + start] ?? 0) <= ink) continue;
    const up = follow(start, -1);
    const down = follow(start, 1);
    if (Math.min(up, down) >= 6 && up + down >= GAP * 1.12) return true;
  }
  return false;
}

/** Darkness of the line next to a symbol, compared with the rest of it: the lighter side counts. */
function beside(strip: Strip, y: number, x: number, level: number): number {
  const { w, h, data } = strip;
  if (level < 40) return 0;
  const at = (px: number): number => {
    let v = 0;
    for (let d = -1; d <= 1; d++) if (y + d >= 0 && y + d < h && px >= 0 && px < w) v = Math.max(v, data[(y + d) * w + px]);
    return v / level;
  };
  const side = (dir: number): number => {
    let least = 9;
    for (let d = 3; d <= 9; d++) least = Math.min(least, (at(Math.round(x + dir * d)) + at(Math.round(x + dir * (d + 1)))) / 2);
    return least;
  };
  return Math.min(1, side(-1), side(1));
}

/**
 * On a sheet that interrupts its lines for numbers, a "1" or "7" with the line running through it is a stem, an arrow or
 * a rest. Round digits nearly touch the line even then, so only narrow ones are judged, and only they tell what kind of
 * sheet this is.
 */
function interrupted(glyphs: Glyph[]): Glyph[] {
  const good = glyphs.filter((g) => g.sure > 0.9 && /[2345]/.test(g.char));
  if (good.length < 4 || good.filter((g) => g.line0 < 0.62).length < good.length * 0.8) return glyphs;
  return glyphs.filter((g) => g.line0 < 0.85 || !/[123457]/.test(g.char));
}

/** How dark each line is, so that a gap in it stands out. */
function lineLevel(strip: Strip, shift: number): number[] {
  return Array.from({ length: strip.lines }, (_, k) => {
    const y = strip.top + k * GAP + shift;
    const v = [...strip.data.subarray(y * strip.w, (y + 1) * strip.w)].sort((a, b) => a - b);
    return v[Math.floor(v.length * 0.6)] ?? 0;
  });
}

/** Two answers for one spot: keep the surer one. */
function suppress(glyphs: Glyph[]): Glyph[] {
  const kept: Glyph[] = [];
  for (const g of [...glyphs].sort((a, b) => b.sure - a.sure)) if (!kept.some((k) => k.line === g.line && Math.abs(k.x - g.x) < 4.6)) kept.push(g);
  return kept.sort((a, b) => a.line - b.line || a.x - b.x);
}

/** "1" and "2" side by side are twelve. */
export function joinDigits(glyphs: readonly Glyph[]): FretNumber[] {
  const out: FretNumber[] = [];
  const digitWidth = typicalAdvance(glyphs);
  for (let line = 1; line <= 8; line++) {
    const own = glyphs.filter((g) => g.line === line);
    for (let i = 0; i < own.length; i++) {
      const g = own[i];
      if (g.char === '(' || g.char === ')') continue;
      const half = digitWidth / 2;
      const brackets = own[i - 1]?.char === '(' && g.x - own[i - 1].x < GAP * 1.1;
      if (g.char === 'x') {
        out.push({ fret: 0, dead: true, line, x: g.x - half, w: digitWidth, sure: g.sure, brackets, crowded: false });
        continue;
      }
      const next = own[i + 1];
      const gap = next && /\d/.test(next.char) ? next.x - g.x : Infinity;
      const pair = g.char === '1' || g.char === '2' ? Number(g.char + (next?.char ?? '')) : NaN;
      if (gap <= digitWidth * 1.4 && pair >= 10 && pair <= 24) {
        const after = own[i + 2];
        out.push({ fret: pair, dead: false, line, x: g.x - half, w: next.x - g.x + digitWidth, sure: Math.min(g.sure, next.sure), brackets, crowded: gap > digitWidth * 1.22 || (!!after && /\d/.test(after.char) && after.x - next.x < digitWidth * 1.3) });
        i++;
      } else out.push({ fret: Number(g.char), dead: false, line, x: g.x - half, w: digitWidth, sure: g.sure, brackets, crowded: gap <= digitWidth * 1.4 });
    }
  }
  return out.sort((a, b) => a.x + a.w / 2 - b.x - b.w / 2);
}

/** Distance between the two digits of a number on this sheet. Read off the many pairs that stand closest. */
function typicalAdvance(glyphs: readonly Glyph[]): number {
  const gaps: number[] = [];
  glyphs.forEach((g, i) => {
    const next = glyphs[i + 1];
    if (next && next.line === g.line && /[12]/.test(g.char) && /\d/.test(next.char) && next.x - g.x < GAP * 0.95) gaps.push(next.x - g.x);
  });
  gaps.sort((a, b) => a - b);
  return gaps.length >= 3 ? Math.max(6, gaps[Math.floor(gaps.length / 2)]) : GAP * 0.58;
}
