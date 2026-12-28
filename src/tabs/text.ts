/** Reads tabs typed as text: six lines of dashes with fret numbers on them, in all the ways people write them. */
import { STANDARD_LINES, SheetError, USUAL, type RhythmHint, type Sheet, type SheetBar, type SheetNote } from './sheet';

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const CHORD = /^\(?[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|\+)?\d{0,2}(?:(?:maj|sus|add|no|b|#|-|\+)\d{0,2})*(?:\/[A-G][#b]?)?\)?\*?$/;
const SECTION = /^[\s[({*=-]*((?:(?:pre|post)-?\s?)?(?:intro|verse|chorus|bridge|solo|outro|riff|interlude|refrain|ending|coda|hook|breakdown|instrumental|lead|fill|main riff|part|theme|section|strum(?:ming)?|picking|tune|tag|middle)(?:\s+(?:\d{1,2}|[A-D]|riff|solo|part|guitar|lead|rhythm|picking|pattern|x\s?\d+|\d+\s?x|\([^)]*\))|\s+-\s.{1,20})*)[\s\])}*:=-]*$/i;
const RHYTHM_VALUES: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };

interface TabLine {
  /** Row in the text. */
  row: number;
  label: string;
  /** Column where the music starts: after the name and the first bar line. */
  start: number;
  text: string;
}

const SWAPS: [RegExp, string][] = [
  [/\r\n?/g, '\n'], [/\[\/?tab\]|\[\/?ch\]/gi, ''], [/<br\s*\/?>/gi, '\n'], [/<\/?(?:pre|span|strong|em|b|i|u|code|div|p|a)\b[^>]*>/gi, ''],
  [/&gt;/g, '>'], [/&lt;/g, '<'], [/&nbsp;/g, ' '], [/&amp;/g, '&'], [/&#0?39;|[`´]/g, "'"], [/[\u00a0\u2000-\u200a\u3000]/g, ' '], [/[\u200b\u200c\u200d\ufeff]/g, ''],
  [/[‐‑‒–—―−─━╌┄┈ー_]/g, '-'], [/[│┃¦❘∣┆┊╎║‖]/g, '|'], [/[├┤┼┌┐└┘┬┴╟╢╫]/g, '|'], [/♯/g, '#'], [/♭/g, 'b'], [/[∼〜～]/g, '~'], [/½/g, '1/2'], [/×/g, 'x'],
];

export function cleanText(raw: string): string[] {
  let s = raw;
  for (const [from, to] of SWAPS) s = s.replace(from, to);
  return s.split('\n').map((line) => {
    // Tabs jump to the next multiple of eight, as in the editor they were typed in.
    let out = '';
    for (const c of line) out += c === '\t' ? ' '.repeat(8 - (out.length % 8)) : c;
    return out.trimEnd();
  });
}

const LABEL = /^(\s*)([A-Ga-g][#b]?[0-8]?|[1-7])?(\s*)([:\]\[)>]?\|*)(.*)$/;

/** Is this one string of a tab? */
function tabLine(text: string, row: number): TabLine | null {
  const m = LABEL.exec(text);
  // Marks above the music are full of dashes too: "PM-----|", "let ring---", "1.-------".
  if (!m || spansOf(text).length > 0 || /(?:^|\s)\d\.\s?-{2,}/.test(text)) return null;
  let [, , label = '', gap, bar, rest] = m;
  // "5---" without a bar line is a fret, not a string number.
  if (/^\d$/.test(label) && !bar) {
    rest = label + gap + rest;
    label = '';
    gap = '';
  }
  const start = text.length - rest.length;
  // "x4" or a remark behind the last bar line isn't music.
  const body = rest.replace(/\|[^|\-]*$/, '|');
  // Some draw a held note as "3~~~~~" or "3=====".
  const dashes = (body.match(/[-=~]/g) ?? []).length;
  if (dashes < 3) return null;
  const plain = body.replace(/full/gi, '');
  const known = (plain.match(/[-=|:\d\s.*hpbrstgvwxXoOPHTBSVL/\\~^()<>[\]]/g) ?? []).length;
  const strange = plain.length - known;
  const letters = (plain.match(/[A-Za-z]{4,}/g) ?? []).join('').length;
  if (strange > body.length * 0.12 || letters > body.length * 0.15) return null;
  if (dashes / Math.max(1, body.replace(/\s+$/, '').length) < (label || bar ? 0.25 : 0.4)) return null;
  // A ruler: "--------" with nothing else is only a string when it is labelled or has bar lines.
  return { row, label, start, text: body };
}

const barsIn = (text: string): number[] => [...text.matchAll(/\|/g)].map((m) => m.index);

/** A line with words or marks written into it ("--<<THE END>>--|") still belongs to the lines it sits between: its bar lines stand under theirs. */
function likeNeighbour(text: string, row: number, near: string | undefined): TabLine | null {
  if (near === undefined || /\s{4}/.test(text.trim()) || (text.match(/[-=~]/g) ?? []).length < 3) return null;
  const a = barsIn(text);
  const b = barsIn(near);
  if (a.length < 1 || a.length !== b.length || a.some((x, i) => x !== b[i]) || Math.abs(text.length - near.length) > (a.length < 2 ? 0 : 1)) return null;
  const m = LABEL.exec(text)!;
  const start = text.length - m[5].length;
  return { row, label: m[2] ?? '', start, text: m[5].replace(/[A-Za-z<>()]{2,}|\(\w*\)?|[A-Za-z]{3,}/g, (w) => (/^[hpbrxXoL~]+$/.test(w) ? w : '-'.repeat(w.length))) };
}

/**
 * Which of the rows in a group are the strings, when there are one or two too many? Brackets over triplets ("|--3--|") and
 * lines for a barre ("CII-------") are made of dashes too. The strings have their bar lines and names under each other.
 */
function bestWindow(group: TabLine[], size: number, rows: string[]): TabLine[] | null {
  const extra = group.length % size;
  let best: { lines: TabLine[]; score: number } | null = null;
  for (let skip = 0; skip <= extra; skip++) {
    const lines = group.slice(skip, skip + group.length - extra);
    const seen = new Map<string, number>();
    for (const l of lines) {
      const key = `${barsIn(rows[l.row]).join()}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    const named = lines.filter((l) => l.label).length;
    const score = Math.max(...seen.values()) / lines.length + (Math.max(named, lines.length - named) / lines.length) * 0.5;
    if (score > (best?.score ?? 0)) best = { lines, score };
  }
  return best && best.score >= 1.1 ? best.lines : null;
}

/** The same for one line too many right above or below: all the others have names, or bar lines in the same places, and it hasn't. */
function withoutBracket(group: TabLine[], rows: string[]): TabLine[] {
  const bars = group.map((l) => barsIn(rows[l.row]).join());
  for (const k of [0, group.length - 1]) {
    const rest = group.filter((_, i) => i !== k);
    const named = rest.every((l) => l.label) && !group[k].label;
    const other = bars.filter((_, i) => i !== k);
    if (named || (!group[k].label && other[0] !== '' && other.every((b) => b === other[0]) && bars[k] !== other[0])) return rest;
  }
  return group;
}

/** Instruments that share a number of strings with those, told apart by the names of the lines. */
const OTHERS: Record<string, readonly number[]> = { AECG: [69, 64, 60, 67], EADG: [76, 69, 62, 55], DBGDG: [62, 59, 55, 50, 67], CGDAE: [48, 43, 38, 33, 28] };

/** Lines that belong together, plus the rows around them. */
interface Block {
  lines: TabLine[];
}

function findBlocks(rows: string[]): { blocks: Block[]; odd: Map<number, number>; size: number } {
  const lines = rows.map((t, i) => tabLine(t, i));
  const run = (i: number, by: number): number => {
    let n = 0;
    while (lines[i + by * (n + 1)]) n++;
    return n;
  };
  for (let i = 0; i < rows.length; i++) {
    if (lines[i] || !/[-=~]{3}/.test(rows[i])) continue;
    const up = run(i, -1);
    const down = run(i, 1);
    if (up + down === 5 || ((up + down) % 6 !== 0 && !USUAL[up + down])) lines[i] = likeNeighbour(rows[i], i, up ? rows[i - 1] : down ? rows[i + 1] : undefined);
  }
  const blocks: Block[] = [];
  const odd = new Map<number, number>();
  // Some sites double every line break. Then a gap of one empty row still belongs to the same six lines.
  const found = lines.filter((l): l is TabLine => l !== null);
  const doubled = found.length >= 6 && found.filter((l, i) => i > 0 && l.row - found[i - 1].row === 2 && rows[l.row - 1].trim() === '').length > found.length * 0.6;
  let group: TabLine[] = [];
  const groups: TabLine[][] = [];
  const flush = (): void => {
    if (group.length === 5 || group.length === 7) group = withoutBracket(group, rows);
    if (group.length) groups.push(group);
    group = [];
  };
  let lastRow = -9;
  for (const l of lines) {
    if (!l) continue;
    if (l.row - lastRow > (doubled ? 2 : 1)) flush();
    group.push(l);
    lastRow = l.row;
  }
  flush();
  const partial = (g: TabLine[]): boolean => g.length < 6 && g.length >= 2 && g.every((l) => /^[eBGDAE]$/.test(l.label)) && !/^B?G?DAE$/.test(g.map((l) => l.label).join(''));
  // Six strings, unless nothing in the text has six and another number comes up all the time.
  const count = new Map<number, number>();
  for (const g of groups) if (!partial(g)) count.set(g.length, (count.get(g.length) ?? 0) + 1);
  const other = [4, 5, 7, 8].filter((n) => count.has(n)).sort((a, b) => count.get(b)! - count.get(a)!)[0];
  const size = other && !groups.some((g) => g.length % 6 === 0 || partial(g)) && count.get(other)! >= groups.length * 0.5 ? other : 6;
  for (const group of groups) {
    const tops = group.map((l) => /^(e|E4|1)$/.test(l.label));
    if (group.length === size || (size === 6 && partial(group))) blocks.push({ lines: group });
    else if (group.length > size && group.length % size === 0) for (let i = 0; i < group.length; i += size) blocks.push({ lines: group.slice(i, i + size) });
    else if (size === 6 && group.length > 7 && tops.some(Boolean)) {
      // Six lines after every "e", whatever got in between.
      tops.forEach((top, i) => top && i + 6 <= group.length && blocks.push({ lines: group.slice(i, i + 6) }));
    } else if (group.length > size && group.length % size <= 2 && bestWindow(group, size, rows)) {
      const found = bestWindow(group, size, rows)!;
      for (let i = 0; i < found.length; i += size) blocks.push({ lines: found.slice(i, i + size) });
    } else odd.set(group.length, (odd.get(group.length) ?? 0) + 1);
  }
  return { blocks, odd, size };
}

/** Pitches of the lines from their names, choosing the octave nearest to standard tuning. */
export function tuningFromNames(names: readonly string[]): number[] | null {
  const usual = OTHERS[names.map((n) => n[0].toUpperCase()).join('')] ?? USUAL[names.length];
  if (!usual || names.some((n) => !/^[A-Ga-g][#b]?\d?$/.test(n))) return null;
  return names.map((n, i) => {
    const pc = PITCH[n[0].toUpperCase()] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0);
    const base = usual[i];
    let best = pc;
    for (let m = pc; m < 90; m += 12) if (Math.abs(m - base) < Math.abs(best - base)) best = m;
    return best;
  });
}

function tuningFromText(text: string): number[] | null {
  const t = text.trim().toLowerCase();
  if (/^(standard|std|normal)\b/.test(t)) return /half|1\/2|semi|eb/.test(t) ? STANDARD_LINES.map((m) => m - 1) : [...STANDARD_LINES];
  if (/(half|1\/2|semi).*(down|flat|lower)|down.*(half|1\/2)|^eb\b(?!\s*[a-g])/.test(t)) return STANDARD_LINES.map((m) => m - 1);
  if (/(whole|full|1) step down|^d standard/.test(t)) return STANDARD_LINES.map((m) => m - 2);
  if (/drop(ped)?[\s-]*d\b/.test(t)) return [64, 59, 55, 50, 45, 38];
  if (/drop(ped)?[\s-]*c#|drop(ped)?[\s-]*db/.test(t)) return [63, 58, 54, 49, 44, 37];
  if (/drop(ped)?[\s-]*c\b/.test(t)) return [62, 57, 53, 48, 43, 36];
  if (/dadgad/.test(t.replace(/[\s-]/g, ''))) return [62, 57, 55, 50, 45, 38];
  if (/open[\s-]*g\b/.test(t)) return [62, 59, 55, 50, 43, 38];
  if (/open[\s-]*d\b(?!\s*m)/.test(t)) return [62, 57, 54, 50, 45, 38];
  if (/open[\s-]*e\b/.test(t)) return [64, 59, 56, 52, 47, 40];
  if (/open[\s-]*a\b/.test(t)) return [64, 61, 57, 52, 45, 40];
  if (/open[\s-]*c\b/.test(t)) return [64, 60, 55, 48, 43, 36];
  if (/open[\s-]*d ?m/.test(t)) return [62, 57, 53, 50, 45, 38];
  if (/drop(ped)?[\s-]*b\b/.test(t)) return [61, 56, 52, 47, 42, 35];
  if (/drop(ped)?[\s-]*a\b/.test(t)) return [59, 54, 50, 45, 40, 33];
  const all = /^([a-g][#b]?) standard/.exec(t);
  if (all) return STANDARD_LINES.map((m) => m - ((((40 - PITCH[all[1][0].toUpperCase()] - (all[1][1] === '#' ? 1 : all[1][1] === 'b' ? -1 : 0)) % 12) + 12) % 12));
  // "D-A-D-G-B-D, Capo 4th fret": the names, then something else.
  const list = /^[\s(:]*((?:[A-G][#b]?|[a-g][#b]?(?![a-z]))(?:[\s,\-/|]*(?:[A-G][#b]?|[a-g][#b]?(?![a-z]))){3,7})(?![A-Za-z#])/.exec(text)?.[1] ?? '';
  const names = list.match(/[A-Ga-g][#b]?/g);
  if (names && USUAL[names.length]) return tuningFromNames([...names].reverse());
  return null;
}

const DOUBT = {
  brackets: 'In brackets on the sheet. It may be a held or very soft note.',
  crowded: 'Two numbers right next to each other. This could be one fret or two notes.',
  widths: 'The lines of this bar don’t have the same length, so the timing may be off.',
};

/** Everything on one string within one bar. */
function readString(text: string, line: number, offset: number, say: (s: string) => void): SheetNote[] {
  const notes: SheetNote[] = [];
  /** A technique waiting for the note it leads to. */
  let link: { kind: 'hammer' | 'pull' | 'slide'; at: number } | null = null;
  let i = 0;
  const last = (): SheetNote | undefined => notes[notes.length - 1];
  const near = (n: SheetNote | undefined): n is SheetNote => !!n && i - (n.x - offset + n.w) <= 2;
  const add = (fret: number, x: number, w: number, more: Partial<SheetNote> = {}): void => {
    const n: SheetNote = { line, fret, x: x + offset, w, ...more };
    const prev = last();
    if (link && prev && !prev.dead && !n.dead) {
      if (link.kind === 'slide') {
        if (prev.fret !== fret && prev.fret > 0 && fret > 0) n.slide = true;
      } else if (prev.fret !== fret) n[fret > prev.fret ? 'hammer' : 'pull'] = true;
    } else if (link?.kind === 'slide') say('Slides from or to nowhere are left out; the notes stay.');
    link = null;
    notes.push(n);
  };
  while (i < text.length) {
    const c = text[i];
    const rest = text.slice(i);
    // Harmonics: <12>, [12].
    const harmonic = /^[<[](\d{1,2})[>\]]/.exec(rest);
    if (harmonic) {
      if (Number(harmonic[1]) === 12) add(12, i, harmonic[0].length);
      else say('Harmonics are left out: they sound at a different pitch than the fret.');
      i += harmonic[0].length;
      continue;
    }
    // Bends: 7b9, 7b(9), 7b9r7, 7bf, 7b1/2, 7b.
    const bend = /^(?:p?b|\^)\(?(?:(\d{1,2})(?!\/)|(1 ?1\/2|1\/2|1\/4|3\/4)|(full|f|h))?\)?/i.exec(rest);
    if (bend && near(last()) && !(c === '^' && bend[1] && Number(bend[1]) !== last()!.fret && Math.abs(Number(bend[1]) - last()!.fret) > 3)) {
      const n = last()!;
      const to = bend[1] ? Number(bend[1]) - n.fret : bend[2] ? (bend[2] === '1/2' ? 1 : bend[2] === '1/4' ? 0.5 : bend[2] === '3/4' ? 1.5 : 3) : bend[3] ? (/^h/i.test(bend[3]) ? 1 : 2) : 2;
      if (to > 0 && to <= 3 && n.fret > 0) n.bend = to;
      else if (to > 3) say('Bends of more than three semitones are left out; the notes stay.');
      if (!bend[1] && !bend[2] && !bend[3] && !n.doubt) n.doubt = 'A bend without a target. I took a full bend, two frets up.';
      i += bend[0].length;
      const release = /^-?r\(?\d{0,2}\)?/i.exec(text.slice(i));
      if (release) i += release[0].length;
      n.w = i - (n.x - offset);
      continue;
    }
    const number = /^(\(?)(\d{1,3})(\)?)/.exec(rest);
    if (number) {
      const [all, open, digits, close] = number;
      const x = i + open.length;
      const brackets = open && close ? { doubt: DOUBT.brackets } : {};
      if (Number(digits) <= 24 && digits.length <= 2) add(Number(digits), x, digits.length, brackets);
      else {
        // "57" can't be a fret: two notes typed without a dash. "101" is ten and one, or one and one-oh-one: ask.
        const parts = digits.length === 3 && Number(digits.slice(0, 2)) <= 24 && digits[2] !== '0' ? [digits.slice(0, 2), digits[2]] : digits.length === 3 ? [digits[0], digits.slice(1)] : [...digits];
        let at = x;
        for (const p of parts) {
          add(Number(p), at, p.length, { doubt: DOUBT.crowded });
          at += p.length;
        }
      }
      i += all.length;
      continue;
    }
    if (/[xX]/.test(c)) add(0, i, 1, { dead: true });
    else if (/[oO]/.test(c) && /[-hp|]/.test(text[i + 1] ?? '-')) add(0, i, 1);
    else if (/[hH]/.test(c)) link = { kind: 'hammer', at: i };
    else if (/[pP]/.test(c)) link = { kind: 'pull', at: i };
    else if (c === '/' || c === '\\' || /[sS]/.test(c)) link = near(last()) || /^[/\\sS]-?\d/.test(rest) ? { kind: 'slide', at: i } : null;
    else if (/[~vVwW]/.test(c) && last() && i - (last()!.x - offset + last()!.w) <= 3) {
      const n = last()!;
      while (/[~vVwW-]/.test(text[i + 1] ?? '') && /[~vVwW]/.test(text.slice(i + 1, i + 3))) i++;
      if (!n.dead) n.vibrato = true;
      n.w = i + 1 - (n.x - offset);
    } else if (c === '-' && link && i - link.at > 2) {
      if (link.kind === 'slide') say('Slides from or to nowhere are left out; the notes stay.');
      link = null;
    }
    i++;
  }
  return notes;
}

interface Segment {
  from: number;
  to: number;
}

/** Bar lines of a block: columns where nearly every string has one. */
function splitBars(lines: TabLine[]): { cells: string[][]; spans: Segment[]; crooked: boolean[]; marks: { start: boolean; end: boolean }[] } {
  const texts = lines.map((l) => l.text);
  const clean = (t: string): string[] => t.split(/\|+/);
  const per = texts.map(clean);
  const counts = per.map((p) => p.length);
  const same = counts.every((c) => c === counts[0]);
  const width = Math.max(...texts.map((t) => t.length));
  const cells: string[][] = [];
  const spans: Segment[] = [];
  const crooked: boolean[] = [];
  const aligned: number[] = [];
  for (let x = 0; x < width; x++) if (texts.filter((t) => t[x] === '|').length >= Math.ceil(texts.length * 0.6)) aligned.push(x);
  const straight = texts.every((t) => [...t].every((c, x) => c !== '|' || aligned.includes(x)));
  const push = (row: string[], from: number, to: number, off: boolean): void => {
    if (row.every((t) => /^[\s:*oO.]*$/.test(t))) return;
    cells.push(row);
    spans.push({ from, to });
    crooked.push(off);
  };
  if (same && !straight && counts[0] > 1) {
    // The bar lines don't sit under each other: somebody typed one dash too many. Bar by bar they still match.
    const at = texts.map(() => 0);
    for (let k = 0; k < counts[0]; k++) {
      const row = per.map((p) => p[k]);
      const long = Math.max(...row.map((t) => t.length));
      push(row, at[0], at[0] + long, row.some((t) => t.length !== row[0].length) && k < counts[0] - 1);
      texts.forEach((t, s) => {
        at[s] += row[s].length;
        while (t[at[s]] === '|') at[s]++;
      });
    }
  } else {
    let from = 0;
    for (const x of [...aligned, width]) {
      if (x > from) push(texts.map((t) => t.slice(from, x).padEnd(x - from, ' ').replaceAll('|', '-')), from, x, false);
      from = x + 1;
    }
  }
  const marks = cells.map((row) => ({
    start: row.filter((t) => /^\s*[:*oO.]-/.test(t) || /^:/.test(t)).length >= 1 && row.filter((t) => /^[:*oO.]/.test(t)).length >= 2,
    end: row.filter((t) => /[:*oO.]\s*$/.test(t)).length >= 2,
  }));
  return { cells, spans, crooked, marks };
}

const wordsOf = (text: string): { word: string; x: number }[] => [...text.matchAll(/\S+/g)].map((m) => ({ word: m[0], x: m.index }));

/** Letters for note lengths above or below the tab: "q  e e  q." or "Q E E Q". */
function rhythmLine(text: string): RhythmHint[] | null {
  const w = wordsOf(text.replaceAll('|', ' '));
  if (w.length < 2 || !w.every((x) => /^\+?[whqestWHQEST]\.?(?:3|t)?$/.test(x.word))) return null;
  return w.map(({ word, x }) => {
    const v = RHYTHM_VALUES[word.replace('+', '')[0].toLowerCase()];
    return { x, len: v * (word.includes('.') ? 1.5 : 1) * (/[3t]$/.test(word) && word.length > 1 ? 2 / 3 : 1) };
  });
}

/** Counting under the tab: "1 & 2 & 3 & 4 &", "1 e + a 2". */
function countLine(text: string): RhythmHint[] | null {
  const w = [...text.matchAll(/[1-9]|&|\+|\be\b|\ba\b|\bn\b|\band\b/g)].map((m) => ({ word: m[0], x: m.index }));
  if (w.filter((x) => /\d/.test(x.word)).length < 2 || /[^\s\d&+eaniod|.,]/.test(text) || !/[&+]|1\s+2\s+3/.test(text)) return null;
  let beat = 0;
  const out: RhythmHint[] = [];
  for (const { word, x } of w) {
    if (/\d/.test(word)) beat = Number(word) - 1;
    out.push({ x, at: beat + (/\d/.test(word) ? 0 : word === 'e' ? 0.25 : word === 'a' ? 0.75 : 0.5) });
  }
  return out;
}

const chordLine = (text: string): { word: string; x: number }[] | null => {
  const w = wordsOf(text.replace(/[|%]/g, ' '));
  const extra = /^(?:N\.?C\.?|-+|\/+|x\d|\(x?\d+x?\)|\*+)$/i;
  return w.length > 0 && w.every((x) => CHORD.test(x.word) || extra.test(x.word)) && w.some((x) => CHORD.test(x.word)) ? w.filter((x) => CHORD.test(x.word)) : null;
};

/** "P.M.-----|" and "let ring - - -": where the marks run, in columns. */
function spansOf(text: string): { kind: 'palmMute' | 'letRing'; from: number; to: number }[] {
  return [...text.matchAll(/((?<![a-z])p\.?\s?m\.?(?![a-z])|palm[\s-]?mute[sd]?|let[\s-]ring)([\s.\-=>]*\|?)/gi)].map((m) => ({
    kind: /^l/i.test(m[1]) ? 'letRing' : 'palmMute', from: m.index, to: m.index + (/[-.=]/.test(m[2]) ? m[0].trimEnd().length : m[1].length),
  }));
}

const REPEAT = /(?:\(|\[|\b)(?:x\s?(\d{1,2})|(\d{1,2})\s?x|(?:repeat|play)\s+(?:x\s?)?(\d{1,2})(?:\s?x|\s+times)?)\b/i;
const repeatIn = (t: string): number => {
  const m = REPEAT.exec(t);
  const n = m ? Number(m[1] ?? m[2] ?? m[3]) : 0;
  return n >= 2 && n <= 16 ? n : 0;
};

export function readTextTab(raw: string): Sheet {
  const rows = cleanText(raw);
  const { blocks, odd, size } = findBlocks(rows);
  if (blocks.length === 0) {
    if (rows.some((r) => chordLine(r)) && !rows.some((r) => tabLine(r, 0))) throw new SheetError('I see chord names and words, but no tab: six lines of dashes with fret numbers on them.');
    throw new SheetError('I can’t find a tab in this text. I need six lines of dashes with fret numbers on them, like “e|--0--3--|”.');
  }
  const remarks = new Set<string>();
  const say = (s: string): void => void remarks.add(s);
  if (odd.size) say('Some groups of lines don’t have as many strings as the rest. I left those out.');
  const sheet: Sheet = { spacing: 'even', bars: [], remarks: [], text: rows };
  readHeader(rows, blocks[0].lines[0].row, sheet);

  let firstNames: string[] | null = null;
  let section: string | undefined;
  let lastRow = -1;
  for (const block of blocks) {
    const { lines } = block;
    const top = lines[0].row;
    const bottom = lines[lines.length - 1].row;
    const { cells, spans, crooked, marks } = splitBars(lines);
    // Columns in the rows around the tab are counted from the left edge of the page.
    const shift = lines[0].start;
    const lineOf = (k: number): number => (lines.length === size ? k + 1 : ['e', 'B', 'G', 'D', 'A', 'E'].indexOf(lines[k].label) + 1 || k + 1);
    if (lines.length < size) say('Some lines were left out of the tab. I took those strings as silent.');
    if (!firstNames && lines.length === size && lines.every((l) => /^[A-Ga-g]/.test(l.label))) firstNames = lines.map((l) => l.label);

    const bars: SheetBar[] = cells.map((row, b) => {
      const { from, to } = spans[b];
      const bar: SheetBar = { x0: from + shift, x1: to + shift, notes: [], chords: [], row: top };
      row.forEach((text, k) => {
        const inner = text.replace(/^(\s*)[:*oO.](?=[-\s]|$)/, '$1-').replace(/[:*oO.](\s*)$/, '-$1');
        for (const n of readString(inner, lineOf(k), from + shift, say)) bar.notes.push({ ...n, row: lines[k].row, ...(crooked[b] && !n.doubt ? { doubt: DOUBT.widths } : {}) });
      });
      // The dots of a repeat sign take up room, but no time.
      if (marks[b].start) {
        bar.repeatStart = true;
        bar.x0++;
      }
      if (marks[b].end) {
        bar.repeatEnd = 2;
        bar.x1--;
      }
      return bar;
    });
    // Everything written between this block and the one above it.
    const barAt = (x: number): SheetBar | undefined => bars.find((b) => x < b.x1 + 1) ?? bars[bars.length - 1];
    const isStart = (b: SheetBar | undefined, x: number): boolean => !!b && x <= b.x0 + 2;
    const around: { text: string; row: number; above: boolean }[] = [];
    for (let r = lastRow + 1; r < top; r++) around.push({ text: rows[r], row: r, above: true });
    const next = blocks[blocks.indexOf(block) + 1]?.lines[0].row ?? rows.length;
    for (let r = bottom + 1; r < Math.min(next, bottom + 4) && rows[r].trim(); r++) around.push({ text: rows[r], row: r, above: false });

    for (const { text, row, above } of around) {
      if (!text.trim()) continue;
      const close = above ? top - row <= 4 : true;
      const named = SECTION.exec(text) ?? /^\s*\[([^\]]{2,40})\]/.exec(text);
      if (named && above) {
        section = named[1].trim().replace(/\s*[:-]$/, '');
        const n = repeatIn(section);
        if (n) section = section.replace(REPEAT, '').replace(/[([\])]/g, '').trim();
        continue;
      }
      if (!close) continue;
      const own = above || row < next - 1;
      const rhythm = own ? (rhythmLine(text) ?? countLine(text)) : null;
      if (rhythm) {
        for (const h of rhythm) (barAt(h.x)!.rhythm ??= []).push(h);
        continue;
      }
      const chords = above ? chordLine(text) : null;
      if (chords) {
        for (const c of chords) barAt(c.x)?.chords.push({ name: c.word.replace(/[()*]/g, ''), x: c.x });
        continue;
      }
      for (const s of spansOf(text)) for (const b of bars) for (const n of b.notes) if (n.x >= s.from - 1 && n.x <= s.to && !n.dead) n[s.kind] = true;
      const ends = [...text.matchAll(/(?:^|[\s|])(\d)\.\s?-{2,}|\|(\d)\.?\s*-*\|?/g)];
      if (above && ends.length) for (const m of ends) {
        const b = barAt(m.index + 1);
        if (b) b.endings = (b.endings ?? 0) | (1 << (Number(m[1] ?? m[2]) - 1));
      }
      if (!above && row === bottom + 1 && /[a-z]{2}/i.test(text) && !repeatIn(text) && !spansOf(text).length && text.trim().length > (bars[bars.length - 1].x1 - bars[0].x0) * 0.4) {
        for (const w of wordsOf(text)) {
          const b = barAt(w.x);
          if (b) b.lyric = b.lyric ? `${b.lyric} ${w.word}` : w.word;
        }
      }
    }
    // "x4" behind the last bar line, or on a line of its own right under or over the tab.
    const tail = Math.max(...lines.map((l) => repeatIn(rows[l.row].slice(rows[l.row].lastIndexOf('|')))), ...around.filter((a) => (!a.above || top - a.row === 1) && a.text.trim().length < 24).map((a) => repeatIn(a.text)));
    if (tail && bars.length) {
      const end = [...bars].reverse().find((b) => b.repeatEnd) ?? bars[bars.length - 1];
      end.repeatEnd = tail;
      if (!bars.some((b) => b.repeatStart)) bars[0].repeatStart = true;
    }
    if (section && bars[0]) {
      bars[0].section = section;
      section = undefined;
    }
    for (const b of bars) {
      b.chords.sort((x, y) => x.x - y.x);
      b.notes.sort((x, y) => x.x - y.x || x.line - y.line);
      if (b.rhythm) b.rhythm.sort((x, y) => x.x - y.x);
      if (b.section === undefined && isStart(b, -1)) delete b.section;
    }
    sheet.bars.push(...bars);
    lastRow = bottom;
  }
  if (sheet.tuning && sheet.tuning.length !== size) {
    // "Drop D" on a bass means its thickest string too.
    if (size === 4) sheet.tuning = sheet.tuning.slice(2).map((m) => m - 12);
    else delete sheet.tuning;
  }
  if (!sheet.tuning && firstNames) sheet.tuning = tuningFromNames(firstNames) ?? undefined;
  if (!sheet.tuning && size !== 6) sheet.tuning = [...USUAL[size]];
  if (!sheet.bars.some((b) => b.notes.length)) throw new SheetError('This tab has strings, but no fret numbers on them.');
  sheet.remarks = [...remarks];
  return sheet;
}

/** Lines that archives and mail programs put above a tab. */
const BOILERPLATE = /private study|author's own work|(?:tabl?ature|file) (?:is|represents)|interpretation of the|does not assume|legal liability|copyright|^(?:date|to|cc|reply-to|message-id|received|mime|content)\s*:/i;

/** Title, artist, tuning, capo, tempo and time, wherever they are written. */
export function readHeader(rows: string[], firstTab: number, sheet: Sheet): void {
  const plain: string[] = [];
  rows.forEach((row, r) => {
    const t = row.replace(/^[\s#*=|/>-]+|[\s#*=|/-]+$/g, '');
    if (!t || t.length > 120 || BOILERPLATE.test(t)) return;
    const field = /^(title|song|name|artist|band|by|author|composer|performed by|tabbed by|tab by|tuning|tuned|capo|tempo|bpm|time(?: sig(?:nature)?)?|key|album|difficulty|e-?mail|from)\b\s*(?:[:=\-]|is\b)?\s*(.*)$/i.exec(t);
    const key = field?.[1].toLowerCase() ?? '';
    const value = field?.[2].trim() ?? '';
    if (/^(title|song|name)$/.test(key) && value && !sheet.title) sheet.title = value.replace(/^["']|["']$/g, '');
    else if (/^(artist|band|by|author|composer|performed by)$/.test(key) && value && !sheet.artist) sheet.artist = value;
    else if (/^(tuning|tuned)$/.test(key) && !sheet.tuning) sheet.tuning = tuningFromText(value) ?? undefined;
    else if (key === 'capo' && sheet.capo === undefined) sheet.capo = /no|none/i.test(value) ? 0 : Number(/\d+/.exec(value)?.[0] ?? 0);
    else if (r < firstTab && !field && !SECTION.test(t) && /[a-z]{2}/i.test(t) && !chordLine(row)) plain.push(t);
    // "Tuning: D A D G B E, Capo 4th fret" in one line.
    const capo = /\bcapo\D{0,12}?(\d{1,2})(?!\d)/i.exec(t);
    if (capo && sheet.capo === undefined && r < firstTab && Number(capo[1]) <= 12) sheet.capo = Number(capo[1]);
    const tempo = /(?:tempo|bpm|speed|[♩q])\s*(?:[:=~]|is|about)*\s*(\d{2,3})\b|\b(\d{2,3})\s*(?:bpm|beats per minute)/i.exec(t);
    if (tempo && !sheet.bpm) {
      const n = Number(tempo[1] ?? tempo[2]);
      if (n >= 30 && n <= 300) sheet.bpm = n;
    }
    const time = /(?:time(?: sig(?:nature)?)?\s*[:=]?\s*|^|\s)(\d{1,2})\/(2|4|8|16)\b(?!\d)/i.exec(t);
    if (time && !sheet.meter && Number(time[1]) >= 2 && Number(time[1]) <= 12 && (r < firstTab || /time/i.test(t)) && !/step|bend/i.test(t)) sheet.meter = [Number(time[1]), Number(time[2])];
    if (!sheet.tuning && /drop(ped)?[\s-]*(?:[abd]|c#?|db)\b|(half|whole|full|1\/2)[\s-]step (?:down|lower)|\bopen[\s-][acdeg]\b|dadgad|[a-g][#b]? standard tuning/i.test(t) && r < firstTab) sheet.tuning = tuningFromText(t) ?? undefined;
  });
  const split = /^(.{1,70}?)\s+(?:-|by)\s+(.+?)(?:\s+(?:tab|chords|guitar tab).*)?$/i.exec(plain[0] ?? '');
  if (!sheet.title && plain[0] && (split || plain[0].length <= 70) && !/^(https?:|www\.)/.test(plain[0])) {
    sheet.title = (split ? split[1] : plain[0]).replace(/\s*\(?\b(?:guitar )?tab(s|lature)?\b\)?\s*$/i, '').trim() || undefined;
    if (split && !sheet.artist) sheet.artist = split[2];
  }
}
