/** Chart -> alphaTex, printed by alphaTab (the look of Guitar Pro and most tab websites). */
import type { Chart, ChartNote } from '../../src/engine/chart';
import { eventsOf } from './events';

export function alphaTex(chart: Chart, strings = 'E4 B3 G3 D3 A2 E2'): string | null {
  const bars = eventsOf(chart);
  if (!bars) return null;
  const flat = bars.flat().flatMap((e) => e.notes);
  const starts = new Map<ChartNote, string>();
  const last = new Map<number, ChartNote>();
  for (const n of flat) {
    const prev = last.get(n.string);
    if (prev && (n.hammerOn || n.pullOff)) starts.set(prev, 'h');
    if (prev && n.slide) starts.set(prev, 'sl');
    last.set(n.string, n);
  }
  const body = bars.map((events, b) => {
    const meter = chart.bars[b].meter ?? chart.meter;
    const before = b === 0 ? null : (chart.bars[b - 1].meter ?? chart.meter);
    let out = !before || before[0] !== meter[0] || before[1] !== meter[1] ? `\\ts ${meter[0]} ${meter[1]} ` : '';
    if (chart.bars[b].section) out += `\\section "${chart.bars[b].section}" `;
    let chord = chart.bars[b].chord;
    for (const e of events) {
      const plain = e.triplet ? e.len * 1.5 : e.len;
      const base = [4, 2, 1, 0.5, 0.25, 0.125].find((l) => l <= plain + 1e-3)!;
      const fx = [Math.abs(plain - base * 1.5) < 1e-3 ? 'd' : '', e.triplet ? 'tu 3' : '', chord && e.notes.length ? `ch "${chord}"` : ''].filter(Boolean).join(' ');
      if (e.notes.length) chord = undefined;
      const notes = e.notes.map((n) => {
        const own = [n.palmMute ? 'pm' : '', n.letRing ? 'lr' : '', n.vibrato ? 'v' : '', n.bend ? `b (0 ${n.bend * 2})` : '', starts.get(n) ?? ''].filter(Boolean).join(' ');
        return `${n.dead ? 'x' : n.fret}.${n.string}${own ? `{${own}}` : ''}`;
      });
      out += `${notes.length === 0 ? 'r' : notes.length === 1 ? notes[0] : `(${notes.join(' ')})`}.${4 / base}${fx ? `{${fx}}` : ''} `;
    }
    return out;
  }).join('| ');
  const quote = (text: string): string => `"${text.replace(/"/g, "'")}"`;
  return `\\title ${quote(chart.title)} \\artist ${quote(chart.composer)} \\tempo ${chart.bpm} \\tuning (${strings})\n.\n${body}`;
}
