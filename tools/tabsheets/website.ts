/**
 * Draws a piece the way tab websites show it on a dark screen: grey lines, bold numbers, short stems under the staff.
 * Notes that last into the next beat are tied: a second stem, and a bow instead of a number.
 */
import { barBeats, type Chart, type ChartNote } from '../../src/engine/chart';
import { eventsOf } from './events';

interface Piece { at: number; len: number; triplet: boolean; notes: ChartNote[]; tied: boolean }

/** Cuts what crosses a beat into tied notes, except where it starts on a beat and fills whole ones. */
function piecesOf(chart: Chart): Piece[][] | null {
  const bars = eventsOf(chart);
  return bars && bars.map((events) => {
    const out: Piece[] = [];
    let sounding: ChartNote[] = [];
    for (const e of events) {
      const tied = e.notes.length === 0 && sounding.length > 0;
      if (e.notes.length) sounding = e.notes;
      const to = e.at + e.len;
      for (let at = e.at; at < to - 1e-3;) {
        const beat = Math.floor(at + 1e-3) + 1;
        const end = Math.abs(at - Math.round(at)) < 1e-3 || to <= beat + 1e-3 ? to : beat;
        out.push({ at, len: end - at, triplet: e.triplet, notes: sounding, tied: tied || at > e.at + 1e-3 });
        at = end;
      }
    }
    return out;
  });
}

const REST: [number, string][] = [[4, '\uE4E3'], [2, '\uE4E4'], [1, '\uE4E5'], [0.5, '\uE4E6'], [0.25, '\uE4E7'], [0.125, '\uE4E8']];

export interface SiteLook { paper: string; line: string; ink: string; soft: string; gap: number; width: number }
export const SITE: Record<string, SiteLook> = {
  'site-dark': { paper: '#1c1d1f', line: '#6d6e70', ink: '#f2f2f2', soft: '#a9aaac', gap: 11, width: 1240 },
  'site-light': { paper: '#ffffff', line: '#b4b4b4', ink: '#161616', soft: '#6a6a6a', gap: 12, width: 1000 },
};

