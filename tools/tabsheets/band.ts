/**
 * Our own pieces as ordinary notes, alone or as a score for a whole band, to measure how well the note reader works.
 * One MusicXML file per score; MuseScore, LilyPond (through musicxml2ly) and alphaTab print it.
 */
import { barBeats, type Chart, type ChartNote } from '../../src/engine/chart';
import { fretMidi } from '../../src/engine/music';
import { Rng } from '../../src/engine/rng';
import { eventsOf } from './events';

export interface Sound { at: number; len: number; midi: number }
interface Ev { at: number; len: number; triplet: boolean; midi: number[]; tieFrom?: boolean; tieTo?: boolean; words?: string }
export interface BandPart {
  name: string;
  short: string;
  clef: 'G' | 'G8' | 'G15' | 'F' | 'P';
  /** One or two voices, bar by bar. */
  voices: Ev[][][];
  /** What it sounds like, bar by bar: ties joined. */
  truth: Sound[][];
}
export interface Band { title: string; bpm: number; key: number; meters: [number, number][]; parts: BandPart[] }

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const SHARPS = [3, 0, 4, 1, 5, 2, 6];
const keyAlter = (letter: number, key: number): number => (key > 0 ? (SHARPS.slice(0, key).includes(letter) ? 1 : 0) : key < 0 && SHARPS.slice(7 + key).includes(letter) ? -1 : 0);

/** Name of a pitch in a key: as in the key where possible, else with the sign that belongs to it. */
export function spell(midi: number, key: number): { letter: number; alter: number; octave: number } {
  const options = LETTERS.flatMap((_, letter) => [-1, 0, 1].flatMap((alter) => {
    const octave = Math.floor((midi - NATURAL[letter] - alter) / 12) - 1;
    return NATURAL[letter] + alter + (octave + 1) * 12 === midi ? [{ letter, alter, octave }] : [];
  }));
  const cost = (o: { letter: number; alter: number }): number => (o.alter === keyAlter(o.letter, key) ? 0 : o.alter === 0 ? 1 : (o.alter > 0) === (key >= 0) ? 2 : 3);
  return options.sort((a, b) => cost(a) - cost(b))[0];
}

/** The key with the fewest signs in front of notes. */
function keyOf(notes: readonly number[]): number {
  let best = { key: 0, cost: Infinity };
  for (const key of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const scale = NATURAL.map((n, letter) => (n + keyAlter(letter, key) + 12) % 12);
    const cost = notes.filter((n) => !scale.includes(n % 12)).length + Math.abs(key) * 0.1;
    if (cost < best.cost) best = { key, cost };
  }
  return best.key;
}

const midiOf = (n: ChartNote): number => fretMidi(6 - n.string, n.fret);

/** Splits what crosses a beat from between two beats, with a tie. */
function split(events: readonly { at: number; len: number; triplet: boolean; midi: number[] }[]): Ev[] {
  const out: Ev[] = [];
  for (const e of events) {
    const to = e.at + e.len;
    let at = e.at;
    while (at < to - 1e-3) {
      const beat = Math.floor(at + 1e-3) + 1;
      const end = e.triplet || Math.abs(at - Math.round(at)) < 1e-3 || to <= beat + 1e-3 ? to : beat;
      out.push({ at, len: end - at, triplet: e.triplet, midi: e.midi, tieTo: e.midi.length > 0 && end < to - 1e-3, tieFrom: e.midi.length > 0 && at > e.at + 1e-3 });
      at = end;
    }
  }
  return out;
}

function voiceOf(chart: Chart, pick: (n: ChartNote) => boolean): Ev[][] | null {
  const own: Chart = { ...chart, bars: chart.bars.map((b) => ({ ...b, notes: b.notes.filter((n) => pick(n) && !n.dead) })) };
  const events = eventsOf(own);
  return events && events.map((bar) => split(bar.map((e) => ({ at: e.at, len: e.len, triplet: e.triplet, midi: [...new Set(e.notes.map(midiOf))].sort((a, b) => a - b) }))));
}

