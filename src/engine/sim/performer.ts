/**
 * A simulated player (SYNTHETIC): turns the notes of a chart into what a person might play, well or
 * with chosen mistakes. Used by the tests and by the simulated guitar in the app.
 */
import type { TimedNote } from '../chart';
import { STRINGS } from '../music';
import { Rng } from '../rng';
import type { SimNote } from './guitar';

export interface Flaws {
  /** Everything this many seconds late (negative = early). */
  shift?: number;
  /** Extra random timing, seconds (standard deviation). */
  jitter?: number;
  /** Chance per note. */
  skip?: number;
  wrongFret?: number;
  /** Strings that never ring. */
  muted?: readonly number[];
  bassDb?: number;
  melodyDb?: number;
  /** Notes stop after this share of their length. */
  cutShort?: { voice: 'bass' | 'melody'; share: number };
  /** Techniques played the wrong way: palm mutes ring, slurs are picked again, bends stop short, vibrato is missing. */
  plain?: boolean;
  bendCents?: number;
  /** Only notes for which this returns true get the flaws. */
  only?: (n: TimedNote) => boolean;
}

export interface Performance {
  notes: SimNote[];
  /** What really happened, for checking the judge. */
  truth: { id: number; played: boolean; midiOffset: number; time: number }[];
}

export function perform(notes: readonly TimedNote[], seed: number, attack: 'pick' | 'finger', flaws: Flaws = {}, human = true): Performance {
  const rng = new Rng(seed * 6151 + 11);
  const out: SimNote[] = [];
  const truth: Performance['truth'] = [];
  let groupTime = NaN;
  let groupShift = 0;
  let order = 0;
  const groupSize = (t: number): number => notes.reduce((a, n) => a + (Math.abs(n.time - t) < 1e-4 ? 1 : 0), 0);
  const skipped = new Set<number>();
  notes.forEach((n, i) => {
    const flawed = flaws.only ? flaws.only(n) : true;
    if (Math.abs(n.time - groupTime) > 1e-4 || Number.isNaN(groupTime)) {
      groupTime = n.time;
      groupShift = (human ? rng.gauss(0, 0.008) : 0) + (flawed ? (flaws.shift ?? 0) + (flaws.jitter ? rng.gauss(0, flaws.jitter) : 0) : 0);
      order = 0;
    } else order++;
    const size = groupSize(n.time);
    // A strum runs across the strings; a pinch or a power chord is nearly simultaneous.
    const gap = size > 3 ? 0.011 : 0.004;
    const slot = n.pick === 'up' && size > 1 ? size - 1 - order : order;
    const time = Math.max(0, n.time + groupShift + slot * gap);
    const slurred = n.how !== 'pluck';
    const previous = [...notes.slice(0, i)].reverse().find((m) => m.string === n.string);
    const skip = (flawed && rng.next() < (flaws.skip ?? 0)) || (slurred && previous !== undefined && skipped.has(previous.id));
    if (skip) {
      skipped.add(n.id);
      truth.push({ id: n.id, played: false, midiOffset: 0, time });
      return;
    }
    const wrong = flawed && !slurred && !n.dead && rng.next() < (flaws.wrongFret ?? 0);
    const nextIsSlur = notes.slice(i + 1).find((m) => m.string === n.string)?.how;
    const offset = wrong && (nextIsSlur === undefined || nextIsSlur === 'pluck') ? (n.fret > 0 && rng.next() < 0.5 ? -1 : 1) : 0;
    const plain = flawed && (flaws.plain ?? false);
    const muted = flawed && (flaws.muted?.includes(n.string) ?? false);
    const cut = flawed && flaws.cutShort?.voice === n.voice ? flaws.cutShort.share : 1;
    const level = (n.voice === 'bass' ? (flawed ? (flaws.bassDb ?? 0) : 0) : flawed ? (flaws.melodyDb ?? 0) : 0) + (human ? rng.gauss(-2, 1.4) : -2);
    // Leave a hair of space so the next note on this string isn't smothered.
    const duration = Math.max(0.05, n.duration * cut * (cut === 1 ? 0.97 : 1));
    const note: SimNote = {
      time, string: n.string, fret: n.fret + offset, tuned: n.open - STRINGS[n.string].midi, velocityDb: level, duration, attack,
      condition: n.dead || muted ? 'dead' : 'ringing',
      palmMute: n.palmMute && !plain,
      articulation: slurred && !plain ? (n.how as 'hammer' | 'pull' | 'slide') : 'pluck',
    };
    if (n.how === 'slide' && !plain) {
      note.slideSeconds = Math.min(0.12, n.duration * 0.4);
      note.time = Math.max(0, time - note.slideSeconds * 0.5);
    }
    if (n.bend) {
      const cents = flawed ? (flaws.bendCents ?? 0) : 0;
      const semitones = n.bend + cents / 100 + (human ? rng.gauss(0, 0.05) : 0);
      note.bend = { semitones, startSeconds: Math.min(0.06, n.duration * 0.1), reachSeconds: Math.min(0.2, n.duration * 0.3) };
    }
    if (n.vibrato && !plain) note.vibrato = { cents: rng.range(30, 50), hz: rng.range(4.8, 6), startSeconds: Math.min(0.2, n.duration * 0.25) + (n.bend ? 0.15 : 0) };
    out.push(note);
    truth.push({ id: n.id, played: !muted, midiOffset: offset, time });
  });
  return { notes: out, truth };
}