export function website(chart: Chart, look: SiteLook): string | null {
  const bars = piecesOf(chart);
  if (!bars || bars.flat().some((p) => p.triplet)) return null;
  const { gap, width } = look;
  const strings = 6;
  const out: string[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number, w = 1, c = look.line): void => void out.push(`<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${c}" stroke-width="${w}"/>`);
  const text = (x: number, y: number, s: string, size: number, more = '', c = look.ink): void => void out.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${c}" ${more}>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`);
  const own = (p: Piece): number => gap * (1.1 + 2.6 * Math.pow(p.len, 0.6));
  const wide = bars.map((b) => gap * 2.2 + b.reduce((a, p) => a + own(p), 0));
  text(22, 34, chart.title, 20, 'font-weight="700"');
  text(22, 54, `♩ = ${chart.bpm}`, 12, '', look.soft);
  let y = 100;
  const height = gap * (strings - 1);
  for (let from = 0; from < bars.length;) {
    let to = from;
    let sum = 0;
    while (to < bars.length && (to === from || sum + wide[to] <= width - 44)) sum += wide[to++];
    const stretch = to < bars.length || sum > (width - 44) * 0.7 ? (width - 44) / sum : 1;
    let x = 22;
    const end = x + sum * stretch;
    for (let s = 0; s < strings; s++) line(x, y + s * gap, end, y + s * gap);
    line(x, y, x, y + height);
    for (let b = from; b < to; b++) {
      const bar = chart.bars[b];
      const meter = bar.meter ?? chart.meter;
      const before = b === 0 ? null : (chart.bars[b - 1].meter ?? chart.meter);
      text(x + 4, y - gap * 0.8, String(b + 1), 10, 'font-weight="700"', look.soft);
      if (bar.chord) text(x + gap * 1.6, y - gap * 2, bar.chord, 13, '', look.soft);
      let at = x + gap * 1.6;
      if (!before || before[0] !== meter[0] || before[1] !== meter[1]) {
        for (const [i, n] of meter.entries()) text(at, y + gap * (i ? 4.4 : 2.2), String(n), gap * 2.4, 'font-weight="700" text-anchor="middle"');
        at += gap * 1.8;
      }
      const room = (x + wide[b] * stretch - at - gap * 0.4) / bars[b].reduce((a, p) => a + own(p), 0);
      const stems: { x: number; at: number; len: number }[] = [];
      let last = 0;
      for (const p of bars[b]) {
        if (p.notes.length === 0) {
          let left = p.len;
          let rx = at;
          for (const [len, glyph] of REST) while (left >= len - 1e-3) {
            text(rx, y + height / 2, glyph, gap * 4, 'font-family="Bravura" text-anchor="middle"', look.soft);
            left -= len;
            rx += own(p) * room * 0.5;
          }
        } else {
          for (const n of p.notes) {
            const ny = y + (n.string - 1) * gap;
            if (p.tied) out.push(`<path d="M${last + gap * 0.55} ${ny + 1} Q${(last + at) / 2} ${ny + gap * 0.75} ${at} ${ny + 1}" fill="none" stroke="${look.soft}" stroke-width="1.2"/>`);
            else {
              const s = n.dead ? 'x' : String(n.fret);
              out.push(`<rect x="${at - gap * 0.4 * s.length}" y="${ny - 3}" width="${gap * 0.8 * s.length}" height="6" fill="${look.paper}"/>`);
              text(at, ny + gap * 0.38, s, gap * 1.08, 'font-weight="700" text-anchor="middle"');
            }
          }
          stems.push({ x: at, at: p.at, len: p.len });
        }
        last = at;
        at += own(p) * room;
      }
      const y0 = y + height + gap * 1.1;
      const y1 = y + height + gap * 2.6;
      const flags = (len: number): number => (len < 0.249 ? 3 : len < 0.499 ? 2 : len < 0.999 ? 1 : 0);
      for (const [i, s] of stems.entries()) {
        if (s.len >= 3.99) continue;
        const half = s.len >= 1.99;
        line(s.x, half ? (y0 + y1) / 2 : y0, s.x, y1, 1, look.soft);
        if ([3, 1.5, 0.75, 0.375].some((l) => Math.abs(l - s.len) < 1e-3)) out.push(`<circle cx="${s.x + gap * 0.45}" cy="${y1 - gap * (flags(s.len) ? 0.4 + 0.42 * flags(s.len) : 0.1)}" r="1.5" fill="${look.soft}"/>`);
        for (let k = 0; k < flags(s.len); k++) {
          const joins = (o: (typeof stems)[number] | undefined): boolean => !!o && Math.floor(o.at + 1e-3) === Math.floor(s.at + 1e-3) && flags(o.len) > k;
          const by = y1 - k * gap * 0.42;
          if (joins(stems[i + 1])) line(s.x - 0.5, by, stems[i + 1].x + 0.5, by, 2.6, look.soft);
          else if (!joins(stems[i - 1])) line(s.x, by, s.x + (i > 0 && Math.floor(stems[i - 1].at + 1e-3) === Math.floor(s.at + 1e-3) ? -1 : 1) * gap * 0.55, by, 2.6, look.soft);
        }
      }
      x += wide[b] * stretch;
      line(x, y, x, y + height);
    }
    if (to === bars.length) {
      line(x - 3, y, x - 3, y + height);
      line(x, y, x, y + height, 2);
    }
    from = to;
    y += height + gap * 8.6;
  }
  if (chart.bars.some((b) => barBeats(chart, b) <= 0)) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y - 20}" style="background:${look.paper};display:block" font-family="Arial, 'Liberation Sans'">${out.join('')}</svg>`;
}
