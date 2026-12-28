/** Puts the loose pieces of text in a PDF page back into lines, with every character in its column. */
import type { Sheet, SheetBar, SheetNote } from './sheet';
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
  const sure: { bar: SheetBar; note: SheetNote; piece: TextPiece }[] = [];
  const taken = new Set<TextPiece>();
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
      for (const p of own) taken.add(p);
      if (own.length === 0 && letters.some(within)) {
        signs.push(note);
        fixed++;
      }
      if (own.length !== 1) continue;
      const word = own[0].str;
      const dead = /x/i.test(word);
      // One half of "12" can be a piece of its own, with the other half right beside it.
      const half = numbers.some((q) => q !== own[0] && Math.abs(q.y - own[0].y) < q.h * 0.3 && Math.abs(q.x - own[0].x) < q.h * 0.85);
      if (!dead && half && Number(word) !== note.fret && String(note.fret).length !== word.length) continue;
      if (Number(word) !== note.fret && !dead) fixed++;
      if (dead) note.dead = true;
      else if (Number(word) <= 24) note.fret = Number(word);
      if (/^(I’m not sure|Numbers close)/.test(note.doubt ?? '')) delete note.doubt;
      sure.push({ bar, note, piece: own[0] });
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
  return fixed + addMissed(sheet, numbers.filter((p) => !taken.has(p)), sure);
}

/** Numbers of the PDF that stand on a line of the tab, but that the picture didn't give away. */
function addMissed(sheet: Sheet, left: readonly TextPiece[], sure: readonly { bar: SheetBar; note: SheetNote; piece: TextPiece }[]): number {
  if (sure.length < 6) return 0;
  const middle = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1];
  const tall = middle(sure.map((s) => s.piece.h));
  let added = 0;
  for (const p of left) {
    // Time signatures, bar numbers and fingerings have another size or stand elsewhere.
    if (Math.abs(p.h / tall - 1) > 0.12 || Number(p.str) > 24) continue;
    const cx = p.x + p.w / 2;
    const bar = sheet.bars.find((b) => b.box && cx > b.box.x && cx < b.box.x + b.box.w && p.y > b.box.y && p.y - p.h * 0.7 < b.box.y + b.box.h);
    if (!bar?.box) continue;
    // Which line: the one other numbers at this height are on, in the same row of bars.
    const box = bar.box;
    const near = sure.filter((s) => Math.abs(s.bar.box!.y - box.y) < box.h * 0.2 && Math.abs(s.bar.box!.h / box.h - 1) < 0.2);
    const level = near.filter((s) => Math.abs(s.piece.y - p.y) < tall * 0.3);
    if (level.length === 0) continue;
    const line = middle(level.map((s) => s.note.line));
    if (level.some((s) => s.note.line !== line) || bar.notes.some((n) => n.line === line && n.box && cx > n.box.x - 1 && cx < n.box.x + n.box.w + 1)) continue;
    const like = level[0].note;
    const scale = (bar.x1 - bar.x0) / box.w;
    const w = p.w * scale;
    const dead = /x/i.test(p.str);
    bar.notes.push({
      line, fret: dead ? 0 : Number(p.str), ...(dead ? { dead } : {}), x: bar.x0 + (p.x - box.x) * scale, w,
      ...(like.box ? { box: { page: like.box.page, x: cx - like.box.w / 2, y: like.box.y, w: like.box.w, h: like.box.h } } : {}),
    });
    added++;
  }
  return added;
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
