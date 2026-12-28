/** Chord shapes for diagrams. Only the five in music.ts are taught and checked by the Chord Doctor. */
import { CHORDS } from './music';

export interface Shape {
  frets: (number | null)[];
  fingers: (number | null)[];
}

const parse = (frets: string, fingers: string): Shape => ({
  frets: [...frets].map((c) => (c === 'x' ? null : Number(c))),
  fingers: [...fingers].map((c) => (c === '-' ? null : Number(c))),
});

const MORE: Record<string, Shape> = {
  E: parse('022100', '-231--'), A: parse('x02220', '--123-'), Dm: parse('xx0231', '---231'), F: parse('xx3211', '--3211'),
  E7: parse('020100', '-2-1--'), A7: parse('x02020', '--2-3-'), D7: parse('xx0212', '---213'), B7: parse('x21202', '-213-4'), G7: parse('320001', '32---1'), C7: parse('x32310', '-3241-'),
  Am7: parse('x02010', '--2-1-'), Em7: parse('020000', '-2----'), Dm7: parse('xx0211', '---211'), Cmaj7: parse('x32000', '-32---'), Bm: parse('x24432', '-13421'), 'F#m': parse('244222', '134111'),
};

const LETTER: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

/** Pitch class of a chord's root, 0 = C. */
export function rootOf(name: string): number | null {
  const m = /^([A-G][#b]?)/.exec(name);
  return m ? LETTER[m[1]] : null;
}

/** The usual shape for a chord name, or null if we don't have one. */
export function shapeFor(name: string): Shape | null {
  if (CHORDS[name]) return { frets: [...CHORDS[name].frets], fingers: [...CHORDS[name].fingers] };
  if (MORE[name]) return MORE[name];
  if (/^[A-G][#b]?5$/.test(name)) {
    const root = rootOf(name)!;
    const onE = (root - 4 + 12) % 12;
    const onA = (root - 9 + 12) % 12;
    const low = onE <= 7 && !(onA < onE && onA <= 5);
    const f = low ? onE : onA;
    const frets: (number | null)[] = low ? [f, f + 2, null, null, null, null] : [null, f, f + 2, null, null, null];
    return { frets, fingers: frets.map((x) => (x === null || x === 0 ? null : x === f ? 1 : f === 0 ? 1 : 3)) };
  }
  return null;
}

const TONES: [RegExp, number[]][] = [
  [/^5$/, [0, 7]], [/^(maj7|M7)$/, [0, 4, 7, 11]], [/^(m|min)7$/, [0, 3, 7, 10]], [/^7$/, [0, 4, 7, 10]], [/^(m|min)$/, [0, 3, 7]], [/^sus2$/, [0, 2, 7]], [/^sus4?$/, [0, 5, 7]],
  [/^(add9|2)$/, [0, 2, 4, 7]], [/^m(add9|9)$/, [0, 2, 3, 7]], [/^6$/, [0, 4, 7, 9]], [/^m6$/, [0, 3, 7, 9]], [/^dim/, [0, 3, 6]], [/^(aug|\+)/, [0, 4, 8]], [/^m/, [0, 3, 7]],
];

/** Semitones above the root. Names I don't know count as major. */
export function tonesOf(name: string): number[] {
  const kind = name.replace(/^[A-G][#b]?/, '').replace(/\/.*$/, '');
  return TONES.find(([r]) => r.test(kind))?.[1] ?? [0, 4, 7];
}

/** Quality for backing tracks. */
export const isMinor = (name: string): boolean => /^[A-G][#b]?m(?!aj)/.test(name);
export const isPower = (name: string): boolean => /5$/.test(name);
