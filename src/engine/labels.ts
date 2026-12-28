/**
 * Test Lab label format. One JSON file next to one WAV file describes what the player was asked to
 * do. The CLI scores these pairs, so detection can be checked against a real guitar.
 */
import type { GuitarProfile } from './profile';

export const LABEL_FORMAT = 'fretcoach-take';
export const LABEL_VERSION = 1;

export interface LabelNote {
  /** Seconds into the WAV when the note was due, or null when only the order counts. */
  time: number | null;
  /** Seconds. */
  duration?: number;
  /** 0 = low E. */
  string: number;
  fret: number;
  how?: 'pluck' | 'hammer' | 'pull' | 'slide';
  /** For hammer-ons, pull-offs and slides: the fret the note comes from. */
  fromFret?: number;
  palmMute?: boolean;
  dead?: boolean;
  /** Target in semitones. */
  bend?: number;
  vibrato?: boolean;
  /**
   * The technique above is what the check listens for, but the player was asked to play the note WITHOUT it.
   * A good check notices that it's missing.
   */
  plain?: boolean;
}

export type TakeExpectation =
  | { kind: 'silence' }
  | { kind: 'notes'; notes: LabelNote[] }
  | { kind: 'chord'; chord: string; frets: (number | null)[]; dead: number[]; weak?: number[] };

export interface TakeLabel {
  format: typeof LABEL_FORMAT;
  version: number;
  id: string;
  /** What the player saw. */
  prompt: string;
  attack: 'pick' | 'fingers' | 'either';
  expect: TakeExpectation;
  wav: string;
  sampleRate: number;
  recordedAt: string;
  /** 'simulated' takes must never be counted as real-guitar evidence. */
  source: 'real' | 'simulated' | 'unknown';
  device?: string;
  profile: GuitarProfile | null;
  notes?: string;
}

export function parseLabel(json: unknown): TakeLabel {
  const v = json as Partial<TakeLabel> | null;
  if (!v || v.format !== LABEL_FORMAT) throw new Error('Not a FretCoach take label');
  if (v.version !== LABEL_VERSION) throw new Error(`Label version ${v.version} is not supported (expected ${LABEL_VERSION})`);
  if (!v.expect || !v.wav || !v.id) throw new Error('Label is missing id, wav or expect');
  const kinds = ['silence', 'notes', 'chord'];
  if (!kinds.includes(v.expect.kind)) throw new Error(`Unknown expectation "${v.expect.kind}"`);
  return v as TakeLabel;
}
