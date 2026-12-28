/**
 * Turns a track of a Guitar Pro or MusicXML file, as read by alphaTab, into a FretCoach chart.
 * Whatever can't be carried over is reported, never dropped in silence.
 */
import type { model } from '@coderline/alphatab';
import { CHART_FORMAT, CHART_VERSION, barBeats, validateChart, type Chart, type ChartBar, type ChartNote, type PathId } from '../../engine/chart';
import { fretMidi, noteName } from '../../engine/music';
import { placeOnNeck } from './neck';

type Score = model.Score;
type Staff = model.Staff;
type Note = model.Note;
type Beat = model.Beat;

/** High string first, the way tab is read. */
export const STANDARD = [64, 59, 55, 50, 45, 40];
const TICKS = 960;
const MAX_BARS = 600;

// alphaTab's enum values. Written out so this file doesn't pull in the whole library.
const SHIFT_SLIDE = 1;
const LEGATO_SLIDE = 2;
const EIGHTH = 8;
const TRIPLET_EIGHTHS = 2;
const PREBENDS = [6, 7, 8];
const FINGERS: (ChartNote['finger'] | undefined)[] = ['p', 'i', 'm', 'a'];

export interface TrackInfo {
  track: number;
  staff: number;
  name: string;
  notes: number;
  /** E.g. "Standard" or "D A D G B E". */
  tuning: string;
  /** Why this track can't be used, or null. */
  blocked: string | null;
}

export interface Remark {
  text: string;
  /** Bars it happens in, counted from 1 as printed in the file. */
  bars: number[];
}

export interface Conversion {
  chart: Chart | null;
  blocked: string | null;
  remarks: Remark[];
}

const tuningOf = (staff: Staff): number[] => [...(staff.tuning ?? [])];
export const letters = (t: readonly number[]): string => [...t].reverse().map((m) => noteName(m).replace(/-?\d+$/, '')).join(' ');
/** Chart string (1 = thinnest) of an alphaTab note (1 = thickest). */
const stringOf = (n: Note, strings: number): number => strings + 1 - n.string;

function* notesOf(staff: Staff): Generator<{ note: Note; beat: Beat; bar: number }> {
  for (const bar of staff.bars) for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) yield { note, beat, bar: bar.index };
}

/** How the track's tuning relates to standard: every string moved alike, and which strings differ from that. */
export function compareTuning(tuning: readonly number[]): { shift: number; odd: number[] } {
  const diff = STANDARD.map((m, i) => (tuning[i] ?? NaN) - m);
  const count = new Map<number, number>();
  for (const d of diff) count.set(d, (count.get(d) ?? 0) + 1);
  const shift = [...count].sort((a, b) => b[1] - a[1])[0][0];
  return { shift, odd: diff.flatMap((d, i) => (d === shift ? [] : [i + 1])) };
}

function whyNot(staff: Staff, notes: number): string | null {
  if (staff.isPercussion || staff.track.isPercussion) return 'This is a drum track.';
  if (notes === 0) return 'This track has no notes.';
  const tuning = tuningOf(staff);
  if (tuning.length === 0) return null;
  if (tuning.length < 6) return tuning.length === 4 || tuning.length === 5 ? `This track is for a ${tuning.length}-string instrument, probably a bass. FretCoach listens to a six-string guitar.` : `This track is for a ${tuning.length}-string instrument.`;
  const used = new Set<number>();
  for (const { note } of notesOf(staff)) used.add(stringOf(note, tuning.length));
  if ([...used].some((s) => s > 6)) return `This track uses ${tuning.length} strings. FretCoach listens to a six-string guitar.`;
  const { odd } = compareTuning(tuning);
  const wrong = odd.filter((s) => used.has(s));
  if (wrong.length) return `This track is tuned ${letters(tuning)}. FretCoach only knows standard tuning (E A D G B E), so the frets would sound wrong.`;
  return null;
}

export function listTracks(score: Score): TrackInfo[] {
  return score.tracks.flatMap((t) => t.staves.map((staff) => {
    let notes = 0;
    for (const { note } of notesOf(staff)) if (!note.isTieDestination) notes++;
    const tuning = tuningOf(staff);
    const same = tuning.length === 6 && tuning.every((m, i) => m === STANDARD[i]);
    return {
      track: t.index, staff: staff.index, name: (t.name || `Track ${t.index + 1}`) + (t.staves.length > 1 ? `, staff ${staff.index + 1}` : ''), notes,
      tuning: staff.isPercussion || t.isPercussion ? 'Drums' : tuning.length === 0 ? 'No tab, notes only' : same ? 'Standard' : letters(tuning),
      blocked: whyNot(staff, notes),
    };
  }));
}

