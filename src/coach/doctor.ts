/**
 * Chord Doctor: strum, look at each string, pick them one at a time to find the one that fails, try a
 * fix, drill it, retest. A plain state machine: (state, event) -> state, so it can be tested without
 * audio or a screen.
 */
import type { ChordReading, StringState } from '../engine/chord';
import { CHORDS, STRINGS, chordStrings, fretMidi, noteName, pitchClassName } from '../engine/music';
import { headline, tipsFor } from './advice';

export const CLEAN_IN_A_ROW = 3;
export const DRILL_PICKS = 4;

export type PickResult = 'rings' | 'silent' | 'short' | 'wrong-note';

export type Phase = 'strum' | 'pick' | 'fix' | 'drill' | 'retest' | 'passed';

export interface DoctorState {
  chord: string;
  phase: Phase;
  /** Latest verdict per string; null = not played in this chord. */
  marks: (StringState | null)[];
  clean: number;
  strums: number;
  /** Pick phase: which string is being asked for, and what we found so far. */
  asking: number | null;
  picks: (PickResult | null)[];
  tries: number;
  /** The string being worked on. */
  patient: number | null;
  tip: number;
  drill: number;
  /** Strings confirmed as failing in this session, for the weak-spot memory. */
  confirmed: number[];
  /** Strings that ring alone but stay unclear in a strum. */
  cleared: number[];
  message: string;
  detail: string;
}

export type DoctorEvent =
  | { type: 'chord'; reading: ChordReading }
  /** A pick heard while we asked for one string. midi is null when no pitch was clear. */
  | { type: 'pick'; midi: number | null; rings: boolean }
  /** The player says: that string made no sound at all. */
  | { type: 'silent' }
  | { type: 'next' }
  | { type: 'retry' }
  | { type: 'another-tip' };

export function startDoctor(chord: string): DoctorState {
  return {
    chord,
    phase: 'strum',
    marks: CHORDS[chord].frets.map((f) => (f === null ? null : 'uncertain')),
    clean: 0,
    strums: 0,
    asking: null,
    picks: Array<PickResult | null>(6).fill(null),
    tries: 0,
    patient: null,
    tip: 0,
    drill: 0,
    confirmed: [],
    cleared: [],
    message: `Strum ${chord} once and let it ring.`,
    detail: '',
  };
}

const list = (names: string[]): string => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export function step(s: DoctorState, e: DoctorEvent): DoctorState {
  if (e.type === 'retry') {
    if (s.phase === 'pick') return beginPicking(s, 'From the top.');
    if (s.phase === 'drill') return { ...s, drill: 0, message: drillMessage(s, 0), detail: '' };
    return { ...startDoctor(s.chord), confirmed: s.confirmed, cleared: s.cleared };
  }
  switch (s.phase) {
    case 'strum':
    case 'retest':
      return e.type === 'chord' ? afterStrum(s, e.reading) : s;
    case 'pick':
      return duringPicking(s, e);
    case 'fix':
      if (e.type === 'another-tip') return { ...s, tip: (s.tip + 1) % tipsFor(CHORDS[s.chord], s.patient!).length };
      if (e.type === 'next' || e.type === 'pick') {
        const next: DoctorState = { ...s, phase: 'drill', drill: 0, detail: '', message: drillMessage(s, 0) };
        // Picking the string is the natural way to say "ready": count it if it was good.
        return e.type === 'pick' ? duringDrill(next, e) : next;
      }
      return s;
    case 'drill':
      return duringDrill(s, e);
    case 'passed':
      return s;
  }
}

function afterStrum(s: DoctorState, r: ChordReading): DoctorState {
  const chord = CHORDS[s.chord];
  if (r.status === 'too-quiet') return { ...s, message: 'That was very quiet. Strum again, a bit harder.', detail: '' };
  if (r.status === 'different') {
    const heard = r.extras.length ? ` I heard ${list(r.extras.map((x) => pitchClassName(x.midi)))}.` : '';
    return { ...s, message: `That didn't sound like ${s.chord}. Check your fingers and strum again.`, detail: heard.trim(), clean: 0 };
  }
  const marks = [...s.marks];
  for (const x of r.strings) marks[x.string] = x.state;
  const strums = s.strums + 1;
  const bad = r.strings.filter((x) => x.state === 'dead' || x.state === 'weak');
  // A string that rang alone can still be unclear in a strum when others share its notes.
  const unclear = r.strings.filter((x) => x.state === 'uncertain' && !s.cleared.includes(x.string));
  const known = r.strings.filter((x) => x.state === 'uncertain' && s.cleared.includes(x.string));
  const stray = r.extras[0];

  if (bad.length === 0 && unclear.length === 0) {
    if (known.length > 0) {
      return {
        ...s, marks, strums,
        message: 'Sounds good, but I want to be sure. Strum once more.',
        detail: `The ${STRINGS[known[0].string].name} string shares its notes with others, so it's hard to hear in a strum.`,
      };
    }
    const clean = s.clean + 1;
    if (clean >= CLEAN_IN_A_ROW) {
      return { ...s, marks, strums, clean, phase: 'passed', message: `${chord.id} is clean. Three in a row.`, detail: '' };
    }
    const left = CLEAN_IN_A_ROW - clean;
    return {
      ...s, marks, strums, clean,
      message: `Clean. ${left} more like that.`,
      detail: stray ? strayText(stray.midi) : '',
    };
  }
  const state = { ...s, marks, strums, clean: 0 };
  const worst = [...bad, ...unclear].sort((a, b) => b.absent - a.absent)[0];
  return beginPicking(state, headline(worst.string, worst.state));
}

