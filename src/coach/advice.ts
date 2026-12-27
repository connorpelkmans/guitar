/**
 * Things to try when a string doesn't ring. The pickup can't see fingers, so these are suggestions
 * based on the chord shape, never statements about what went wrong.
 */
import { STRINGS, type Chord } from '../engine/music';
import type { StringState } from '../engine/chord';

const FINGER = ['', 'index finger', 'middle finger', 'ring finger', 'little finger'];

export interface Tip {
  text: string;
}

function neighbours(chord: Chord, string: number): { string: number; finger: string }[] {
  return [string - 1, string + 1].flatMap((s) => {
    const f = chord.fingers[s];
    return f ? [{ string: s, finger: FINGER[f] }] : [];
  });
}

export function tipsFor(chord: Chord, string: number): Tip[] {
  const fret = chord.frets[string];
  const own = chord.fingers[string];
  const near = neighbours(chord, string);
  const tips: Tip[] = [];
  if (fret === 0) {
    for (const n of near) {
      tips.push({ text: `Check whether your ${n.finger} on the ${STRINGS[n.string].name} string is leaning on it. Stand that finger up on its tip.` });
    }
    if (string === 5) tips.push({ text: 'See if the base of your index finger touches the high E string. A little space under your palm helps.' });
    if (near.length === 0) tips.push({ text: 'Look for a stray fingertip resting on it. Nothing in this chord needs to touch it.' });
    tips.push({ text: 'Bring your thumb lower behind the neck, so your fingers curl more and clear the open strings.' });
  } else if (own) {
    const f = FINGER[own];
    tips.push({ text: `Slide your ${f} closer to the fret wire, just behind it.` });
    tips.push({ text: `Press a little harder with your ${f}, then ease off until it only just rings.` });
    for (const n of near) tips.push({ text: `Check whether your ${n.finger} is touching it too.` });
    tips.push({ text: `Come down on the very tip of your ${f}. A short fingernail makes that easier.` });
  }
  return tips;
}

export function headline(string: number, state: StringState | 'silent' | 'short' | 'wrong-note'): string {
  const name = STRINGS[string].name;
  switch (state) {
    case 'dead':
    case 'silent':
      return `Your ${name} string isn't ringing.`;
    case 'weak':
      return `Your ${name} string is quieter than the rest.`;
    case 'short':
      return `Your ${name} string stops too soon.`;
    case 'wrong-note':
      return `Your ${name} string gave a different note.`;
    case 'uncertain':
      return `I can't be sure about your ${name} string.`;
    case 'ringing':
      return `Your ${name} string rings.`;
  }
}