/** The order bars are played in: repeats written out, with first and second endings. */
export function unfold(bars: readonly Pick<model.MasterBar, 'isRepeatStart' | 'repeatCount' | 'alternateEndings'>[]): number[] {
  const out: number[] = [];
  let start = 0;
  let round = 1;
  let i = 0;
  while (i < bars.length && out.length < MAX_BARS) {
    const b = bars[i];
    if (b.isRepeatStart && i !== start) {
      start = i;
      round = 1;
    }
    // Ending 1 is bit 0. Bars without a mark are played every time.
    if (b.alternateEndings === 0 || b.alternateEndings & (1 << (round - 1))) out.push(i);
    if (b.repeatCount > 1) {
      // With several endings, each one carries its own repeat sign.
      const later = bars.slice(i + 1).findIndex((x) => x.isRepeatStart || x.alternateEndings === 0);
      const endings = bars.slice(start, later < 0 ? bars.length : i + 1 + later).reduce((a, x) => a | x.alternateEndings, 0);
      const rounds = Math.max(b.repeatCount, 32 - Math.clz32(endings));
      const played = b.alternateEndings === 0 || (b.alternateEndings & (1 << (round - 1))) !== 0;
      if (played && round < rounds) {
        round++;
        i = start;
        continue;
      }
      if (played) {
        // Skip endings that belonged to earlier rounds and start afresh after them.
        start = i + 1;
        round = 1;
      }
    }
    i++;
  }
  return out;
}

const tidy = (n: number): number => Math.round(n * 1e4) / 1e4;