function strayText(midi: number): string {
  const open = STRINGS.find((x) => x.midi === midi);
  return open ? `I also heard ${noteName(midi)}. Try starting your strum past the ${open.name} string.` : `I also heard ${noteName(midi)}, which isn't in this chord.`;
}

function beginPicking(s: DoctorState, lead: string): DoctorState {
  const first = chordStrings(CHORDS[s.chord])[0];
  return {
    ...s,
    phase: 'pick',
    asking: first,
    picks: Array<PickResult | null>(6).fill(null),
    tries: 0,
    message: `${lead} Keep holding ${s.chord} and pick one string at a time.`,
    detail: `Start with the ${STRINGS[first].name} string.`,
  };
}

function duringPicking(s: DoctorState, e: DoctorEvent): DoctorState {
  const string = s.asking!;
  const want = fretMidi(string, CHORDS[s.chord].frets[string]!);
  let result: PickResult | null = null;
  let heard = '';
  if (e.type === 'silent' || e.type === 'next') result = 'silent';
  else if (e.type === 'pick') {
    if (e.midi === null) result = 'silent';
    else if (e.midi !== want) {
      heard = noteName(e.midi);
      // Could be the wrong string picked: ask again before calling it a fault.
      if (s.tries === 0) {
        return { ...s, tries: 1, detail: `I heard ${heard}, and hoped for ${noteName(want)}. Pick the ${STRINGS[string].name} string once more.` };
      }
      result = 'wrong-note';
    } else result = e.rings ? 'rings' : 'short';
  }
  if (result === null) return s;
  if ((result === 'silent' || result === 'short') && s.tries === 0 && e.type === 'pick') {
    return { ...s, tries: 1, detail: `Once more on the ${STRINGS[string].name} string, to be sure.` };
  }
  const picks = [...s.picks];
  picks[string] = result;
  const strings = chordStrings(CHORDS[s.chord]);
  const next = strings[strings.indexOf(string) + 1];
  if (next !== undefined) {
    return { ...s, picks, asking: next, tries: 0, detail: `Now the ${STRINGS[next].name} string.` };
  }
  return afterPicking({ ...s, picks });
}

function afterPicking(s: DoctorState): DoctorState {
  const strings = chordStrings(CHORDS[s.chord]);
  const failed = strings.filter((x) => s.picks[x] !== 'rings');
  if (failed.length === 0) {
    return {
      ...s,
      phase: 'retest',
      asking: null,
      cleared: strings,
      message: 'Every string rings on its own. Strum again and keep that hand still.',
      detail: 'Fingers often shift a little between picking and strumming.',
    };
  }
  const patient = failed[0];
  const more = failed.length > 1 ? `The ${list(failed.slice(1).map((x) => STRINGS[x].name))} string${failed.length > 2 ? 's' : ''} can wait. One at a time.` : '';
  return {
    ...s,
    phase: 'fix',
    asking: null,
    patient,
    tip: 0,
    confirmed: [...new Set([...s.confirmed, ...failed])],
    cleared: strings.filter((x) => s.picks[x] === 'rings'),
    message: headline(patient, s.picks[patient] as PickResult as 'silent' | 'short' | 'wrong-note'),
    detail: more,
  };
}

function drillMessage(s: DoctorState, done: number): string {
  const name = STRINGS[s.patient!].name;
  const left = DRILL_PICKS - done;
  return done === 0 ? `Keep holding ${s.chord}. Pick only the ${name} string, ${DRILL_PICKS} times.` : `Good. ${left} more on the ${name} string.`;
}

function duringDrill(s: DoctorState, e: DoctorEvent): DoctorState {
  if (e.type === 'next') return toRetest(s, 'Strum the whole chord again.');
  if (e.type !== 'pick') return s;
  const string = s.patient!;
  const want = fretMidi(string, CHORDS[s.chord].frets[string]!);
  if (e.midi === want && e.rings) {
    const drill = s.drill + 1;
    if (drill >= DRILL_PICKS) return toRetest({ ...s, drill }, `There it is. Now strum ${s.chord}.`);
    return { ...s, drill, message: drillMessage(s, drill), detail: '' };
  }
  // Not a reset: keep what was earned and offer the next idea.
  const tips = tipsFor(CHORDS[s.chord], string);
  const detail =
    e.midi !== null && e.midi !== want
      ? `That was ${noteName(e.midi)}. The ${STRINGS[string].name} string should give ${noteName(want)}.`
      : `Not yet. ${tips[(s.tip + 1) % tips.length].text}`;
  return { ...s, tip: (s.tip + 1) % tips.length, detail };
}

function toRetest(s: DoctorState, message: string): DoctorState {
  return { ...s, phase: 'retest', clean: 0, message, detail: `${CLEAN_IN_A_ROW} clean strums in a row and you've got it.` };
}
