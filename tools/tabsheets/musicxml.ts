/** Chart -> MusicXML with a tab staff, printed by MuseScore for test sheets. */
import type { Chart, ChartNote } from '../../src/engine/chart';
import { fretMidi } from '../../src/engine/music';
import { eventsOf } from './events';

const STEPS: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
const TYPES: [number, string, boolean][] = [[4, 'whole', false], [3, 'half', true], [2, 'half', false], [1.5, 'quarter', true], [1, 'quarter', false], [0.75, 'eighth', true], [0.5, 'eighth', false], [0.375, '16th', true], [0.25, '16th', false], [0.125, '32nd', false]];
const DIV = 24;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function musicXml(chart: Chart, both: boolean): string | null {
  const bars = eventsOf(chart);
  if (!bars) return null;
  const flat = bars.flat().flatMap((e) => e.notes);
  const startOf = new Map<ChartNote, string>();
  const last = new Map<number, ChartNote>();
  for (const n of flat) {
    const prev = last.get(n.string);
    if (prev && (n.hammerOn || n.pullOff)) startOf.set(prev, n.hammerOn ? 'hammer-on' : 'pull-off');
    if (prev && n.slide) startOf.set(prev, 'slide');
    last.set(n.string, n);
  }
  const staff = (events: NonNullable<typeof bars>[number], number: number): string => events.map((e) => {
    const [, type, dot] = TYPES.find(([l]) => Math.abs(l - (e.triplet ? e.len * 1.5 : e.len)) < 1e-3)!;
    const tail = `<duration>${Math.round(e.len * DIV)}</duration><voice>${number}</voice><type>${type}</type>${dot ? '<dot/>' : ''}${e.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : ''}<staff>${number}</staff>`;
    if (e.notes.length === 0) return `<note><rest/>${tail}</note>`;
    return e.notes.map((n, i) => {
      const m = fretMidi(6 - n.string, n.fret);
      const [step, alter] = STEPS[m % 12];
      const slur = startOf.get(n);
      const ends = n.hammerOn ? 'hammer-on' : n.pullOff ? 'pull-off' : n.slide ? 'slide' : '';
      const technical = `<technical><string>${n.string}</string><fret>${n.fret}</fret>${ends && ends !== 'slide' ? `<${ends} number="1" type="stop"/>` : ''}${slur && slur !== 'slide' ? `<${slur} number="1" type="start">${slur[0].toUpperCase()}</${slur}>` : ''}</technical>`;
      const slurs = `${ends && ends !== 'slide' ? '<slur type="stop" number="1"/>' : ''}${slur && slur !== 'slide' ? '<slur type="start" number="1"/>' : ''}`;
      const glide = `${ends === 'slide' ? '<slide type="stop" number="1" line-type="solid"/>' : ''}${slur === 'slide' ? '<slide type="start" number="1" line-type="solid"/>' : ''}`;
      const body = tail.replace('<staff>', `${n.dead ? '<notehead>x</notehead>' : ''}<staff>`);
      return `<note>${i ? '<chord/>' : ''}<pitch><step>${step}</step>${alter ? '<alter>1</alter>' : ''}<octave>${Math.floor(m / 12) - 1}</octave></pitch>${body}<notations>${slurs}${glide}${technical}</notations></note>`;
    }).join('');
  }).join('');
  const total = (events: NonNullable<typeof bars>[number]): number => Math.round(events.reduce((a, e) => a + e.len, 0) * DIV);
  const tabNumber = both ? 2 : 1;
  const measures = bars.map((events, b) => {
    const meter = chart.bars[b].meter ?? chart.meter;
    const before = b === 0 ? null : (chart.bars[b - 1].meter ?? chart.meter);
    const time = !before || before[0] !== meter[0] || before[1] !== meter[1] ? `<time><beats>${meter[0]}</beats><beat-type>${meter[1]}</beat-type></time>` : '';
    const tuning = [['E', 2], ['A', 2], ['D', 3], ['G', 3], ['B', 3], ['E', 4]].map(([s, o], i) => `<staff-tuning line="${i + 1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`).join('');
    const attributes = b === 0
      ? `<attributes><divisions>${DIV}</divisions><key><fifths>0</fifths></key>${time}<staves>${tabNumber}</staves>${both ? '<clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>' : ''}<clef number="${tabNumber}"><sign>TAB</sign><line>5</line></clef><staff-details number="${tabNumber}"><staff-lines>6</staff-lines>${tuning}</staff-details></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${chart.bpm}</per-minute></metronome></direction-type></direction>`
      : time ? `<attributes>${time}</attributes>` : '';
    const m = /^([A-G])([#b]?)(m?)(7?)$/.exec(chart.bars[b].chord ?? '');
    const harmony = m ? `<harmony><root><root-step>${m[1]}</root-step>${m[2] ? `<root-alter>${m[2] === '#' ? 1 : -1}</root-alter>` : ''}</root><kind>${m[3] && m[4] ? 'minor-seventh' : m[3] ? 'minor' : m[4] ? 'dominant' : 'major'}</kind></harmony>` : '';
    return `<measure number="${b + 1}">${attributes}${harmony}${staff(events, 1)}${both ? `<backup><duration>${total(events)}</duration></backup>${staff(events, 2)}` : ''}</measure>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><work><work-title>${esc(chart.title)}</work-title></work><identification><creator type="composer">${esc(chart.composer)}</creator></identification><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1">${measures}</part></score-partwise>`;
}
