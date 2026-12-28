/** Puts the loose pieces of text in a PDF page back into lines, with every character in its column. */
import type { Sheet, SheetNote } from './sheet';
import { CHORD, readHeader } from './text';

export interface TextPiece {
  str: string;
  x: number;
  /** Baseline, counted downwards from the top of the page. */
  y: number;
  w: number;
  /** Font size. */
  h: number;
}

/** Text of one page, or null when it has none. */
export function pageText(pieces: readonly TextPiece[]): string | null {
  const used = pieces.filter((p) => p.str.trim() !== '' && p.w > 0);
  if (used.length === 0) return null;
  const rows: TextPiece[][] = [];
  for (const p of [...used].sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - p.y) < Math.max(1, Math.min(p.h, row[0].h) * 0.35)) row.push(p);
    else rows.push([p]);
  }
  // The usual width of a character, weighted by how much text has it.
  const widths = used.filter((p) => p.str.length > 3).flatMap((p) => Array.from({ length: Math.min(40, p.str.length) }, () => p.w / p.str.length)).sort((a, b) => a - b);
  const usual = widths[Math.floor(widths.length / 2)] || used[0].w / used[0].str.length;
  const left = Math.min(...used.map((p) => p.x));
  const lines: string[] = [];
  const pitch = rowDistance(rows);
  let last: number | null = null;
  for (const row of rows) {
    // An empty line where there is a gap, so blocks stay apart.
    if (last !== null && pitch > 0) for (let k = 1; k < Math.min(4, Math.round((row[0].y - last) / pitch)); k++) lines.push('');
    last = row[0].y;
    let line = '';
    for (const p of row.sort((a, b) => a.x - b.x)) {
      const column = Math.round((p.x - left) / usual);
      line = line.padEnd(Math.max(column, 0), ' ');
      line += p.str;
    }
    lines.push(line.trimEnd());
  }
  return lines.join('\n');
}

function rowDistance(rows: readonly TextPiece[][]): number {
  const d = rows.slice(1).map((r, i) => r[0].y - rows[i][0].y).filter((x) => x > 0.5).sort((a, b) => a - b);
  return d.length ? d[Math.floor(d.length * 0.4)] : 0;
}

/** Title, tempo, tuning and capo from the words above the first line of music, which starts at `top`. */
export function headOf(pieces: readonly TextPiece[], top: number, sheet: Sheet): void {
  // Music signs are letters of a music font: nothing to read there.
  const words = pieces.filter((p) => p.y < top && /[\p{L}\p{N}=]/u.test(p.str) && !/[\uE000-\uF8FF]/.test(p.str));
  const rows = new Map<number, TextPiece[]>();
  for (const p of [...words].sort((a, b) => a.y - b.y)) {
    const key = [...rows.keys()].find((y) => Math.abs(y - p.y) < p.h * 0.35) ?? p.y;
    rows.set(key, [...(rows.get(key) ?? []), p]);
  }
  const lines = [...rows.values()].map((row) => {
    let text = '';
    let end = 0;
    for (const p of row.sort((a, b) => a.x - b.x)) {
      text += (text && p.x - end > p.h * 0.18 ? ' ' : '') + p.str;
      end = p.x + p.w;
    }
    return { text: text.replace(/\s+/g, ' ').trim(), h: Math.max(...row.map((p) => p.h)) };
  });
  // The title is the largest text, as long as it stands out.
  const named = lines.filter((l) => /\p{L}{2}/u.test(l.text) && l.text.length < 80);
  const largest = Math.max(0, ...named.map((l) => l.h));
  const usual = [...lines.map((l) => l.h)].sort((a, b) => a - b)[Math.floor(lines.length / 2)] ?? 0;
  const title = named.find((l) => l.h === largest);
  if (title && !sheet.title && (largest > usual * 1.15 || lines.length < 3)) sheet.title = title.text;
  const found: Sheet = { spacing: 'even', bars: [], remarks: [], title: sheet.title ?? '-', bpm: sheet.bpm, tuning: sheet.tuning, capo: sheet.capo, meter: sheet.meter };
  readHeader(lines.map((l) => l.text.replace(/^.*?=\s*(\d{2,3})\s*$/, 'tempo $1')), lines.length, found);
  if (sheet.capo === undefined) sheet.capo = found.capo;
  if (!sheet.tuning) sheet.tuning = found.tuning;
  if (!sheet.artist) sheet.artist = found.artist;
  if (!sheet.bpm) sheet.bpm = found.bpm;
}

/** "0  2" in one piece is two numbers. Digits have about the same width, the rest is room between them. */
function apart(p: TextPiece): TextPiece[] {
  const words = [...p.str.matchAll(/\S+/g)];
  if (words.length === 0) return [];
  if (words.length === 1 && words[0][0].length === p.str.length) return [p];
  const letters = p.str.replace(/\s/g, '').length;
  const digit = Math.min(p.h * 0.45, p.w / p.str.length * 1.6);
  const space = Math.max(0, p.w - letters * digit) / Math.max(1, p.str.length - letters);
  return words.map((m) => {
    const before = p.str.slice(0, m.index);
    const gaps = (before.match(/\s/g) ?? []).length;
    return { ...p, str: m[0], x: p.x + gaps * space + (before.length - gaps) * digit, w: m[0].length * digit };
  });
}

