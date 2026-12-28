/** What the Test Lab asks the player to record. Every prompt says exactly what the take must contain. */
import { CHART_FORMAT, CHART_VERSION, timeline, type Chart, type ChartNote, type TimedNote } from '../engine/chart';
import { LABEL_FORMAT, LABEL_VERSION, type LabelNote, type TakeExpectation, type TakeLabel } from '../engine/labels';
import { CHORDS, CHORD_ORDER, STRINGS, chordStrings } from '../engine/music';
import type { GuitarProfile } from '../engine/profile';

export type LabGroup = 'Silence' | 'Single Notes' | 'Chords' | 'Fingerstyle' | 'Techniques';
export const LAB_GROUPS: LabGroup[] = ['Silence', 'Single Notes', 'Chords', 'Fingerstyle', 'Techniques'];
export type Attack = 'pick' | 'fingers';

export interface LabPrompt {
  id: string;
  group: LabGroup;
  title: string;
  tip: string;
  attack: Attack | 'either';
  /** Takes worth having. */
  takes: number;
  /** Part of the short first session. */
  first: boolean;
  what:
    | { kind: 'silence'; seconds: number }
    | { kind: 'strum'; chord: string; dead: number[] }
    /** Played to clicks. `plain`: played without the technique the chart asks for. */
    | { kind: 'timed'; chart: Chart; plain: boolean };
}

export const COUNT_IN = 4;
/** Recorded after the last note, seconds. */
export const TAIL = 0.9;
export const STRUM_SECONDS = 2.2;
/** The analysis keeps the last 12 s, so no take may be longer. */
export const MAX_TAKE = 11.5;

type N = [at: number, len: number, string: number, fret: number, more?: Partial<ChartNote>];
const chart = (id: string, title: string, bpm: number, notes: N[], path: Chart['path'] = 'riffs'): Chart => {
  const beats = Math.max(...notes.map(([at, len]) => at + len));
  return {
    format: CHART_FORMAT, version: CHART_VERSION, id: `lab-${id}`, title, path, kind: 'lesson', level: 1, composer: 'FretCoach', rights: 'Original', bpm, meter: [4, 4],
    bars: Array.from({ length: Math.ceil(beats / 4) }, (_, b) => ({
      notes: notes.filter(([at]) => Math.floor(at / 4) === b).map(([at, len, string, fret, more]) => ({ at: at - b * 4, len: Math.min(len, (b + 1) * 4 - at), string, fret, ...more })),
    })),
    backing: { style: 'none' },
  };
};

const list: LabPrompt[] = [];
const add = (p: Omit<LabPrompt, 'takes' | 'first' | 'tip'> & Partial<Pick<LabPrompt, 'takes' | 'first' | 'tip'>>): void => void list.push({ takes: 2, first: false, tip: '', ...p });
const both: Attack[] = ['pick', 'fingers'];
const withWhat = (a: Attack): string => (a === 'pick' ? 'with a pick' : 'with your fingers');

add({ id: 'silence', group: 'Silence', title: 'Don’t Play', tip: 'Rest your hands on the strings, as you do between songs.', attack: 'either', takes: 1, first: true, what: { kind: 'silence', seconds: 5 } });

for (const attack of both) {
  for (const s of STRINGS) {
    const tab = 6 - s.index;
    add({
      id: `notes-string${tab}-${attack}`, group: 'Single Notes', title: `${s.name[0].toUpperCase()}${s.name.slice(1)} String: Open, 3, 5, 7, 12`, tip: `One note per click, ${withWhat(attack)}.`, attack, first: attack === 'pick', takes: 1,
      what: { kind: 'timed', plain: false, chart: chart(`notes-${tab}`, `${s.name} string`, 66, [0, 3, 5, 7, 12].map((f, i): N => [i, 1, tab, f])) },
    });
  }
}
for (const [tab, name] of [[6, 'low E'], [2, 'B']] as const) {
  add({
    id: `repeat-string${tab}`, group: 'Single Notes', title: `${name[0].toUpperCase()}${name.slice(1)} String, Fret 3, Eight Times`, tip: 'Two notes per click, with a pick, down and up.', attack: 'pick',
    what: { kind: 'timed', plain: false, chart: chart(`repeat-${tab}`, `${name} string, repeated`, 84, Array.from({ length: 8 }, (_, i): N => [i / 2, 0.5, tab, 3, { pick: i % 2 ? 'up' : 'down' }])) },
  });
}

