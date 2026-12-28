/** Accuracy of the performance judge and the technique checks on SYNTHETIC playing. */
import { quantile } from '../fft';
import type { TechniqueName } from '../judge';
import type { TimedNote } from '../chart';
import { BENCH_RATE, pct, type Metric, type Section } from './bench';
import { calibrateSim, type Engine } from './corpus';
import { makeGuitar } from './guitar';
import { pattern, type PatternKind } from './patterns';
import { perform, type Flaws } from './performer';
import { playThrough } from './play';

interface Outcome {
  note: TimedNote;
  /** Notes starting together, this one included. */
  size: number;
  played: boolean;
  offBy: number;
  verdict: string;
  techniques: { name: TechniqueName; verdict: string; value: number | null }[];
  /** How far the played bend was from its target, cents. */
  bendTruth: number | null;
}

const RIGHT = ['hit', 'early', 'late'];

function outcomes(engine: Engine, kind: PatternKind, first: number, guitars: number, takes: number, flaws: Flaws = {}, rate = BENCH_RATE, tuning?: number[]): Outcome[] {
  const out: Outcome[] = [];
  for (let g = first; g < first + guitars; g++) {
    const guitar = makeGuitar(g);
    const profile = calibrateSim(engine, guitar, rate);
    for (let t = 0; t < takes; t++) {
      const seed = g * 100 + t;
      const notes = pattern(kind, seed, tuning);
      const fingers = kind === 'arpeggio' || kind === 'pinch' || (kind === 'melody' && t % 2 === 1);
      const p = perform(notes, seed, fingers ? 'finger' : 'pick', flaws);
      const r = playThrough(notes, p.notes, guitar, profile, rate, seed, { engine });
      for (const n of notes) {
        const truth = p.truth.find((x) => x.id === n.id)!;
        const bent = n.bend === null ? undefined : p.notes.find((x) => x.string === n.string && Math.abs(x.time - truth.time) < 1e-6);
        out.push({
          note: n, size: notes.filter((m) => Math.abs(m.time - n.time) < 1e-4).length, played: truth.played, offBy: truth.midiOffset,
          verdict: r.judged.get(n.id)?.verdict ?? 'miss', techniques: r.details.get(n.id)?.techniques ?? [],
          bendTruth: bent?.bend ? (bent.bend.semitones - n.bend!) * 100 : null,
        });
      }
    }
  }
  return out;
}

const share = (list: readonly Outcome[], test: (o: Outcome) => boolean): number => pct(list.filter(test).length, list.length);
const right = (o: Outcome): boolean => RIGHT.includes(o.verdict);

function noteMetrics(list: Outcome[], target?: Metric['target']): Metric[] {
  return [
    { name: 'notes recognised', value: share(list, right), unit: '%', target, n: list.length },
    { name: 'uncertain', value: share(list, (o) => o.verdict === 'uncertain'), unit: '%' },
    { name: 'missed', value: share(list, (o) => o.verdict === 'miss'), unit: '%' },
    { name: 'called wrong', value: share(list, (o) => o.verdict === 'wrong'), unit: '%' },
  ];
}

export function benchArpeggio(engine: Engine, first: number, guitars: number, takes = 4): Section {
  const clean = outcomes(engine, 'arpeggio', first, guitars, takes);
  const flawed = outcomes(engine, 'arpeggio', first, guitars, takes, { skip: 0.12, wrongFret: 0.12 });
  const skipped = flawed.filter((o) => !o.played);
  const wrong = flawed.filter((o) => o.played && o.offBy !== 0);
  return {
    id: `play-arpeggio-${engine}`, title: `Arpeggios over ringing strings (${engine})`,
    metrics: [
      ...noteMetrics(clean, { op: '>=', value: 95 }),
      { name: 'skipped notes noticed', value: share(skipped, (o) => o.verdict === 'miss' || o.verdict === 'wrong'), unit: '%', n: skipped.length },
      { name: 'wrong frets noticed', value: share(wrong, (o) => o.verdict === 'wrong' || o.verdict === 'miss'), unit: '%', n: wrong.length },
    ],
  };
}

