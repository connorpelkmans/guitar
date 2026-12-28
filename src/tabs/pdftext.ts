/** Puts the loose pieces of text in a PDF page back into lines, with every character in its column. */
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
