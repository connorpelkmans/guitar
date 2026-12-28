/**
 * Shorthand for writing charts by hand. `npm run charts` turns the pieces in this folder into the JSON
 * files the app loads (src/charts). The JSON is the documented format; this is only a quicker way to type it.
 *
 * A bar is a list of steps: "E0 E3 . A2*2 D2+G2". A step lasts one grid unit, or *n units; "." is a rest.
 *   E A D G B e   string, low to high, followed by the fret ("x" = dead note)
 *   h p s         reached by hammer-on, pull-off, slide          E5h
 *   b2 b1 b1.5    bend target in semitones                       G7b2
 *   v m &         vibrato, palm mute, let ring
 *   :p :i :m :a   picking finger                                 A3:p
 *   d u           pick direction
 *   @Em  @Em^     whole chord, down or up strum
 */
import { CHART_FORMAT, CHART_VERSION, type BackingStyle, type Chart, type ChartBar, type ChartNote, type PathId, type SungNote, type Voice } from '../src/engine/chart';
import { shapeFor } from '../src/engine/shapes';

const TAB: Record<string, number> = { E: 6, A: 5, D: 4, G: 3, B: 2, e: 1 };

interface Defaults {
  grid: number;
  voice?: Voice;
  ring?: boolean;
  mute?: boolean;
  alternate?: boolean;
  fingers?: boolean;
}

/** Usual home of each picking finger. */
const HOME: Record<string, ChartNote['finger']> = { E: 'p', A: 'p', D: 'p', G: 'i', B: 'm', e: 'a' };

function parseNote(text: string, at: number, len: number, d: Defaults): ChartNote {
  const m = /^([EADGBe])(x|\d+)([hps])?(b[\d.]+)?([vm&du]*)(?::([pima]))?$/.exec(text);
  if (!m) throw new Error(`Can't read "${text}"`);
  const [, s, f, how, bend, flags, finger] = m;
  const note: ChartNote = { at: round(at), len: round(len), string: TAB[s], fret: f === 'x' ? 0 : Number(f) };
  if (d.voice) note.voice = d.voice;
  if (finger) note.finger = finger as ChartNote['finger'];
  else if (d.fingers && !how) note.finger = d.voice === 'bass' ? 'p' : d.voice === 'melody' && s === 'D' ? 'i' : HOME[s];
  if (d.fingers && !d.voice) note.voice = note.finger === 'p' ? 'bass' : 'melody';
  if (f === 'x') note.dead = true;
  if (how === 'h') note.hammerOn = true;
  if (how === 'p') note.pullOff = true;
  if (how === 's') note.slide = true;
  if (bend) note.bend = Number(bend.slice(1));
  if (flags.includes('v')) note.vibrato = true;
  if (flags.includes('m') || (d.mute && f !== 'x')) note.palmMute = true;
  if (flags.includes('d')) note.pick = 'down';
  if (flags.includes('u')) note.pick = 'up';
  if ((flags.includes('&') || d.ring) && f !== 'x') note.letRing = true;
  if (d.alternate && !how && !finger && !note.pick) note.pick = Math.round(at / d.grid) % 2 === 0 ? 'down' : 'up';
  return note;
}

const round = (x: number): number => Math.round(x * 10000) / 10000;

function parseLine(text: string, beats: number, d: Defaults): ChartNote[] {
  const notes: ChartNote[] = [];
  let at = 0;
  for (const token of text.trim().split(/\s+/)) {
    const [body, times] = token.split('*');
    const len = d.grid * (times ? Number(times) : 1);
    if (body.startsWith('@')) {
      const up = body.endsWith('^');
      const chord = shapeFor(body.slice(1).replace('^', ''));
      if (!chord) throw new Error(`Unknown chord ${body}`);
      const strings = chord.frets.map((f, i) => ({ f, i })).filter((x) => x.f !== null);
      for (const { f, i } of up ? strings.slice(-4) : strings) notes.push({ at: round(at), len: round(len), string: 6 - i, fret: f!, pick: up ? 'up' : 'down' });
    } else if (body !== '.') {
      for (const part of body.split('+')) notes.push(parseNote(part, at, len, d));
    }
    at += len;
  }
  if (Math.abs(at - beats) > 0.01) throw new Error(`"${text}" lasts ${at} beats, the bar is ${beats}`);
  return notes;
}