/** Strings most likely to go dead in a beginner's chord. */
const LIKELY: Record<string, number> = { Em: 3, Am: 4, C: 3, G: 2, D: 5 };
for (const id of CHORD_ORDER) {
  for (const attack of both) {
    add({
      id: `chord-${id}-clean-${attack}`, group: 'Chords', title: `${id} Chord, Clean`, tip: `Strum once, down, ${withWhat(attack)}. Every string should ring. Let it ring until I say stop.`, attack, takes: 3, first: attack === 'pick',
      what: { kind: 'strum', chord: id, dead: [] },
    });
  }
  for (const s of chordStrings(CHORDS[id])) {
    add({
      id: `chord-${id}-mute${6 - s}`, group: 'Chords', title: `${id} Chord, ${STRINGS[s].name[0].toUpperCase()}${STRINGS[s].name.slice(1)} String Muted`, attack: 'pick', takes: 3, first: LIKELY[id] === s,
      tip: `Strum once, down, with a pick. Touch the ${STRINGS[s].name} string with a spare finger so it only clicks. All others ring.`,
      what: { kind: 'strum', chord: id, dead: [s] },
    });
  }
}

for (const attack of both) {
  const lift = (s: number, f: number, more: Partial<ChartNote> = {}): [number, number, Partial<ChartNote>] => [s, f, { letRing: true, ...more }];
  const roll = (id: string, name: string, notes: [number, number, Partial<ChartNote>][]): void =>
    add({
      id: `arpeggio-${id}-${attack}`, group: 'Fingerstyle', title: `${name}, One String at a Time`, tip: `Two notes per click, ${withWhat(attack)}. Hold the chord and let everything ring.`, attack,
      what: { kind: 'timed', plain: false, chart: chart(`arp-${id}`, name, 76, notes.map(([s, f, m], i): N => [i / 2, 0.5, s, f, m]), 'fingerstyle') },
    });
  roll('Em', 'Em', [lift(6, 0), lift(3, 0), lift(2, 0), lift(1, 0), lift(2, 0), lift(3, 0), lift(2, 0), lift(3, 0)]);
  roll('C', 'C', [lift(5, 3), lift(3, 0), lift(2, 1), lift(1, 0), lift(2, 1), lift(3, 0), lift(2, 1), lift(3, 0)]);
  const pairs: [string, string, [number, number][][]][] = [
    ['C', 'C, Bass and Melody Together', [[[5, 3], [1, 0]], [[4, 2], [2, 1]], [[5, 3], [2, 1]], [[4, 2], [1, 0]]]],
    ['G', 'G, Bass and Melody Together', [[[6, 3], [1, 3]], [[4, 0], [2, 0]], [[6, 3], [2, 0]], [[4, 0], [1, 3]]]],
  ];
  for (const [id, title, beats] of pairs) {
    add({
      id: `pinch-${id}-${attack}`, group: 'Fingerstyle', title, attack,
      tip: attack === 'fingers' ? 'One pinch per click: thumb and a finger at the same moment.' : 'One pair per click: pick the low string and pluck the high one with a finger.',
      what: { kind: 'timed', plain: false, chart: chart(`pinch-${id}`, title, 72, beats.flatMap((b, i) => b.map(([s, f]): N => [i, 1, s, f, { letRing: true }])), 'fingerstyle') },
    });
  }

  const technique = (id: string, title: string, tip: string, bpm: number, notes: N[], missing?: { title: string; tip: string }): void => {
    const c = chart(id, title, bpm, notes);
    add({ id: `${id}-${attack}`, group: 'Techniques', title, tip: `${tip} Play ${withWhat(attack)}.`, attack, what: { kind: 'timed', plain: false, chart: c } });
    // The same notes without the technique: the check has to notice.
    if (missing) add({ id: `${id}-without-${attack}`, group: 'Techniques', title: missing.title, tip: `${missing.tip} Play ${withWhat(attack)}.`, attack, what: { kind: 'timed', plain: true, chart: c } });
  };
  technique('power', 'Power Chords: E5, G5, A5, G5', 'One per click.', 80, ([[6, 0, 5, 2], [6, 3, 5, 5], [5, 0, 4, 2], [6, 3, 5, 5]] as const).flatMap(([a, f, b, g], i): N[] => [[i, 1, a, f], [i, 1, b, g]]));
  const low: N[] = [[0, 0.5, 6, 0], [0.5, 0.5, 6, 0], [1, 0.5, 6, 3], [1.5, 0.5, 6, 3], [2, 0.5, 5, 0], [2.5, 0.5, 5, 0], [3, 0.5, 5, 2], [3.5, 0.5, 5, 2]];
  technique('palm', 'Palm Mutes on the Low Strings', 'Two per click. Side of your picking hand at the bridge.', 80, low.map(([a, l, s, f]): N => [a, l, s, f, { palmMute: true }]), { title: 'The Same Notes, Not Muted', tip: 'Two per click. Keep your palm off the strings and let them ring.' });
  technique('dead', 'Dead Notes on Every String', 'Two per click. Lay your fretting hand flat on the strings, so each one only clicks.', 72, [6, 5, 4, 3, 2, 1, 2, 3].map((s, i): N => [i / 2, 0.5, s, 5, { dead: true }]));
  const slurs = (how: 'hammerOn' | 'pullOff' | 'slide', from: [number, number, number][]): N[] => from.flatMap(([s, a, b], i): N[] => [[i * 2, 1, s, a], [i * 2 + 1, 1, s, b, { [how]: true }]]);
  technique('hammer', 'Hammer-Ons: 5 to 7', 'Pick the first note on the click, hammer the second on the next click.', 84, slurs('hammerOn', [[5, 5, 7], [3, 5, 7], [2, 5, 7], [4, 5, 7]]), { title: 'The Same Notes, All Picked', tip: 'One per click. Pick every note, no hammer-ons.' });
  technique('pull', 'Pull-Offs: 7 to 5', 'Pick the first note on the click, pull off to the second on the next click.', 84, slurs('pullOff', [[5, 7, 5], [3, 7, 5], [2, 7, 5], [4, 7, 5]]), { title: 'The Same Notes, All Picked', tip: 'One per click. Pick every note, no pull-offs.' });
  technique('slide', 'Slides: 5 to 7 and 7 to 5', 'Pick the first note on the click, slide so you arrive on the next click.', 84, slurs('slide', [[5, 5, 7], [4, 7, 5], [3, 5, 7], [2, 7, 5]]), { title: 'The Same Notes, All Picked', tip: 'One per click. Lift your finger and pick every note.' });
  technique('bend', 'Bends at Fret 7: Half, Full, Half, Full', 'One every two clicks. Half is one fret higher, full is two. Hold it at the top.', 84, [[0, 3, 1], [2, 3, 2], [4, 2, 1], [6, 2, 2]].map(([at, s, b]): N => [at, 2, s, 7, { bend: b }]));
  technique('vibrato', 'Vibrato at Fret 7', 'One every two clicks. Let it wobble until the next one.', 84, [4, 3, 2, 1].map((s, i): N => [i * 2, 2, s, 7, { vibrato: true }]), { title: 'The Same Notes, Held Still', tip: 'One every two clicks. No vibrato.' });
}

