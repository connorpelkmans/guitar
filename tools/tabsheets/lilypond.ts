/** Chart -> LilyPond source. Used to print test sheets with a program that has nothing to do with this app. */
import type { Chart, ChartNote } from '../../src/engine/chart';
import { fretMidi } from '../../src/engine/music';
import { eventsOf } from './events';

const NAMES = ['c', 'cis', 'd', 'dis', 'e', 'f', 'fis', 'g', 'gis', 'a', 'ais', 'b'];
/** As it sounds; the clef with the little 8 does the rest. */
const pitch = (n: ChartNote): string => {
  const m = fretMidi(6 - n.string, n.fret);
  const o = Math.floor(m / 12) - 4;
  return NAMES[m % 12] + (o >= 0 ? "'".repeat(o) : ','.repeat(-o));
};
const VALUES: [number, string][] = [[4, '1'], [3, '2.'], [2, '2'], [1.5, '4.'], [1, '4'], [0.75, '8.'], [0.5, '8'], [0.375, '16.'], [0.25, '16'], [0.125, '32']];
const value = (len: number, triplet: boolean): string => VALUES.find(([l]) => Math.abs(l - (triplet ? len * 1.5 : len)) < 1e-3)![1];

export interface LilyStyle {
  /** 'tab': tab with stems. 'plain': tab without rhythm. 'both': notes above tab. */
  layout: 'tab' | 'plain' | 'both';
  staffSize: number;
  /** Extra settings for the tab numbers. */
  font?: string;
  chords?: boolean;
}

export function lilypond(chart: Chart, style: LilyStyle): string | null {
  const bars = eventsOf(chart);
  if (!bars) return null;
  const all = bars.flat();
  // A slur starts at the note before the one it leads to.
  const starts = new Map<ChartNote, 'slur' | 'gliss'>();
  const last = new Map<number, ChartNote>();
  for (const e of all) for (const n of e.notes) {
    const prev = last.get(n.string);
    if (prev && (n.hammerOn || n.pullOff)) starts.set(prev, 'slur');
    if (prev && n.slide) starts.set(prev, 'gliss');
    last.set(n.string, n);
  }
  let open = false;
  let muted = false;
  const music = bars.map((events, b) => {
    const meter = chart.bars[b].meter ?? chart.meter;
    const before = b === 0 ? null : (chart.bars[b - 1].meter ?? chart.meter);
    let out = !before || before[0] !== meter[0] || before[1] !== meter[1] ? `\\time ${meter[0]}/${meter[1]} ` : '';
    let tuplet = false;
    for (const e of events) {
      const starting = e.triplet && !tuplet;
      if (tuplet && (!e.triplet || Math.abs(e.at % 1) < 1e-3)) {
        out += '} ';
        tuplet = false;
      }
      if (starting || (e.triplet && !tuplet)) {
        out += '\\tuplet 3/2 { ';
        tuplet = true;
      }
      if (e.notes.length === 0) {
        out += `r${value(e.len, e.triplet)} `;
        continue;
      }
      const pm = e.notes.some((n) => n.palmMute);
      if (pm && !muted) out += '\\palmMuteOn ';
      if (!pm && muted) out += '\\palmMuteOff ';
      muted = pm;
      const notes = e.notes.map((n) => `${n.dead ? '\\deadNote ' : ''}${pitch(n)}\\${n.string}`);
      out += (notes.length === 1 && !e.notes[0].dead ? notes[0].replace(/\\(\d)$/, '') : `<${notes.join(' ')}>`) + value(e.len, e.triplet);
      if (notes.length === 1 && !e.notes[0].dead) out += `\\${e.notes[0].string}`;
      const ends = e.notes.some((n) => n.hammerOn || n.pullOff);
      const begins = e.notes.some((n) => starts.get(n) === 'slur');
      if (ends && open) {
        out += ')';
        open = false;
      }
      if (begins && !open) {
        out += '(';
        open = true;
      }
      if (e.notes.some((n) => starts.get(n) === 'gliss')) out += '\\glissando';
      out += ' ';
    }
    if (tuplet) out += '} ';
    return `${out}| % ${b + 1}`;
  }).join('\n  ');
  const chords = chart.bars.map((bar, b) => {
    const [n, d] = bar.meter ?? chart.meter;
    const m = /^([A-G])([#b]?)(m?)(.*)$/.exec(bar.chord ?? '');
    void b;
    if (!m) return `s${d}*${n}`;
    const root = m[1].toLowerCase() + (m[2] === '#' ? 'is' : m[2] === 'b' ? 'es' : '');
    return `${root}${d}*${n}${m[3] || m[4] === '7' || m[4] === '5' ? `:${m[3]}${m[4] === '7' ? '7' : m[4] === '5' ? '5' : ''}` : ''}`;
  }).join(' | ');
  const tab = `\\new TabStaff \\with { stringTunings = #guitar-tuning ${style.font ?? ''} } { ${style.layout === 'tab' ? '\\tabFullNotation' : ''} \\numericTimeSignature \\music }`;
  return `\\version "2.24.0"
#(set-global-staff-size ${style.staffSize})
\\header { title = "${chart.title.replace(/["\\]/g, '')}" composer = "${chart.composer.replace(/["\\]/g, '')}" tagline = ##f }
music = {
  \\tempo 4 = ${chart.bpm}
  ${music}
  \\bar "|."
}
\\score { << ${style.chords ? `\\new ChordNames \\chordmode { ${chords} }` : ''} ${style.layout === 'both' ? '\\new Staff { \\clef "treble_8" \\numericTimeSignature \\music }' : ''} ${tab} >> \\layout { } }
`;
}
