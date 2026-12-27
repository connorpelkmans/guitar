export type StringIndex = 0 | 1 | 2 | 3 | 4 | 5;

export interface StringInfo {
  /** 0 = low E ... 5 = high E */
  index: StringIndex;
  /** What a player calls it out loud. */
  name: string;
  letter: string;
  /** Guitarist numbering: 6 = low E, 1 = high E. */
  number: number;
  midi: number;
}

export const STRINGS: readonly StringInfo[] = [
  { index: 0, name: 'low E', letter: 'E', number: 6, midi: 40 },
  { index: 1, name: 'A', letter: 'A', number: 5, midi: 45 },
  { index: 2, name: 'D', letter: 'D', number: 4, midi: 50 },
  { index: 3, name: 'G', letter: 'G', number: 3, midi: 55 },
  { index: 4, name: 'B', letter: 'B', number: 2, midi: 59 },
  { index: 5, name: 'high E', letter: 'e', number: 1, midi: 64 },
];

export const ALL_STRINGS: readonly StringIndex[] = [0, 1, 2, 3, 4, 5];

export const A4_HZ = 440;

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToHz(midi: number): number {
  return A4_HZ * Math.pow(2, (midi - 69) / 12);
}

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / A4_HZ);
}

export function noteName(midi: number): string {
  const m = Math.round(midi);
  return `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export function pitchClassName(midi: number): string {
  return NAMES[((Math.round(midi) % 12) + 12) % 12];
}

export function centsBetween(hz: number, referenceHz: number): number {
  return 1200 * Math.log2(hz / referenceHz);
}

export function fretMidi(string: number, fret: number): number {
  return STRINGS[string].midi + fret;
}

export interface Chord {
  id: string;
  name: string;
  /** Low string to high. null = don't play this string. */
  frets: readonly (number | null)[];
  /** Fretting finger 1-4, 0 = open, null = not played. */
  fingers: readonly (number | null)[];
}

export const CHORDS: Record<string, Chord> = {
  Em: { id: 'Em', name: 'E minor', frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0] },
  Am: { id: 'Am', name: 'A minor', frets: [null, 0, 2, 2, 1, 0], fingers: [null, 0, 2, 3, 1, 0] },
  C: { id: 'C', name: 'C major', frets: [null, 3, 2, 0, 1, 0], fingers: [null, 3, 2, 0, 1, 0] },
  G: { id: 'G', name: 'G major', frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3] },
  D: { id: 'D', name: 'D major', frets: [null, null, 0, 2, 3, 2], fingers: [null, null, 0, 1, 3, 2] },
};

/** Order the Chord Doctor teaches them in. */
export const CHORD_ORDER = ['Em', 'Am', 'C', 'G', 'D'] as const;

export function chordStrings(chord: Pick<Chord, 'frets'>): StringIndex[] {
  return ALL_STRINGS.filter((s) => chord.frets[s] !== null);
}

export function chordShape(chord: Pick<Chord, 'frets'>): string {
  return chord.frets.map((f) => (f === null ? 'x' : String(f))).join('');
}