export function benchPinch(engine: Engine, first: number, guitars: number, takes = 4): Section {
  const list = outcomes(engine, 'pinch', first, guitars, takes);
  const pairs = new Map<string, Outcome[]>();
  list.forEach((o, i) => {
    // Outcomes come in note order; both notes of a pinch follow each other.
    const key = String(Math.floor(i / 2));
    pairs.set(key, [...(pairs.get(key) ?? []), o]);
  });
  const all = [...pairs.values()];
  return {
    id: `play-pinch-${engine}`, title: `Pinches: two notes at once (${engine})`,
    metrics: [
      { name: 'both notes recognised', value: pct(all.filter((p) => p.every(right)).length, all.length), unit: '%', target: { op: '>=', value: 90 }, n: all.length },
      { name: 'at least one uncertain', value: pct(all.filter((p) => p.some((o) => o.verdict === 'uncertain')).length, all.length), unit: '%' },
      { name: 'at least one missed or called wrong', value: pct(all.filter((p) => p.some((o) => o.verdict === 'miss' || o.verdict === 'wrong')).length, all.length), unit: '%' },
    ],
  };
}

export function benchLines(engine: Engine, first: number, guitars: number, takes = 3): Section {
  const metrics: Metric[] = [];
  for (const [kind, name] of [['melody', 'melody notes'], ['power', 'power-chord notes'], ['strum', 'strummed-chord notes in time']] as const) {
    const list = outcomes(engine, kind, first, guitars, takes);
    metrics.push({ name: `${name} recognised`, value: share(list, right), unit: '%', n: list.length }, { name: `${name} uncertain`, value: share(list, (o) => o.verdict === 'uncertain'), unit: '%' });
  }
  return { id: `play-lines-${engine}`, title: `Melodies, power chords and strums in time (${engine})`, metrics };
}

/** Tunings a player may meet, string 1 to 6. The guitar was calibrated in standard tuning and then retuned. */
export const TUNINGS: [name: string, tuning: number[]][] = [
  ['Drop D', [64, 59, 55, 50, 45, 38]], ['DADGAD', [62, 57, 55, 50, 45, 38]], ['Open G', [62, 59, 55, 50, 43, 38]], ['half a step down', [63, 58, 54, 49, 44, 39]],
  ['a whole step down', [62, 57, 53, 48, 43, 38]], ['Drop C', [62, 57, 53, 48, 43, 36]], ['Drop B', [61, 56, 52, 47, 42, 35]], ['B to B', [59, 54, 50, 45, 40, 35]],
];

export function benchTunings(engine: Engine, first: number, guitars: number, takes = 2): Section {
  const metrics: Metric[] = [];
  for (const [name, tuning] of TUNINGS) {
    const clean = (['melody', 'power', 'arpeggio'] as const).flatMap((k) => outcomes(engine, k, first, guitars, takes, {}, BENCH_RATE, tuning));
    const wrong = (['melody', 'arpeggio'] as const).flatMap((k) => outcomes(engine, k, first, guitars, takes, { wrongFret: 0.25 }, BENCH_RATE, tuning)).filter((o) => o.offBy !== 0);
    metrics.push(
      { name: `${name}: notes recognised`, value: share(clean, right), unit: '%', n: clean.length, target: { op: '>=', value: 95 } },
      { name: `${name}: wrong frets noticed`, value: share(wrong, (o) => o.verdict === 'wrong' || o.verdict === 'miss'), unit: '%', n: wrong.length },
    );
  }
  return { id: `play-tunings-${engine}`, title: `Other tunings (${engine})`, metrics };
}

const TECHNIQUES: { kind: PatternKind; name: TechniqueName; label: string }[] = [
  { kind: 'palm', name: 'palm-mute', label: 'palm mutes' }, { kind: 'dead', name: 'dead-note', label: 'dead notes' }, { kind: 'hammer', name: 'hammer-on', label: 'hammer-ons' },
  { kind: 'pull', name: 'pull-off', label: 'pull-offs' }, { kind: 'slide', name: 'slide', label: 'slides' }, { kind: 'vibrato', name: 'vibrato', label: 'vibrato' },
];

