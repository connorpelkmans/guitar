/**
 * FretCoach chart format, version 1. Plain JSON; see docs/CHART_FORMAT.md.
 *
 * Times and lengths are in quarter notes ("beats"), counted from the start of each bar. Strings are
 * numbered as in tablature: 1 = high e, 6 = low E.
 */
import { STRINGS, pitchClassName } from './music';
import { isStandard, openMidi, tuningProblem } from './tuning';

export const CHART_FORMAT = 'fretcoach-chart';
export const CHART_VERSION = 1;

export type PathId = 'foundations' | 'fingerstyle' | 'riffs';
export type Voice = 'bass' | 'melody';
export type PickingFinger = 'p' | 'i' | 'm' | 'a';

export interface ChartNote {
  /** Beats from the start of the bar. */
  at: number;
  /** Beats. */
  len: number;
  /** 1 = high e ... 6 = low E. */
  string: number;
  fret: number;
  voice?: Voice;
  finger?: PickingFinger;
  pick?: 'down' | 'up';
  palmMute?: boolean;
  /** Percussive "x": a muted string, no pitch. */
  dead?: boolean;
  /** Reached from the previous note on this string without picking again. */
  hammerOn?: boolean;
  pullOff?: boolean;
  slide?: boolean;
  /** Bend target in semitones above the fretted note. */
  bend?: number;
  vibrato?: boolean;
  /** Keeps ringing after its length until the string is used again. */
  letRing?: boolean;
}

export interface ChartBar {
  /** Only where it differs from the chart's meter. */
  meter?: [number, number];
  section?: string;
  /** Harmony for the backing track and the chord diagram, e.g. "Am" or "E5". */
  chord?: string;
  /** Words sung over this bar. Only for songs whose words are free to use. */
  lyric?: string;
  /** What the singer sings here, for songs with a tune of their own. The band plays it, you don't. */
  sung?: SungNote[];
  notes: ChartNote[];
}

export interface SungNote {
  at: number;
  len: number;
  midi: number;
}

/** Written with today's pop sounds: claps, synths and deep basses (src/coach/pop.ts). */
export const POP_STYLES = ['synthwave', 'dance', 'tropical', 'disco', 'ballad', 'indie', 'trap'] as const;
export type PopStyle = (typeof POP_STYLES)[number];
export type BackingStyle = 'none' | 'click' | 'folk' | 'waltz' | 'rock' | 'blues' | 'metal' | 'funk' | 'punk' | 'pop' | 'march' | PopStyle;

export interface Chart {
  format: typeof CHART_FORMAT;
  version: typeof CHART_VERSION;
  id: string;
  title: string;
  path: PathId;
  kind: 'lesson' | 'song' | 'riff';
  /** 1 (first weeks) to 5. */
  level: number;
  composer: string;
  /** Why this may be here: "Original", "Traditional, own arrangement", ... */
  rights: string;
  /** Where the tune comes from. */
  source?: string;
  about?: string;
  /** Quarter notes per minute at 100 %. */
  bpm: number;
  meter: [number, number];
  /** Open strings as MIDI notes, from string 1 (thinnest) to string 6. Left out: standard tuning. */
  tuning?: number[];
  /** Frets are counted from here. */
  capo?: number;
  bars: ChartBar[];
  backing?: { style: BackingStyle; bass?: boolean; drums?: boolean };
}

export interface ChartProblem {
  bar: number | null;
  /** Position in the bar's note list. */
  note: number | null;
  message: string;
  /** The chart is well formed, but this looks too hard for a human hand. Imported songs may keep such spots. */
  hand?: boolean;
}

export const barBeats = (chart: Pick<Chart, 'meter'>, bar: Pick<ChartBar, 'meter'>): number => {
  const [n, d] = bar.meter ?? chart.meter;
  return (n * 4) / d;
};

const EPS = 1e-3;
export const MAX_FRET = 24;
/** Largest distance a fretting hand is asked to span, mm. Frets 1-4 are 97 mm apart, 1-5 are 126 mm. */
export const MAX_STRETCH_MM = 112;
/** Fastest hand shift between two notes, mm per second. */
const MAX_SHIFT_SPEED = 2600;
const MAX_PLUCKS_PER_SECOND = 14;
export const fretMm = (fret: number): number => 648 * (1 - Math.pow(2, -fret / 12));

/** One note placed on the whole piece's timeline. */
export interface PlacedNote extends ChartNote {
  bar: number;
  index: number;
  /** Beats from the start of the piece. */
  start: number;
  /** Beats from the start of the piece: `len`, or longer with let-ring. */
  end: number;
}

