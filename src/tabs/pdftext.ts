/** Puts the loose pieces of text in a PDF page back into lines, with every character in its column. */
import type { Sheet } from './sheet';
import { readHeader } from './text';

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

/** Fret numbers a PDF spells out beat numbers read from the picture. Returns how many were put right. */
export function checkNumbers(sheet: Sheet, pieces: readonly TextPiece[]): number {
  const numbers = pieces.filter((p) => /^\s*(\d{1,2}|[xX])\s*$/.test(p.str));
  let fixed = 0;
  for (const bar of sheet.bars) for (const note of bar.notes) {
    const box = note.box;
    if (!box) continue;
    const own = numbers.filter((p) => {
      const x = p.x + p.w / 2;
      const y = p.y - p.h * 0.35;
      return x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h;
    });
    if (own.length !== 1) continue;
    const word = own[0].str.trim();
    const dead = /x/i.test(word);
    // One half of "12" can be a piece of its own.
    if (!dead && Number(word) !== note.fret && String(note.fret).length !== word.length) continue;
    if (Number(word) !== note.fret && !dead) fixed++;
    if (dead) note.dead = true;
    else if (Number(word) <= 24) note.fret = Number(word);
    if (note.doubt?.startsWith('I’m not sure')) delete note.doubt;
  }
  return fixed;
}