export interface BarSpec {
  chord?: string;
  section?: string;
  lyric?: string;
  /** What the singer sings, notes by name: "B3 D4*2 . F#4". Same grid as the bar. */
  sing?: string;
  singGrid?: number;
  /** One line, or separate bass and melody lines. */
  play?: string;
  bass?: string;
  melody?: string;
  grid?: number;
  meter?: [number, number];
}

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function parseSong(text: string, beats: number, grid: number): SungNote[] {
  const out: SungNote[] = [];
  let at = 0;
  for (const token of text.trim().split(/\s+/)) {
    const [body, times] = token.split('*');
    const len = grid * (times ? Number(times) : 1);
    const m = /^([A-G])(#|b)?(\d)$/.exec(body);
    if (!m && body !== '.') throw new Error(`Can't sing "${body}"`);
    if (m) out.push({ at: round(at), len: round(len), midi: 12 * (Number(m[3]) + 1) + LETTERS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) });
    at += len;
  }
  if (Math.abs(at - beats) > 0.01) throw new Error(`"${text}" lasts ${at} beats, the bar is ${beats}`);
  return out;
}

export interface PieceSpec {
  id: string;
  title: string;
  path: PathId;
  kind: Chart['kind'];
  level: number;
  bpm: number;
  meter?: [number, number];
  /** Beats per step: 0.5 = eighth notes. */
  grid?: number;
  ring?: boolean;
  mute?: boolean;
  alternate?: boolean;
  /** Fill in p-i-m-a. */
  fingers?: boolean;
  composer?: string;
  rights?: string;
  source?: string;
  about?: string;
  backing?: BackingStyle;
  bass?: boolean;
  bars: BarSpec[];
}

export function piece(p: PieceSpec): Chart {
  const meter = p.meter ?? [4, 4];
  const bars = p.bars.map((b, i): ChartBar => {
    const [n, den] = b.meter ?? meter;
    const beats = (n * 4) / den;
    const d: Defaults = { grid: b.grid ?? p.grid ?? 0.5, ring: p.ring, mute: p.mute, alternate: p.alternate, fingers: p.fingers };
    try {
      const notes = [
        ...(b.play ? parseLine(b.play, beats, d) : []),
        ...(b.bass ? parseLine(b.bass, beats, { ...d, voice: 'bass' }) : []),
        ...(b.melody ? parseLine(b.melody, beats, { ...d, voice: 'melody' }) : []),
      ].sort((x, y) => x.at - y.at || y.string - x.string);
      return { ...(b.meter ? { meter: b.meter } : {}), ...(b.section ? { section: b.section } : {}), ...(b.chord ? { chord: b.chord } : {}), ...(b.lyric ? { lyric: b.lyric } : {}), ...(b.sing && /[A-G]/.test(b.sing) ? { sung: parseSong(b.sing, beats, b.singGrid ?? d.grid) } : {}), notes };
    } catch (e) {
      throw new Error(`${p.id}, bar ${i + 1}: ${(e as Error).message}`);
    }
  });
  return {
    format: CHART_FORMAT, version: CHART_VERSION, id: p.id, title: p.title, path: p.path, kind: p.kind, level: p.level,
    composer: p.composer ?? 'FretCoach', rights: p.rights ?? 'Original, written for FretCoach',
    ...(p.source ? { source: p.source } : {}), ...(p.about ? { about: p.about } : {}),
    bpm: p.bpm, meter, backing: { style: p.backing ?? 'click', bass: p.bass ?? true, drums: true }, bars,
  };
}

/** Shorthand for bars: chord, then the line. */
export const b = (chord: string, play: string, more: Partial<BarSpec> = {}): BarSpec => ({ chord, play, ...more });
/** Bass line, then melody line. */
export const v = (chord: string, bass: string, melody: string, more: Partial<BarSpec> = {}): BarSpec => ({ chord, bass, melody, ...more });