export function benchTechniques(names: readonly TechniqueName[], first: number, guitars: number, takes = 6): Section {
  const metrics: Metric[] = [];
  for (const t of TECHNIQUES.filter((x) => names.includes(x.name))) {
    const pick = (list: Outcome[]): string[] => list.flatMap((o) => o.techniques.filter((x) => x.name === t.name).map((x) => x.verdict));
    const relevant = (o: Outcome): boolean => (t.name === 'palm-mute' ? o.note.palmMute : t.name === 'dead-note' ? o.note.dead : t.name === 'vibrato' ? o.note.vibrato : o.note.how !== 'pluck');
    const good = outcomes('modal', t.kind, first, guitars, takes);
    const all = good.filter(relevant);
    const v = pick(good);
    metrics.push(
      { name: `${t.label}: heard as such`, value: pct(v.filter((x) => x === 'ok').length, all.length), unit: '%', target: { op: '>=', value: 85 }, n: all.length },
      { name: `${t.label}: uncertain`, value: pct(all.length - v.filter((x) => x !== 'uncertain').length, all.length), unit: '%' },
      { name: `${t.label}: note itself credited`, value: share(all, right), unit: '%' },
    );
    if (t.name === 'slide') {
      // One fret is a single step in pitch, exactly like a hammer-on or pull-off, so those are left "uncertain" on purpose.
      const heardAs = (list: Outcome[], verdict: string): number => pct(list.filter((o) => o.techniques.some((x) => x.name === 'slide' && x.verdict === verdict)).length, list.length);
      const far = all.filter((o) => Math.abs(o.note.fret - o.note.fromFret!) >= 2);
      const near = all.filter((o) => Math.abs(o.note.fret - o.note.fromFret!) < 2);
      metrics.push(
        { name: 'slides over two frets or more: heard as such', value: heardAs(far, 'ok'), unit: '%', n: far.length },
        { name: 'slides over one fret: heard as such', value: heardAs(near, 'ok'), unit: '%', n: near.length },
        { name: 'slides over one fret: uncertain', value: heardAs(near, 'uncertain'), unit: '%', n: near.length },
        { name: 'slides over one fret: wrongly called missing', value: heardAs(near, 'off'), unit: '%', n: near.length },
      );
    }
    // The performer has no "badly deadened" version of a dead note.
    if (t.name === 'dead-note') continue;
    const bad = outcomes('modal', t.kind, first, guitars, takes, { plain: true });
    const allBad = bad.filter(relevant);
    const w = pick(bad);
    metrics.push({ name: `${t.label}: noticed when missing`, value: pct(w.filter((x) => x === 'off').length, allBad.length), unit: '%', target: { op: '>=', value: 85 }, n: allBad.length });
  }
  return { id: `play-${names[0]}`, title: `Techniques: ${TECHNIQUES.filter((x) => names.includes(x.name)).map((x) => x.label).join(', ')}`, metrics };
}

export function benchBends(first: number, guitars: number, takes = 6): Section {
  const list = [0, -90, 70].flatMap((bendCents) => outcomes('modal', 'bend', first, guitars, takes, { bendCents }));
  const read = list.flatMap((o) => o.techniques.filter((t) => t.name === 'bend' && t.value !== null).map((t) => Math.abs(t.value! - o.bendTruth!)));
  return {
    id: 'play-bends', title: 'Bends: pitch reached, against what was really played',
    metrics: [
      { name: 'within 20 cents of the truth', value: pct(read.filter((e) => e <= 20).length, list.length), unit: '%', target: { op: '>=', value: 95 }, n: list.length },
      { name: 'typical error', value: read.length ? quantile(read, 0.5) : NaN, unit: 'cents' },
      { name: 'error, 95th percentile', value: read.length ? quantile(read, 0.95) : NaN, unit: 'cents', target: { op: '<=', value: 20 } },
      { name: 'uncertain', value: pct(list.length - read.length, list.length), unit: '%' },
    ],
  };
}