/** Put every note on one timeline and work out how long let-ring notes sound. */
export function placeNotes(chart: Pick<Chart, 'meter' | 'bars'>): { notes: PlacedNote[]; barStarts: number[]; total: number } {
  const notes: PlacedNote[] = [];
  const barStarts: number[] = [];
  let t = 0;
  chart.bars.forEach((bar, b) => {
    barStarts.push(t);
    bar.notes.forEach((n, i) => notes.push({ ...n, bar: b, index: i, start: t + n.at, end: t + n.at + n.len }));
    t += barBeats(chart, bar);
  });
  notes.sort((a, b) => a.start - b.start || b.string - a.string);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (!n.letRing) continue;
    const next = notes.slice(i + 1).find((m) => m.string === n.string && m.start > n.start + EPS);
    n.end = Math.max(n.end, Math.min(next?.start ?? t, n.start + 8));
  }
  return { notes, barStarts, total: t };
}

/** Is this chart well formed, and can a human hand play it? Empty list = fine. */
export function validateChart(value: unknown): ChartProblem[] {
  const out: ChartProblem[] = [];
  const bad = (message: string, bar: number | null = null, note: number | null = null): void => void out.push({ bar, note, message });
  const hard = (message: string, bar: number, note: number): void => void out.push({ bar, note, message, hand: true });
  const c = value as Partial<Chart> | null;
  if (!c || typeof c !== 'object' || c.format !== CHART_FORMAT) return [{ bar: null, note: null, message: 'Not a FretCoach chart (missing "format": "fretcoach-chart")' }];
  if (c.version !== CHART_VERSION) return [{ bar: null, note: null, message: `Chart version ${String(c.version)} is not supported` }];
  if (!c.id || !c.title) bad('Chart needs an id and a title');
  const tuning = tuningProblem(c);
  if (tuning) return [...out, { bar: null, note: null, message: tuning }];
  if (typeof c.bpm !== 'number' || c.bpm < 20 || c.bpm > 320) bad('bpm must be between 20 and 320');
  const meterOk = (m: unknown): boolean => Array.isArray(m) && m.length === 2 && m[0] >= 1 && m[0] <= 32 && [1, 2, 4, 8, 16, 32].includes(m[1] as number);
  if (!meterOk(c.meter)) return [...out, { bar: null, note: null, message: 'meter must look like [4, 4]' }];
  if (!Array.isArray(c.bars) || c.bars.length === 0) return [...out, { bar: null, note: null, message: 'Chart has no bars' }];

  let shapeOk = true;
  c.bars.forEach((bar, b) => {
    if (bar.meter && !meterOk(bar.meter)) {
      bad('meter must look like [4, 4]', b);
      shapeOk = false;
    }
    if (!Array.isArray(bar.notes)) {
      bad('Bar has no notes list', b);
      shapeOk = false;
      return;
    }
    const length = barBeats(c as Chart, bar);
    for (const n of bar.sung ?? []) {
      if (!(typeof n.at === 'number' && typeof n.len === 'number' && Number.isInteger(n.midi) && n.midi >= 36 && n.midi <= 96)) bad('A sung note needs at, len and a midi number from 36 to 96', b);
      else if (n.len <= 0 || n.at < -EPS || n.at + n.len > length + EPS) bad('A sung note doesn’t fit in the bar', b);
    }
    bar.notes.forEach((n, i) => {
      const say = (m: string): void => bad(m, b, i);
      if (!(typeof n.at === 'number' && typeof n.len === 'number' && Number.isInteger(n.string) && Number.isInteger(n.fret))) {
        say('Note needs numbers for at, len, string and fret');
        shapeOk = false;
        return;
      }
      if (n.string < 1 || n.string > 6) say(`String ${n.string} doesn't exist`);
      if (n.fret < 0 || n.fret > MAX_FRET) say(`Fret ${n.fret} doesn't exist`);
      if (n.len <= 0) say('Note has no length');
      if (n.at < -EPS || n.at >= length - EPS) say(`Starts at beat ${n.at}, but the bar is ${length} beats long`);
      else if (n.at + n.len > length + EPS) say(`Runs ${(n.at + n.len - length).toFixed(2)} beats past the end of the bar`);
      const legato = [n.hammerOn, n.pullOff, n.slide].filter(Boolean).length;
      if (legato > 1) say('A note can be reached by a hammer-on, a pull-off or a slide, not several');
      if (n.dead && (legato || n.bend || n.vibrato || n.letRing || n.palmMute)) say('A dead note has no pitch, so no other technique fits it');
      if (n.palmMute && n.letRing) say('Palm mute and let ring contradict each other');
      if (n.bend !== undefined && (n.bend <= 0 || n.bend > 3)) say('Bend target must be above 0 and at most 3 semitones');
      if (n.bend && n.fret === 0) say('An open string can\'t be bent');
      if (n.finger && n.pick) say('Give a picking finger or a pick direction, not both');
    });
  });
  if (!shapeOk) return out;

  const { notes } = placeNotes(c as Chart);
  const secondsPerBeat = 60 / (c.bpm ?? 120);
  const lastOnString: (PlacedNote | null)[] = [null, null, null, null, null, null, null];
  for (const n of notes) {
    const prev = lastOnString[n.string];
    if (prev) {
      if (Math.abs(prev.start - n.start) < EPS) bad(`Two notes on string ${n.string} at the same time`, n.bar, n.index);
      else if (prev.start + prev.len > n.start + EPS) bad(`String ${n.string} is still playing fret ${prev.fret}`, n.bar, n.index);
    }
    if (n.hammerOn || n.pullOff || n.slide) {
      const what = n.hammerOn ? 'Hammer-on' : n.pullOff ? 'Pull-off' : 'Slide';
      if (!prev || Math.abs(Math.max(prev.end, prev.start + prev.len) - n.start) > 0.02) bad(`${what} needs a note on the same string right before it`, n.bar, n.index);
      else if (prev.dead) bad(`${what} can't start from a dead note`, n.bar, n.index);
      else if (n.hammerOn && n.fret <= prev.fret) bad(`Hammer-on must go up, not from fret ${prev.fret} to ${n.fret}`, n.bar, n.index);
      else if (n.pullOff && n.fret >= prev.fret) bad(`Pull-off must go down, not from fret ${prev.fret} to ${n.fret}`, n.bar, n.index);
      else if (n.slide && (n.fret === prev.fret || n.fret === 0 || prev.fret === 0)) bad('Slide needs two different fretted notes', n.bar, n.index);
    }
    lastOnString[n.string] = n;
  }

  const groups = groupByStart(notes);
  let lastHand: { start: number; low: number; high: number } | null = null;
  let lastPluck = -Infinity;
  for (const g of groups) {
    const start = g[0].start;
    const first = g[0];
    // Everything held down at this moment, unless its string has moved on.
    const held = notes.filter((n) => n.start <= start + EPS && n.start + n.len > start + EPS && !n.dead);
    const fretted = held.filter((n) => n.fret > 0);
    const span = stretch(fretted);
    if (span > MAX_STRETCH_MM) {
      const f = fretted.map((n) => n.fret);
      hard(`Impossible stretch: frets ${Math.min(...f)} to ${Math.max(...f)} at once`, first.bar, first.index);
    }
    if (fingersNeeded(fretted) > 4) hard(`Needs ${fingersNeeded(fretted)} fingers at once`, first.bar, first.index);
    const fingers = g.map((n) => n.finger).filter(Boolean);
    if (new Set(fingers).size !== fingers.length) bad('One picking finger can\'t pluck two strings at once', first.bar, first.index);
    if (new Set(g.map((n) => n.pick).filter(Boolean)).size > 1) bad('A strum goes one way at a time', first.bar, first.index);
    const now = g.filter((n) => n.fret > 0);
    if (now.length > 0) {
      const low = Math.min(...now.map((n) => fretMm(n.fret)));
      const high = Math.max(...now.map((n) => fretMm(n.fret)));
      if (lastHand && !g.some((n) => n.slide)) {
        const seconds = (start - lastHand.start) * secondsPerBeat;
        const jump = Math.max(high - lastHand.low, lastHand.high - low) - MAX_STRETCH_MM;
        if (jump > 0 && jump / seconds > MAX_SHIFT_SPEED) hard('Hand can\'t jump that far that fast', first.bar, first.index);
      }
      lastHand = { start, low, high };
    }
    if (g.some((n) => !n.hammerOn && !n.pullOff && !n.slide)) {
      const seconds = (start - lastPluck) * secondsPerBeat;
      if (seconds < 1 / MAX_PLUCKS_PER_SECOND - EPS) hard('Notes come faster than anyone can pick', first.bar, first.index);
      lastPluck = start;
    }
  }
  return out;
}

