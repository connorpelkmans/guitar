import { benchChords, benchNotes, benchSilenceAndRepeats, benchWeak, type Section } from '../src/engine/sim/bench';
import { benchArpeggio, benchBends, benchLines, benchPinch, benchTechniques, benchTunings } from '../src/engine/sim/bench-playing';
import { HELD_OUT_FIRST_GUITAR as H } from '../src/engine/sim/corpus';
import { benchRecordings } from './recordings';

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
  'play-arpeggio-modal': (q) => benchArpeggio('modal', H, q ? 2 : 10),
  'play-arpeggio-waveguide': (q) => benchArpeggio('waveguide', H, q ? 2 : 10),
  'play-pinch-modal': (q) => benchPinch('modal', H, q ? 2 : 12),
  'play-pinch-waveguide': (q) => benchPinch('waveguide', H, q ? 2 : 12),
  'play-lines-modal': (q) => benchLines('modal', H, q ? 2 : 8),
  'play-lines-waveguide': (q) => benchLines('waveguide', H, q ? 2 : 8),
  'play-mutes': (q) => benchTechniques(['palm-mute', 'dead-note'], H, q ? 2 : 8),
  'play-slurs': (q) => benchTechniques(['hammer-on', 'pull-off'], H, q ? 3 : 12),
  'play-slides': (q) => benchTechniques(['slide', 'vibrato'], H, q ? 3 : 12),
  'play-bends': (q) => benchBends(H, q ? 3 : 10),
  'play-tunings-modal': (q) => benchTunings('modal', H, q ? 1 : 3),
  'play-tunings-waveguide': (q) => benchTunings('waveguide', H, q ? 1 : 3),
  recordings: (q) => benchRecordings(H, q ? 4 : 16),
};

export const SECTION_IDS = Object.keys(SECTIONS);

export function runSection(id: string, quick: boolean): Section {
  const run = SECTIONS[id];
  if (!run) throw new Error(`Unknown section ${id}. Known: ${SECTION_IDS.join(', ')}`);
  return run(quick);
}
