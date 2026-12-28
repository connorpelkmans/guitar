/** Writes a chart as a typed tab, in the different ways people do. Test material for the tab reader. */
import { barBeats, type Chart, type ChartNote } from '../src/engine/chart';

export interface TabStyle {
  /** Characters per quarter note. */
  perBeat: number;
  /** Dashes between the bar line and the first beat. */
  lead: number;
  names: readonly string[];
  /** Between the string name and the music. */
  open: string;
  barsPerLine: number;
  chords: boolean;
  /** After "10", start the next note one column later instead of keeping the columns true. */
  loose?: boolean;
  bend: (from: number, semitones: number) => string;
  crlf?: boolean;
}

export const STYLES: Record<string, TabStyle> = {
  classic: { perBeat: 4, lead: 1, names: ['e', 'B', 'G', 'D', 'A', 'E'], open: '|', barsPerLine: 4, chords: true, bend: (f, s) => `b${f + s}` },
  wide: { perBeat: 8, lead: 2, names: ['E', 'B', 'G', 'D', 'A', 'E'], open: '|-', barsPerLine: 2, chords: false, bend: () => 'b' },
  tight: { perBeat: 4, lead: 0, names: ['e', 'B', 'G', 'D', 'A', 'E'], open: ':', barsPerLine: 3, chords: true, bend: (f, s) => `b(${f + s})`, crlf: true },
  bare: { perBeat: 6, lead: 1, names: ['', '', '', '', '', ''], open: '|', barsPerLine: 2, chords: false, bend: (_, s) => (s === 1 ? 'b1/2' : s === 2 ? 'bfull' : 'b') },
};

/** Only bars whose notes fall on this style's columns, with room for two-digit frets, can be written without losing anything. */
export function writable(chart: Chart, style: TabStyle): boolean {
  return chart.bars.every((bar) => bar.notes.every((n) => {
    const x = n.at * style.perBeat;
    if (Math.abs(x - Math.round(x)) > 1e-6) return false;
    const next = bar.notes.filter((m) => m.string === n.string && m.at > n.at).sort((a, b) => a.at - b.at)[0];
    // One dash, or the letter of a slur, has to fit before the next number.
    const end = next ? next.at * style.perBeat - 1 : barBeats(chart, bar) * style.perBeat;
    return end - x >= cell(n, style).length;
  }));
}

const cell = (n: ChartNote, style: TabStyle): string => (n.dead ? 'x' : `${n.fret}${n.bend ? style.bend(n.fret, n.bend) : ''}${n.vibrato ? '~' : ''}`);

export function writeTab(chart: Chart, style: TabStyle): string {
  const out: string[] = [`${chart.title} - ${chart.composer || 'Nobody'}`, '', `Tempo: ${chart.bpm} bpm`, `Time: ${chart.meter[0]}/${chart.meter[1]}`, 'Tuning: E A D G B E', ''];
  let line: { rows: string[]; chords: string; marks: string } | null = null;
  const pad = (s: string, n: number): string => s.padEnd(n, ' ');
  const names = style.names.map((n) => n.padEnd(Math.max(...style.names.map((m) => m.length))));
  const flush = (): void => {
    if (!line) return;
    if (line.chords.trim()) out.push(line.chords.trimEnd());
    if (line.marks.trim()) out.push(line.marks.trimEnd());
    out.push(...line.rows, '');
    line = null;
  };
  let count = 0;
  chart.bars.forEach((bar) => {
    if (bar.section || count === style.barsPerLine) {
      flush();
      count = 0;
    }
    if (bar.section) out.push(`[${bar.section}]`);
    line ??= { rows: names.map((n) => n + style.open), chords: '', marks: '' };
    count++;
    const start = line.rows[0].length;
    const width = style.lead + Math.round(barBeats(chart, bar) * style.perBeat);
    const rows = Array.from({ length: 6 }, () => Array<string>(width).fill('-'));
    const x = (at: number): number => style.lead + Math.round(at * style.perBeat);
    for (const n of bar.notes) {
      const text = cell(n, style);
      [...text].forEach((c, i) => {
        if (x(n.at) + i < width) rows[n.string - 1][x(n.at) + i] = c;
      });
      const link = n.hammerOn ? 'h' : n.pullOff ? 'p' : n.slide ? (bar.notes.some((m) => m.string === n.string && m.at < n.at && m.fret > n.fret) ? '\\' : '/') : '';
      if (link && x(n.at) > 0) rows[n.string - 1][x(n.at) - 1] = link;
    }
    if (style.chords && bar.chord) line.chords = `${pad(line.chords, start + style.lead)}${bar.chord} `;
    const muted = bar.notes.filter((n) => n.palmMute);
    const free = bar.notes.filter((n) => !n.palmMute);
    // One stretch of palm muting per run of muted notes.
    const times = [...new Set(muted.map((n) => n.at))].sort((a, b) => a - b);
    let run: number[] = [];
    const runs: number[][] = [];
    for (const t of times) {
      if (run.length && free.some((n) => n.at > run[0] && n.at < t)) {
        runs.push(run);
        run = [];
      }
      run.push(t);
    }
    if (run.length) runs.push(run);
    for (const r of runs) {
      const a = start + x(r[0]);
      const b = start + x(r[r.length - 1]);
      line.marks = pad(line.marks, a) + (b - a >= 3 ? `PM${'-'.repeat(b - a - 2)}|` : b > a ? 'PM'.padEnd(b - a + 1, '-') : 'PM');
    }
    rows.forEach((r, i) => void (line!.rows[i] += `${r.join('')}|`));
  });
  flush();
  return out.join(style.crlf ? '\r\n' : '\n');
}