export function groupByStart<T extends { start: number }>(notes: readonly T[]): T[][] {
  const out: T[][] = [];
  for (const n of notes) {
    const g = out[out.length - 1];
    if (g && Math.abs(g[0].start - n.start) < EPS) g.push(n);
    else out.push([n]);
  }
  return out;
}

function stretch(fretted: readonly { fret: number }[]): number {
  if (fretted.length < 2) return 0;
  const f = fretted.map((n) => fretMm(n.fret));
  return Math.max(...f) - Math.min(...f);
}

/** The index finger can lie flat across the lowest fret; every other note needs its own finger. */
function fingersNeeded(fretted: readonly { fret: number }[]): number {
  if (fretted.length === 0) return 0;
  const low = Math.min(...fretted.map((n) => n.fret));
  const onLow = fretted.filter((n) => n.fret === low).length;
  return fretted.length - onLow + 1;
}

/** A chart note ready to be played or judged, in seconds. */
export interface TimedNote {
  /** Position in the piece's note list; stays the same for every speed and loop. */
  id: number;
  bar: number;
  /** Seconds from the start of the piece at the chosen speed. */
  time: number;
  duration: number;
  /** Engine string index: 0 = low E. */
  string: number;
  fret: number;
  midi: number;
  /** What the open string sounds like, as a MIDI note. */
  open: number;
  voice: Voice;
  how: 'pluck' | 'hammer' | 'pull' | 'slide';
  fromFret: number | null;
  finger?: PickingFinger;
  pick?: 'down' | 'up';
  palmMute: boolean;
  dead: boolean;
  bend: number | null;
  vibrato: boolean;
  letRing: boolean;
}

