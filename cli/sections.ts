import { benchChords, benchNotes, benchSilenceAndRepeats, benchWeak, type Section } from '../src/engine/sim/bench';
import { HELD_OUT_FIRST_GUITAR as H } from '../src/engine/sim/corpus';

const now = (): number => performance.now();

const SECTIONS: Record<string, (quick: boolean) => Section> = {
  'notes-modal': (q) => benchNotes('modal', H, q ? 2 : 8, false),
  'notes-waveguide': (q) => benchNotes('waveguide', H, q ? 2 : 8, false),
  'notes-other': (q) => benchSilenceAndRepeats(H, q ? 3 : 10),
  'notes-ringing': (q) => benchNotes('modal', H + 50, q ? 2 : 6, true),
  'chords-modal': (q) => benchChords('modal', H, q ? 3 : 12, false, now),
  'chords-waveguide': (q) => benchChords('waveguide', H, q ? 3 : 12, false, now),
  'chords-uncalibrated': (q) => benchChords('modal', H, q ? 2 : 6, true, now),
  'chords-weak': (q) => benchWeak(H, q ? 2 : 6),
};

export const SECTION_IDS = Object.keys(SECTIONS);

export function runSection(id: string, quick: boolean): Section {
  const run = SECTIONS[id];
  if (!run) throw new Error(`Unknown section ${id}. Known: ${SECTION_IDS.join(', ')}`);
  return run(quick);
}