export const LAB_PROMPTS: readonly LabPrompt[] = list;
export const promptById = (id: string): LabPrompt | undefined => list.find((p) => p.id === id);

export interface LabTiming {
  notes: TimedNote[];
  beat: number;
  /** Seconds from the first count-in click to the first beat of the music. */
  lead: number;
  /** Length of the recording, counted from the first count-in click. */
  seconds: number;
}

export function timingOf(c: Chart): LabTiming {
  const { notes } = timeline(c);
  const beat = 60 / c.bpm;
  const lead = COUNT_IN * beat;
  return { notes, beat, lead, seconds: lead + Math.max(...notes.map((n) => n.time + n.duration)) + TAIL };
}

/** `zero` is where beat 1 of the music lies in the recording, delay of the setup included. */
export function expectationOf(p: LabPrompt, zero: number): TakeExpectation {
  const w = p.what;
  if (w.kind === 'silence') return { kind: 'silence' };
  if (w.kind === 'strum') return { kind: 'chord', chord: w.chord, frets: [...CHORDS[w.chord].frets], dead: w.dead };
  const round = (x: number): number => Math.round(x * 1e4) / 1e4;
  return {
    kind: 'notes',
    notes: timingOf(w.chart).notes.map((n): LabelNote => {
      const technique = n.how !== 'pluck' || n.palmMute || n.dead || n.bend !== null || n.vibrato;
      return {
        time: round(zero + n.time), duration: round(n.duration), string: n.string, fret: n.fret,
        ...(n.how !== 'pluck' ? { how: n.how, fromFret: n.fromFret ?? undefined } : {}),
        ...(n.palmMute ? { palmMute: true } : {}), ...(n.dead ? { dead: true } : {}), ...(n.bend !== null ? { bend: n.bend } : {}), ...(n.vibrato ? { vibrato: true } : {}),
        ...(w.plain && technique ? { plain: true } : {}),
      };
    }),
  };
}

export function labelFor(p: LabPrompt, take: { id: string; zero: number; sampleRate: number; source: TakeLabel['source']; device: string; profile: GuitarProfile | null; at: Date }): TakeLabel {
  return {
    format: LABEL_FORMAT, version: LABEL_VERSION, id: take.id, prompt: `${p.title}${p.attack === 'either' ? '' : `, ${withWhat(p.attack)}`}`, attack: p.attack, expect: expectationOf(p, take.zero),
    wav: `${take.id}.wav`, sampleRate: take.sampleRate, recordedAt: take.at.toISOString(), source: take.source, device: take.device, profile: take.profile,
  };
}