export interface Timeline {
  notes: TimedNote[];
  /** Sounding pitch of each open string, 0 = thickest. */
  open: number[];
  /** Start of every bar, plus the end of the piece. */
  bars: number[];
  /** Every beat (denominator unit), with bar starts marked. */
  beats: { time: number; bar: number; first: boolean }[];
  seconds: number;
}

/** `speed` 1 = written tempo. `clock` says when a quarter note comes, for music that doesn't keep one tempo. */
export function timeline(chart: Chart, speed = 1, clock: (quarter: number) => number = (q) => (q * 60) / (chart.bpm * speed)): Timeline {
  const { notes, barStarts, total } = placeNotes(chart);
  const previous: (PlacedNote | null)[] = [];
  const open = openMidi(chart);
  const timed = notes.map((n, id): TimedNote => {
    const string = 6 - n.string;
    const how = n.hammerOn ? 'hammer' : n.pullOff ? 'pull' : n.slide ? 'slide' : 'pluck';
    const from = how === 'pluck' ? null : (previous[string]?.fret ?? null);
    previous[string] = n;
    return {
      id, bar: n.bar, time: clock(n.start), duration: clock(n.end) - clock(n.start), string, fret: n.fret,
      midi: open[string] + n.fret, open: open[string], voice: n.voice ?? (n.finger === 'p' ? 'bass' : 'melody'), how, fromFret: from,
      finger: n.finger, pick: n.pick, palmMute: n.palmMute ?? false, dead: n.dead ?? false, bend: n.bend ?? null,
      vibrato: n.vibrato ?? false, letRing: n.letRing ?? false,
    };
  });
  const beats: Timeline['beats'] = [];
  chart.bars.forEach((bar, b) => {
    const [n, d] = bar.meter ?? chart.meter;
    for (let i = 0; i < n; i++) beats.push({ time: clock(barStarts[b] + (i * 4) / d), bar: b, first: i === 0 });
  });
  return { notes: timed, open, bars: [...barStarts, total].map(clock), beats, seconds: clock(total) };
}

/** Short tab name of a note's place, e.g. "A string, fret 3". */
export const placeName = (n: Pick<TimedNote, 'string' | 'fret' | 'open'>): string => `${stringName(n)} string, ${n.fret === 0 ? 'open' : `fret ${n.fret}`}`;

/** What to call a string. In another tuning its usual name would mislead. */
export function stringName(n: Pick<TimedNote, 'string' | 'open'>): string {
  const s = STRINGS[n.string];
  return n.open === s.midi ? s.name : `${pitchClassName(n.open).replace('#', '♯')} (${['6th', '5th', '4th', '3rd', '2nd', '1st'][n.string]})`;
}

/**
 * Detection knows every string by its standard pitch. A string tuned two semitones down plays its fifth fret just
 * like the third fret of a standard one, so that is what the judge and the simulated guitar are told.
 */
export const engineFret = (n: Pick<TimedNote, 'string' | 'open'>, fret: number): number => fret + n.open - STRINGS[n.string].midi;

/** Everything in standard tuning? */
export const inStandard = (chart: Pick<Chart, 'tuning' | 'capo'>): boolean => isStandard(openMidi(chart));