const truthOf = (voices: readonly Ev[][][], bars: number): Sound[][] => Array.from({ length: bars }, (_, b) => {
  const out: Sound[] = [];
  for (const v of voices) for (const e of v[b]) for (const midi of e.midi) {
    if (e.tieFrom) {
      const before = out.filter((s) => s.midi === midi).at(-1);
      if (before) before.len += e.len;
    } else if (!out.some((s) => s.midi === midi && Math.abs(s.at - e.at) < 1e-3)) out.push({ at: e.at, len: e.len, midi });
  }
  return out;
});

const WORDS = 'light on the wa- ter slow go home a- gain we sing o- ver and o- ver stay with me now'.split(' ');

/** Now and then the last note of a bar is held into the next one, in place of what started there. */
function holdOver(voice: Ev[][], rng: Rng): void {
  for (let b = 1; b < voice.length; b++) {
    const last = voice[b - 1].at(-1);
    const [first, ...more] = voice[b];
    if (!last?.midi.length || !first?.midi.length || last.midi.length !== first.midi.length || first.triplet || last.triplet || rng.next() > 0.45) continue;
    last.tieTo = first.tieFrom = true;
    delete first.words;
    first.midi = last.midi;
    for (const e of more) {
      if (!e.tieFrom) break;
      e.midi = last.midi;
    }
  }
}

/**
 * `whole`: singer, second guitar, bass and drums around it. `held`: with notes held over bar lines, which our pieces don't have.
 * Null when the rhythm can't be written.
 */