export function convert(score: Score, track: number, staffIndex: number, options: { id: string; path: PathId }): Conversion {
  const staff = score.tracks[track]?.staves[staffIndex];
  if (!staff) return { chart: null, blocked: 'That track isn’t in the file.', remarks: [] };
  let count = 0;
  for (const _ of notesOf(staff)) count++;
  const blocked = whyNot(staff, count);
  if (blocked) return { chart: null, blocked, remarks: [] };

  const found = new Map<string, Set<number>>();
  const remark = (text: string, bar?: number): void => {
    const set = found.get(text) ?? new Set<number>();
    if (bar !== undefined) set.add(bar + 1);
    found.set(text, set);
  };

  const tuning = tuningOf(staff);
  const tabbed = tuning.length > 0;
  if (tabbed) {
    const { shift } = compareTuning(tuning);
    const steps = Math.abs(shift);
    if (shift !== 0) remark(`Written for a guitar tuned ${letters(tuning)}. Stay in standard tuning here: the frets are the same, it just sounds ${steps} semitone${steps === 1 ? '' : 's'} ${shift < 0 ? 'higher' : 'lower'} than the recording.`);
    if (staff.capo > 0) remark(`Written with a capo on fret ${staff.capo}. Play it without one: the frets are the same, it just sounds lower than the recording.`);
  } else remark('The file has no tab for this track, only notes. I worked out the frets myself, so some may not be the most comfortable choice.');

  const masters = score.masterBars;
  const order = unfold(masters);
  if (order.length >= MAX_BARS) remark(`Very long piece: only the first ${MAX_BARS} bars are used.`);
  masters.forEach((m) => {
    if (m.directions?.size) remark('Jumps such as D.S. or Coda aren’t followed. The bars play in written order.', m.index);
    if (m.tripletFeel !== 0 && m.tripletFeel !== TRIPLET_EIGHTHS) remark('This kind of swing isn’t supported. The rhythm is played straight.', m.index);
    if (m.isFreeTime) remark('Free time isn’t supported. The bars are counted normally.', m.index);
    if (m.index > 0 && m.tempoAutomations.some((a) => Math.abs(a.value - score.tempo) > 0.5)) remark('Tempo changes aren’t supported. The whole piece uses the first tempo.', m.index);
  });

  const meterOf = (i: number): [number, number] => [masters[i].timeSignatureNumerator, masters[i].timeSignatureDenominator];
  const meter = meterOf(masters.findIndex((m) => !m.isAnacrusis) < 0 ? 0 : masters.findIndex((m) => !m.isAnacrusis));
  // Two voices usually are thumb and fingers. With one, the thick strings are the thumb's.
  const voices = new Set<number>();
  for (const { beat } of notesOf(staff)) voices.add(beat.voice.index);
  const bassVoice = voices.size > 1 ? Math.max(...voices) : null;

  const bars: ChartBar[] = [];
  /** Where each source note ended up in the bar being built, so ties can stretch it. */
  let carried = new Map<Note, ChartNote>();
  for (const index of order) {
    const master = masters[index];
    const source = staff.bars[index];
    if (!source) continue;
    const own = meterOf(index);
    const bar: ChartBar = { notes: [] };
    let beats = barBeats({ meter }, { meter: own });
    if (master.isAnacrusis) {
      const end = Math.max(...source.voices.flatMap((v) => v.beats.map((b) => b.playbackStart + b.playbackDuration)), 0) / TICKS;
      const d = [4, 8, 16].find((x) => end > 0 && Math.abs((end * x) / 4 - Math.round((end * x) / 4)) < 1e-3);
      if (d && end < beats) {
        own[0] = Math.round((end * d) / 4);
        own[1] = d;
        beats = end;
      }
    }
    if (own[0] !== meter[0] || own[1] !== meter[1]) bar.meter = own;
    if (master.section) bar.section = master.section.text || master.section.marker;

    const here = new Map<Note, ChartNote>();
    const placed: { note: Note; beat: Beat; at: number; len: number }[] = [];
    for (const voice of source.voices) for (const beat of voice.beats) {
      if (!bar.chord && beat.chord?.name) bar.chord = beat.chord.name;
      const words = beat.lyrics?.[0]?.trim();
      if (words) bar.lyric = bar.lyric ? `${bar.lyric} ${words}` : words;
      if (beat.notes.length === 0) continue;
      if (beat.graceType !== 0) {
        remark('Grace notes are left out.', index);
        continue;
      }
      if (beat.hasWhammyBar) remark('Whammy bar moves are left out; the notes stay.', index);
      if (beat.isTremolo) remark('Tremolo picking counts as one note.', index);
      if (beat.tap || beat.slap || beat.pop) remark('Tapping, slapping and popping count as normal notes.', index);
      let at = beat.playbackStart / TICKS;
      let len = beat.playbackDuration / TICKS;
      if (master.tripletFeel === TRIPLET_EIGHTHS && beat.duration === EIGHTH && beat.dots === 0 && !beat.hasTuplet) {
        const off = Math.abs((at % 1) - 0.5) < 1e-3;
        if (off || at % 1 < 1e-3) {
          at = off ? Math.floor(at) + 2 / 3 : at;
          len = off ? 1 / 3 : 2 / 3;
        }
      }
      for (const note of beat.notes) placed.push({ note, beat, at: tidy(at), len: tidy(len) });
    }
    placed.sort((a, b) => a.at - b.at);

    for (const { note, beat, at, len } of placed) {
      if (at >= beats - 1e-3) continue;
      const room = beats - at;
      if (note.isTieDestination) {
        const from = note.tieOrigin && (here.get(note.tieOrigin) ?? carried.get(note.tieOrigin));
        if (!from) continue;
        // A chart note ends with its bar at the latest; "let ring" carries it over the bar line.
        if (here.has(note.tieOrigin!)) from.len = tidy(at + Math.min(len, room) - from.at);
        else if (!from.palmMute && !from.dead) from.letRing = true;
        here.set(note, from);
        continue;
      }
      if (note.isHarmonic) {
        remark('Harmonics are left out: they sound at a different pitch than the fret.', index);
        continue;
      }
      let string: number;
      let fret: number;
      if (tabbed) {
        string = stringOf(note, tuning.length);
        fret = note.fret;
      } else {
        // Real place comes later, once the whole bar is known.
        string = 0;
        fret = note.realValue;
      }
      if (tabbed && fret > 22) {
        remark('Notes above fret 22 are left out.', index);
        continue;
      }
      const n: ChartNote = { at, len: tidy(Math.min(len, room)), string, fret };
      if (note.isDead) n.dead = true;
      else {
        if (note.isPalmMute) n.palmMute = true;
        if (note.isLetRing && !n.palmMute) n.letRing = true;
        if (note.vibrato !== 0 || beat.vibrato !== 0) n.vibrato = true;
        const top = note.maxBendPoint ? note.maxBendPoint.value / 2 : 0;
        if (note.hasBend && top > 0) {
          if (PREBENDS.includes(note.bendType)) remark('Pre-bends are treated as normal bends.', index);
          if (top > 3) remark('Bends of more than three semitones are left out; the notes stay.', index);
          else if (tabbed && fret === 0) remark('Bends on open strings are left out; the notes stay.', index);
          else n.bend = top;
        }
        if (note.isTrill) remark('Trills count as one note.', index);
        if (note.hammerPullOrigin) {
          const from = note.hammerPullOrigin.fret;
          if (fret > from) n.hammerOn = true;
          else if (fret < from) n.pullOff = true;
        } else if (note.slideOrigin?.slideOutType === LEGATO_SLIDE && note.slideOrigin.fret !== fret) n.slide = true;
        else if (note.slideOrigin?.slideOutType === SHIFT_SLIDE) remark('Slides that pick the second note again count as two picked notes.', index);
        if (note.slideInType !== 0 || note.slideOutType > LEGATO_SLIDE) remark('Slides from or to nowhere are left out; the notes stay.', index);
      }
      const finger = FINGERS[note.rightHandFinger];
      if (finger) n.finger = finger;
      else if (beat.pickStroke !== 0) n.pick = beat.pickStroke === 1 ? 'up' : 'down';
      if (options.path === 'fingerstyle') n.voice = (bassVoice === null ? tabbed && string >= 4 : beat.voice.index === bassVoice) ? 'bass' : 'melody';
      bar.notes.push(n);
      here.set(note, n);
    }
    carried = here;
    bars.push(bar);
  }

  if (!tabbed) {
    const lost = placeOnNeck(bars);
    for (const b of lost) remark('Notes outside the guitar’s range, or too many at once, are left out.', order[b]);
    if (options.path === 'fingerstyle' && bassVoice === null) for (const b of bars) for (const n of b.notes) n.voice = n.string >= 4 ? 'bass' : 'melody';
  }

  const chart: Chart = {
    format: CHART_FORMAT, version: CHART_VERSION, id: options.id, title: score.title?.trim() || 'Untitled', path: options.path, kind: 'song', level: 3,
    composer: [score.artist, score.music].map((x) => x?.trim()).find(Boolean) ?? '', rights: 'Imported by you, stays on this computer',
    bpm: Math.round(Math.min(320, Math.max(20, score.tempo || 120))), meter, bars, backing: { style: 'click' },
  };
  repair(chart, (text, bar) => remark(text, order[bar]));
  const problems = validateChart(chart);
  const broken = problems.filter((p) => !p.hand);
  for (const p of problems) if (p.hand) remark('Hard or impossible for one hand, by my rules. Have a look before you practise it.', p.bar === null ? undefined : order[p.bar]);
  const remarks = [...found].map(([text, set]) => ({ text, bars: [...set].sort((a, b) => a - b) }));
  if (chart.bars.every((b) => b.notes.length === 0)) return { chart: null, blocked: 'Nothing playable is left in this track.', remarks };
  if (broken.length) return { chart: null, blocked: `I couldn’t turn this track into a playable chart: ${broken[0].message}${broken[0].bar === null ? '' : ` (bar ${order[broken[0].bar] + 1})`}.`, remarks };
  return { chart, blocked: null, remarks };
}

