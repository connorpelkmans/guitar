/** Random but playable passages for each playing situation, for measuring the judge (SYNTHETIC). */
import { CHART_FORMAT, CHART_VERSION, timeline, type Chart, type ChartNote, type TimedNote } from '../chart';
import { CHORDS, chordStrings } from '../music';
import { Rng } from '../rng';

export type PatternKind = 'arpeggio' | 'pinch' | 'power' | 'melody' | 'palm' | 'hammer' | 'pull' | 'slide' | 'bend' | 'vibrato' | 'dead' | 'strum';

/** A short chart of one kind. `index` picks tempo, chord and position. */
export function pattern(kind: PatternKind, seed: number, tuning?: number[]): TimedNote[] {
  const rng = new Rng(seed * 409 + kind.length * 7919 + kind.charCodeAt(0));
  const bars: ChartNote[][] = [];
  const tab = (engineString: number): number => 6 - engineString;
  let bpm = rng.range(80, 120);
  if (kind === 'arpeggio' || kind === 'pinch') {
    bpm = rng.range(66, 104);
    for (let b = 0; b < 3; b++) {
      const chord = CHORDS[rng.pick(['Em', 'Am', 'C', 'G', 'D'])];
      const strings = chordStrings(chord);
      const bass = strings[0];
      const alt = strings[1];
      const treble = strings.slice(-3);
      const notes: ChartNote[] = [];
      const push = (at: number, s: number, voice: 'bass' | 'melody'): void => void notes.push({ at, len: 0.5, string: tab(s), fret: chord.frets[s]!, voice, letRing: true });
      if (kind === 'arpeggio') {
        const order = rng.pick([[0, 1, 2, 1, 2, 1, 0], [0, 1, 2, 1, 0, 1, 2], [2, 1, 0, 1, 2, 1, 0]]);
        push(0, bass, 'bass');
        order.forEach((k, i) => push((i + 1) * 0.5, treble[k], 'melody'));
      } else {
        for (let i = 0; i < 4; i++) {
          push(i, i % 2 ? alt : bass, 'bass');
          push(i, rng.pick(treble.filter((t) => t !== alt)), 'melody');
        }
      }
      bars.push(notes);
    }
  } else if (kind === 'strum') {
    for (let b = 0; b < 3; b++) {
      const chord = CHORDS[rng.pick(['Em', 'Am', 'C', 'G', 'D'])];
      bars.push([0, 1, 2, 3].flatMap((at) => chordStrings(chord).map((s) => ({ at, len: 1, string: tab(s), fret: chord.frets[s]!, pick: 'down' as const }))));
    }
  } else if (kind === 'power') {
    for (let b = 0; b < 3; b++) {
      const notes: ChartNote[] = [];
      for (let i = 0; i < 4; i++) {
        const root = rng.int(0, 2);
        const f = rng.int(1, 8);
        const three = root < 2 && rng.next() < 0.5;
        notes.push({ at: i, len: 1, string: tab(root), fret: f }, { at: i, len: 1, string: tab(root + 1), fret: f + 2 });
        if (three) notes.push({ at: i, len: 1, string: tab(root + 2), fret: f + 2 });
      }
      bars.push(notes);
    }
  } else if (kind === 'melody' || kind === 'palm' || kind === 'dead') {
    const base = rng.int(0, 7);
    const eighth = kind === 'palm' ? rng.pick([0.5, 0.25]) : 0.5;
    if (eighth === 0.25) bpm = rng.range(76, 100);
    for (let b = 0; b < 3; b++) {
      const notes: ChartNote[] = [];
      for (let at = 0; at < 4; at += eighth) {
        const s = kind === 'palm' ? rng.int(0, 2) : rng.int(0, 5);
        const flag = kind === 'palm' ? rng.next() < 0.6 : kind === 'dead' ? rng.next() < 0.4 : false;
        const fret = kind === 'palm' && rng.next() < 0.5 ? 0 : base + rng.int(0, 3);
        notes.push({ at, len: eighth, string: tab(s), fret, ...(flag ? (kind === 'palm' ? { palmMute: true } : { dead: true }) : {}) });
      }
      bars.push(notes);
    }
  } else {
    for (let b = 0; b < 3; b++) {
      const notes: ChartNote[] = [];
      for (let i = 0; i < 2; i++) {
        const s = rng.int(kind === 'bend' ? 2 : 0, 5);
        const f = rng.int(kind === 'bend' ? 5 : 2, 9);
        // The first note of a slur is sometimes held: by then it has faded.
        const hold = kind === 'hammer' || kind === 'pull' ? rng.pick([0.25, 0.5, 1]) : 0.5;
        if (kind === 'hammer') notes.push({ at: i * 2, len: hold, string: tab(s), fret: f }, { at: i * 2 + hold, len: 1, string: tab(s), fret: f + rng.int(1, 3), hammerOn: true });
        if (kind === 'pull') {
          const d = rng.int(1, 3);
          notes.push({ at: i * 2, len: hold, string: tab(s), fret: f + d }, { at: i * 2 + hold, len: 1, string: tab(s), fret: f, pullOff: true });
        }
        if (kind === 'slide') notes.push({ at: i * 2, len: 0.5, string: tab(s), fret: f }, { at: i * 2 + 0.5, len: 1, string: tab(s), fret: f + rng.pick([2, 3, 4, -1, -2]), slide: true });
        if (kind === 'bend') notes.push({ at: i * 2, len: 1.5, string: tab(s), fret: f, bend: rng.pick([1, 2, 2]) });
        if (kind === 'vibrato') notes.push({ at: i * 2, len: 1.9, string: tab(s), fret: f, vibrato: true });
      }
      bars.push(notes);
    }
  }
  const chart: Chart = {
    format: CHART_FORMAT, version: CHART_VERSION, id: `${kind}-${seed}`, title: kind, path: 'riffs', kind: 'riff', level: 1, composer: 'generated', rights: 'generated',
    bpm: Math.round(bpm), meter: [4, 4], bars: bars.map((notes) => ({ notes })), ...(tuning ? { tuning } : {}),
  };
  return timeline(chart).notes;
}