/** Fret numbers a PDF spells out beat numbers read from the picture. Returns how many were put right. */
export function checkNumbers(sheet: Sheet, pieces: readonly TextPiece[]): number {
  const words = pieces.filter((p) => /^[\s\dxXpPhH]+$/.test(p.str)).flatMap(apart);
  const numbers = words.filter((p) => /^(\d{1,2}|[xX])$/.test(p.str));
  const letters = words.filter((p) => /^[pPhH]$/.test(p.str));
  let fixed = 0;
  for (const bar of sheet.bars) {
    const signs: SheetNote[] = [];
    for (const note of bar.notes) {
      const box = note.box;
      if (!box) continue;
      const within = (p: TextPiece): boolean => {
        const x = p.x + p.w / 2;
        const y = p.y - p.h * 0.35;
        return x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h;
      };
      const own = numbers.filter(within);
      if (own.length === 0 && letters.some(within)) {
        signs.push(note);
        fixed++;
      }
      if (own.length !== 1) continue;
      const word = own[0].str;
      const dead = /x/i.test(word);
      // One half of "12" can be a piece of its own.
      if (!dead && Number(word) !== note.fret && String(note.fret).length !== word.length) continue;
      if (Number(word) !== note.fret && !dead) fixed++;
      if (dead) note.dead = true;
      else if (Number(word) <= 24) note.fret = Number(word);
      if (note.doubt?.startsWith('I’m not sure')) delete note.doubt;
    }
    // A "P" or "H" between two notes was taken for a number.
    if (signs.length === 0) continue;
    bar.notes = bar.notes.filter((n) => !signs.includes(n));
    for (const sign of signs) {
      const next = bar.notes.filter((n) => n.x > sign.x).sort((a, b) => a.x - b.x || Math.abs(a.line - sign.line) - Math.abs(b.line - sign.line))[0];
      const before = next && bar.notes.filter((n) => n.line === next.line && n.x < next.x).sort((a, b) => b.x - a.x)[0];
      if (before && !before.dead && !next.dead && next.fret !== before.fret) next[next.fret > before.fret ? 'hammer' : 'pull'] = true;
    }
  }
  return fixed;
}

/** Chord names standing over the bars of a PDF. */
export function chordsOver(sheet: Sheet, pieces: readonly TextPiece[]): void {
  const boxed = sheet.bars.filter((b) => b.box && b.chords.length === 0);
  if (boxed.length === 0) return;
  // Letters and signs of one name are often separate pieces: "B Maj7/D" and "#", a bit higher.
  const loose = pieces.filter((p) => p.str.trim() && p.w > 0).sort((a, b) => a.x - b.x);
  const names: { str: string; x: number; y: number }[] = [];
  const used = new Set<TextPiece>();
  for (const p of loose) {
    if (used.has(p) || !/^\s*[A-G]/.test(p.str)) continue;
    let str = p.str.trimEnd();
    let end = p.x + (p.w * str.length) / p.str.length;
    let x = p.x;
    const flush = (): void => {
      for (const word of str.replace(/([A-G][#b]?) (?=maj|min|m\b|sus|add|dim|aug|\d)/gi, '$1').trim().split(/\s{2,}|\s(?=[A-G])/)) {
        const name = word.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/M(?=aj)/g, 'm').replace(/S(?=us)/g, 's').replace(/A(?=dd)/g, 'a');
        if (CHORD.test(name)) names.push({ str: name, x, y: p.y });
        x = end;
      }
    };
    for (const q of loose) {
      if (q === p || used.has(q) || q.x < end - p.h * 0.1 || q.x > end + p.h * 0.45 || Math.abs(q.y - p.y) > p.h * 0.6) continue;
      if (/^\s*[A-G]/.test(q.str) && q.x > end + p.h * 0.3) break;
      str += (q.x > end + p.h * 0.25 && !/^[#♯b♭]/.test(q.str.trim()) ? ' ' : '') + q.str.trim();
      end = q.x + q.w;
      used.add(q);
    }
    flush();
  }
  for (const n of names) {
    // The closest bar under it. Further away it belongs to something else.
    const bar = boxed.filter((b) => n.x > b.box!.x - 12 && n.x < b.box!.x + b.box!.w - 6 && n.y < b.box!.y + b.box!.h * 0.15 && b.box!.y - n.y < b.box!.h * 3.2).sort((a, b) => a.box!.y - b.box!.y)[0];
    if (bar) bar.chords.push({ name: n.str, x: bar.x0 + ((n.x - bar.box!.x) / bar.box!.w) * (bar.x1 - bar.x0) });
  }
  for (const b of boxed) b.chords.sort((a, c) => a.x - c.x);
}