export function bandOf(chart: Chart, whole: boolean, seed: number, plainClef = false, held = false): Band | null {
  const rng = new Rng(seed);
  const two = chart.bars.some((b) => b.notes.some((n) => n.voice === 'bass')) && chart.bars.some((b) => b.notes.some((n) => n.voice === 'melody'));
  const main = two ? [voiceOf(chart, (n) => n.voice !== 'bass'), voiceOf(chart, (n) => n.voice === 'bass')] : [voiceOf(chart, () => true)];
  if (main.some((v) => !v)) return null;
  const count = chart.bars.length;
  const meters = chart.bars.map((b): [number, number] => [...(b.meter ?? chart.meter)]);
  const guitar: BandPart = { name: whole ? 'Guitar 1' : '', short: whole ? 'Gtr. 1' : '', clef: plainClef ? 'G' : 'G8', voices: main as Ev[][][], truth: [] };
  const parts = [guitar];
  const key = keyOf(chart.bars.flatMap((b) => b.notes.map(midiOf)));
  if (whole) {
    const rest = (b: number): Ev[] => [{ at: 0, len: barBeats(chart, chart.bars[b]), triplet: false, midi: [] }];
    // The top line of the guitar, sung, with bars of rest.
    const top = voiceOf(chart, () => true)!.map((bar, b) => (rng.next() < 0.25 ? rest(b) : bar.map((e, i): Ev => ({ ...e, midi: e.midi.slice(-1).map((m) => m + (m < 52 ? 12 : 0)), words: e.midi.length && !e.tieFrom ? WORDS[(b * 5 + i) % WORDS.length] : undefined }))));
    parts.unshift({ name: 'Voice', short: 'Voi.', clef: 'G8', voices: [top], truth: [] });
    // Long chords, high up, written two octaves higher than they sound.
    const low = (b: number): number => Math.min(...(chart.bars[b].notes.length ? chart.bars[b].notes.map(midiOf) : [45]));
    const root = (b: number): number => {
      const m = /^([A-G])([#b]?)/.exec(chart.bars[b].chord ?? '');
      return m ? 36 + ((NATURAL[LETTERS.indexOf(m[1])] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) - 4 + 12) % 12) + 4 : 40 + ((low(b) - 40) % 12);
    };
    const minor = (b: number): boolean => /^[A-G][#b]?m(?!aj)/.test(chart.bars[b].chord ?? '');
    const fill = (b: number, make: (beat: number) => number[], len: number): Ev[] => Array.from({ length: Math.ceil(barBeats(chart, chart.bars[b]) / len - 1e-6) }, (_, i) => ({ at: i * len, len: Math.min(len, barBeats(chart, chart.bars[b]) - i * len), triplet: false, midi: make(i) }));
    const pad = chart.bars.map((_, b) => {
      const r = root(b) + 24;
      if (rng.next() < 0.2) return rest(b);
      const chord = [r, r + (minor(b) ? 3 : 4), r + 7].map((m) => (m > 76 ? m - 12 : m)).sort((x, y) => x - y);
      return fill(b, () => chord, barBeats(chart, chart.bars[b]) >= 2 && rng.next() < 0.6 ? 2 : 1);
    });
    parts.push({ name: 'Guitar 2', short: 'Gtr. 2', clef: seed % 2 ? 'G15' : 'G8', voices: [pad], truth: [] });
    const bass = chart.bars.map((_, b) => fill(b, (i) => (i % 4 === 3 && rng.next() < 0.5 ? [root(b) + 7] : [root(b)]), rng.next() < 0.5 ? 0.5 : 1));
    parts.push({ name: 'Bass', short: 'Bass', clef: 'F', voices: [bass], truth: [] });
    const drums = chart.bars.map((_, b) => fill(b, (i) => (i % 4 === 2 ? [71, 79] : i % 4 === 0 ? [65, 79] : [79]), 0.5));
    parts.push({ name: 'Drums', short: 'Dr.', clef: 'P', voices: [drums], truth: [] });
  }
  if (held) for (const p of parts) if (p.clef !== 'P') for (const v of p.voices) holdOver(v, rng);
  for (const p of parts) p.truth = p.clef === 'P' ? [] : truthOf(p.voices, count);
  return { title: chart.title, bpm: chart.bpm, key, meters, parts };
}

const TYPES: [number, string, boolean][] = [[4, 'whole', false], [3, 'half', true], [2, 'half', false], [1.5, 'quarter', true], [1, 'quarter', false], [0.75, 'eighth', true], [0.5, 'eighth', false], [0.375, '16th', true], [0.25, '16th', false], [0.125, '32nd', false]];
const DIV = 24;
const CLEFS: Record<BandPart['clef'], string> = {
  G: '<sign>G</sign><line>2</line>', G8: '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>', G15: '<sign>G</sign><line>2</line><clef-octave-change>-2</clef-octave-change>', F: '<sign>F</sign><line>4</line>', P: '<sign>percussion</sign>',
};
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function bandXml(band: Band): string {
  const parts = band.parts.map((p, i) => {
    const measures = band.meters.map(([n, d], b) => {
      const before = b === 0 ? null : band.meters[b - 1];
      const time = !before || before[0] !== n || before[1] !== d ? `<time><beats>${n}</beats><beat-type>${d}</beat-type></time>` : '';
      const beats = (n * 4) / d;
      const attributes = b === 0 ? `<attributes><divisions>${DIV}</divisions><key><fifths>${p.clef === 'P' ? 0 : band.key}</fifths></key>${time}<clef>${CLEFS[p.clef]}</clef></attributes>${i === 0 ? `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${band.bpm}</per-minute></metronome></direction-type></direction>` : ''}` : time ? `<attributes>${time}</attributes>` : '';
      const voices = p.voices.map((v, k) => {
        const events = v[b];
        if (events.every((e) => e.midi.length === 0)) return `<note><rest measure="yes"/><duration>${Math.round(beats * DIV)}</duration><voice>${k + 1}</voice></note>`;
        return withBeams(events).map((e) => {
          const [, type, dot] = TYPES.find(([l]) => Math.abs(l - (e.triplet ? e.len * 1.5 : e.len)) < 1e-3) ?? TYPES[4];
          const tail = `<duration>${Math.round(e.len * DIV)}</duration>`;
          const shape = `<voice>${k + 1}</voice><type>${type}</type>${dot ? '<dot/>' : ''}`;
          const third = e.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '';
          const stem = p.voices.length > 1 ? `<stem>${k === 0 ? 'up' : 'down'}</stem>` : '';
          if (e.midi.length === 0) return `<note><rest/>${tail}${shape}${third}</note>`;
          return e.midi.map((midi, q) => {
            const s = spell(p.clef === 'G' ? midi + 12 : midi, band.key);
            const drum = p.clef === 'P';
            const pitch = drum ? `<unpitched><display-step>${LETTERS[s.letter]}</display-step><display-octave>${s.octave}</display-octave></unpitched>` : `<pitch><step>${LETTERS[s.letter]}</step>${s.alter ? `<alter>${s.alter}</alter>` : ''}<octave>${s.octave}</octave></pitch>`;
            const ties = `${e.tieFrom ? '<tie type="stop"/>' : ''}${e.tieTo ? '<tie type="start"/>' : ''}`;
            const marks = `${e.tieFrom ? '<tied type="stop"/>' : ''}${e.tieTo ? '<tied type="start"/>' : ''}`;
            const tuplet = q === 0 && e.triplet && e.edge ? `<tuplet type="${e.edge}" bracket="no"/>` : '';
            const words = q === 0 && e.words ? `<lyric><syllabic>${e.words.endsWith('-') ? 'begin' : 'single'}</syllabic><text>${e.words.replace('-', '')}</text></lyric>` : '';
            return `<note>${q ? '<chord/>' : ''}${pitch}${tail}${ties}${shape}${third}${stem}${drum && midi === 79 ? '<notehead>x</notehead>' : ''}${q === 0 ? e.beams : ''}${marks || tuplet ? `<notations>${marks}${tuplet}</notations>` : ''}${words}</note>`;
          }).join('');
        }).join('');
      });
      return `<measure number="${b + 1}">${attributes}${voices.join(`<backup><duration>${Math.round(beats * DIV)}</duration></backup>`)}</measure>`;
    }).join('\n');
    return `<part id="P${i + 1}">${measures}</part>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><work><work-title>${esc(band.title)}</work-title></work><part-list>${band.parts.map((p, i) => `<score-part id="P${i + 1}"><part-name>${p.name}</part-name><part-abbreviation>${p.short}</part-abbreviation></score-part>`).join('')}</part-list>
${parts}</score-partwise>`;
}

/** Beams within each beat, and where a triplet begins and ends. */
function withBeams(events: readonly Ev[]): (Ev & { beams: string; edge?: 'start' | 'stop' })[] {
  const flags = (e: Ev): number => {
    const l = e.triplet ? e.len * 1.5 : e.len;
    return l < 0.249 ? 3 : l < 0.499 ? 2 : l < 0.999 ? 1 : 0;
  };
  const near = (a: Ev, b: Ev | undefined): boolean => !!b && b.midi.length > 0 && Math.floor(a.at + 1e-3) === Math.floor(b.at + 1e-3);
  return events.map((e, i) => {
    let beams = '';
    const n = e.midi.length ? flags(e) : 0;
    for (let k = 1; k <= n; k++) {
      const left = near(e, events[i - 1]) && flags(events[i - 1]) >= k;
      const right = near(e, events[i + 1]) && flags(events[i + 1]) >= k;
      const any = (near(e, events[i - 1]) && flags(events[i - 1]) > 0) || (near(e, events[i + 1]) && flags(events[i + 1]) > 0);
      if (!any) break;
      beams += `<beam number="${k}">${left && right ? 'continue' : left ? 'end' : right ? 'begin' : near(e, events[i - 1]) && flags(events[i - 1]) > 0 ? 'backward hook' : 'forward hook'}</beam>`;
    }
    const inBeat = ((e.at % 1) + 1) % 1;
    return { ...e, beams, ...(e.triplet ? { edge: inBeat < 1e-3 ? 'start' as const : inBeat + e.len > 1 - 1e-3 ? 'stop' as const : undefined } : {}) };
  });
}