/** Fix what real files get wrong, or write differently: overlaps on a string, slurs from nowhere, clashing marks. */
export function repair(chart: Chart, say: (text: string, bar: number) => void): void {
  let last: (ChartNote & { start: number })[] = [];
  let start = 0;
  chart.bars.forEach((bar, b) => {
    const kept: ChartNote[] = [];
    for (const n of bar.notes) {
      const same = kept.filter((k) => k.string === n.string);
      if (same.some((k) => Math.abs(k.at - n.at) < 1e-3)) {
        if (!same.some((k) => Math.abs(k.at - n.at) < 1e-3 && k.fret === n.fret)) say('Two notes on one string at the same moment: the second one is left out.', b);
        continue;
      }
      for (const k of same) if (k.at + k.len > n.at) k.len = tidy(n.at - k.at);
      const prev = last.find((p) => p.string === n.string);
      if (n.hammerOn || n.pullOff || n.slide) {
        const right = prev && !prev.dead && (n.hammerOn ? n.fret > prev.fret : n.pullOff ? n.fret < prev.fret : n.fret !== prev.fret && n.fret > 0 && prev.fret > 0);
        if (!right) {
          delete n.hammerOn;
          delete n.pullOff;
          delete n.slide;
          say('A hammer-on, pull-off or slide with no note to come from counts as a picked note.', b);
        } else {
          // The first note of a slur has to last until the second one.
          const gap = start + n.at - (prev.start + prev.len);
          const source = kept.find((k) => k.string === n.string && Math.abs(start + k.at - prev.start) < 1e-3);
          if (source && gap > 0) source.len = tidy(n.at - source.at);
          else if (!source && gap > 0.02 && !prev.letRing) {
            delete n.hammerOn;
            delete n.pullOff;
            delete n.slide;
            say('A hammer-on, pull-off or slide with no note to come from counts as a picked note.', b);
          }
        }
      }
      kept.push(n);
      last = [...last.filter((p) => p.string !== n.string), { ...n, start: start + n.at }];
    }
    // One finger or direction per moment.
    for (const n of kept) {
      const together = kept.filter((k) => Math.abs(k.at - n.at) < 1e-3);
      const fingers = together.map((k) => k.finger).filter(Boolean);
      if (new Set(fingers).size !== fingers.length) for (const k of together) delete k.finger;
      if (new Set(together.map((k) => k.pick).filter(Boolean)).size > 1) for (const k of together) delete k.pick;
    }
    bar.notes = kept;
    start += barBeats(chart, bar);
  });
}

/** Pitch a chart note sounds at; used by tests to compare with the source file. */
export const soundsAt = (n: Pick<ChartNote, 'string' | 'fret'>): number => fretMidi(6 - n.string, n.fret);
