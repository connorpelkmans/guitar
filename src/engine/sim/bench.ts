/** Accuracy measurements on SYNTHETIC audio. Used by the tests and by `npm run bench`. */
import { analyzeChord } from '../chord';
import { CHORDS, chordStrings, fretMidi } from '../music';
import { trackNotes, type NoteEvent } from '../notes';
import { genericProfile } from '../profile';
import { RingBuffer } from '../ring';
import { Rng } from '../rng';
import { calibrateSim, chordTakes, noteTake, render, strum, type Engine } from './corpus';
import { addNoiseBed, makeGuitar, type SimNote } from './guitar';

export const BENCH_RATE = 48000;

export interface Metric {
  name: string;
  value: number;
  unit: '%' | 'ms' | 'cents' | 'count';
  /** Target and direction, when there is one. */
  target?: { op: '>=' | '<=' | '<'; value: number };
  n?: number;
}

export interface Section {
  id: string;
  title: string;
  metrics: Metric[];
  notes?: string;
}

export const pct = (a: number, b: number): number => (b === 0 ? 0 : (100 * a) / b);

export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

const track = (x: Float32Array, rate: number): NoteEvent[] => trackNotes(x, rate, (c) => new RingBuffer(c), { noiseFloorDb: -66 });

export interface NoteScore {
  total: number;
  correct: number;
  wrong: number;
  missed: number;
  uncertain: number;
  extra: number;
  delays: number[];
  timing: number[];
}

/** Match detected notes to played ones by time (within 50 ms) and compare pitch. */
export function scoreNotes(played: readonly SimNote[], heard: readonly NoteEvent[]): NoteScore {
  const s: NoteScore = { total: played.length, correct: 0, wrong: 0, missed: 0, uncertain: 0, extra: 0, delays: [], timing: [] };
  const used = new Set<number>();
  for (const n of played) {
    const i = heard.findIndex((e, k) => !used.has(k) && Math.abs(e.time - n.time) < 0.05);
    if (i < 0) {
      s.missed++;
      continue;
    }
    used.add(i);
    const e = heard[i];
    if (e.kind === 'unpitched') s.uncertain++;
    else if (e.midi === fretMidi(n.string, n.fret)) {
      s.correct++;
      s.delays.push(e.analysisDelay * 1000);
      s.timing.push((e.time - n.time) * 1000);
    } else s.wrong++;
  }
  s.extra = heard.length - used.size;
  return s;
}

function mergeScores(list: NoteScore[]): NoteScore {
  return list.reduce((a, b) => ({
    total: a.total + b.total,
    correct: a.correct + b.correct,
    wrong: a.wrong + b.wrong,
    missed: a.missed + b.missed,
    uncertain: a.uncertain + b.uncertain,
    extra: a.extra + b.extra,
    delays: [...a.delays, ...b.delays],
    timing: [...a.timing, ...b.timing],
  }));
}

function noteMetrics(s: NoteScore, target?: number): Metric[] {
  return [
    { name: 'Correct pitch and onset', value: pct(s.correct, s.total), unit: '%', n: s.total, target: target ? { op: '>=', value: target } : undefined },
    { name: 'Wrong pitch', value: pct(s.wrong, s.total), unit: '%' },
    { name: 'Missed', value: pct(s.missed, s.total), unit: '%' },
    { name: 'Uncertain (heard, pitch unclear)', value: pct(s.uncertain, s.total), unit: '%' },
    { name: 'False triggers per 100 notes', value: pct(s.extra, s.total), unit: 'count' },
    { name: 'Analysis delay, median', value: quantile(s.delays, 0.5), unit: 'ms' },
    { name: 'Analysis delay, 95th percentile', value: quantile(s.delays, 0.95), unit: 'ms' },
    { name: 'Onset time error, 95th percentile', value: quantile(s.timing.map(Math.abs), 0.95), unit: 'ms' },
  ];
}

export function benchNotes(engine: Engine, first: number, guitars: number, ring: boolean, rate = BENCH_RATE): Section {
  const scores: NoteScore[] = [];
  for (let g = first; g < first + guitars; g++) {
    const t = noteTake(engine, g, rate, { ring });
    scores.push(scoreNotes(t.notes, track(t.samples, rate)));
  }
  return {
    id: `notes-${engine}${ring ? '-ringing' : ''}`,
    title: ring
      ? `Unknown notes over six ringing strings (${engine} guitar): stress test`
      : `Single notes, every string, frets 0-12 (${engine} guitar)`,
    metrics: noteMetrics(mergeScores(scores), ring ? undefined : 98),
  };
}

export function benchSilenceAndRepeats(first: number, guitars: number, rate = BENCH_RATE): Section {
  let falseNotes = 0;
  let seconds = 0;
  const repeats: NoteScore[] = [];
  let wrongCaught = 0;
  let wrongTotal = 0;
  for (let g = first; g < first + guitars; g++) {
    const guitar = makeGuitar(g);
    const rng = new Rng(g * 53);
    const quiet = new Float32Array(rate * 10);
    addNoiseBed(quiet, guitar, rate, rng);
    falseNotes += trackNotes(quiet, rate, (c) => new RingBuffer(c), { noiseFloorDb: Math.max(guitar.hissDb, guitar.humDb) + 2 }).length;
    seconds += 10;
    for (let s = 0; s < 6; s++) {
      const fret = rng.int(0, 7);
      const notes: SimNote[] = Array.from({ length: 6 }, (_, i) => ({ time: 0.2 + i * 0.22, string: s, fret, velocityDb: rng.range(-5, 2) }));
      repeats.push(scoreNotes(notes, track(render('modal', guitar, notes, rate, 1.9, g * 10 + s), rate)));
    }
    // Wrong notes: the player is asked for one fret and plays a near miss.
    for (let k = 0; k < 6; k++) {
      const string = k;
      const asked = rng.int(1, 11);
      const played = asked + rng.pick([-1, 1]);
      const x = render('modal', guitar, [{ time: 0.2, string, fret: played, velocityDb: rng.range(-6, 2) }], rate, 0.7, g * 99 + k);
      const e = track(x, rate)[0];
      wrongTotal++;
      if (e && e.kind === 'note' && e.midi !== fretMidi(string, asked)) wrongCaught++;
    }
  }
  const r = mergeScores(repeats);
  return {
    id: 'notes-other',
    title: 'Silence, repeated notes, wrong notes (modal guitar)',
    metrics: [
      { name: 'False notes per minute of silence', value: (falseNotes / seconds) * 60, unit: 'count', target: { op: '<=', value: 1 } },
      { name: 'Repeated notes each heard once', value: pct(r.correct, r.total), unit: '%', n: r.total, target: { op: '>=', value: 98 } },
      { name: 'One-fret mistakes recognised', value: pct(wrongCaught, wrongTotal), unit: '%', n: wrongTotal, target: { op: '>=', value: 98 } },
    ],
  };
}

export interface ChordScore {
  clean: number;
  cleanFalseAlarm: number;
  cleanUncertain: number;
  dead: number;
  deadCaught: number;
  deadUncertain: number;
  deadMissed: number;
  othersJudged: number;
  othersBlamed: number;
  missedBy: Record<string, number>;
  computeMs: number;
}

export function scoreChords(engine: Engine, first: number, guitars: number, cleanPer: number, rate: number, generic: boolean, now: () => number): ChordScore {
  const s: ChordScore = {
    clean: 0, cleanFalseAlarm: 0, cleanUncertain: 0, dead: 0, deadCaught: 0, deadUncertain: 0, deadMissed: 0,
    othersJudged: 0, othersBlamed: 0, missedBy: {}, computeMs: 0,
  };
  let count = 0;
  const wide = genericProfile(rate);
  for (const t of chordTakes(engine, first, guitars, rate, cleanPer)) {
    const t0 = now();
    const r = analyzeChord(t.samples, t.onset, rate, CHORDS[t.chordId], generic ? wide : t.profile);
    s.computeMs += now() - t0;
    count++;
    const bad = (st: string): boolean => st === 'dead' || st === 'weak';
    if (t.dead === null) {
      s.clean++;
      if (r.strings.some((x) => bad(x.state))) s.cleanFalseAlarm++;
      if (r.strings.some((x) => x.state === 'uncertain')) s.cleanUncertain++;
      continue;
    }
    s.dead++;
    const target = r.strings.find((x) => x.string === t.dead)!;
    if (bad(target.state)) s.deadCaught++;
    else {
      if (target.state === 'uncertain') s.deadUncertain++;
      else s.deadMissed++;
      const key = `${t.chordId} string ${6 - t.dead}`;
      s.missedBy[key] = (s.missedBy[key] ?? 0) + 1;
    }
    for (const o of r.strings) {
      if (o.string === t.dead) continue;
      s.othersJudged++;
      if (bad(o.state)) s.othersBlamed++;
    }
  }
  s.computeMs /= Math.max(1, count);
  return s;
}

export function benchChords(engine: Engine, first: number, guitars: number, generic: boolean, now: () => number, rate = BENCH_RATE, cleanPer = 4): Section {
  const s = scoreChords(engine, first, guitars, cleanPer, rate, generic, now);
  const hard = Object.entries(s.missedBy).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return {
    id: `chords-${engine}${generic ? '-uncalibrated' : ''}`,
    title: `Five chords, clean and with each string muted (${engine} guitar${generic ? ', NOT calibrated' : ''})`,
    metrics: [
      { name: 'Muted string caught', value: pct(s.deadCaught, s.dead), unit: '%', n: s.dead, target: generic ? undefined : { op: '>=', value: 90 } },
      { name: 'Muted string "uncertain" (app asks to pick strings one by one)', value: pct(s.deadUncertain, s.dead), unit: '%' },
      { name: 'Muted string wrongly called ringing', value: pct(s.deadMissed, s.dead), unit: '%' },
      { name: 'False alarm on a clean chord', value: pct(s.cleanFalseAlarm, s.clean), unit: '%', n: s.clean, target: generic ? undefined : { op: '<', value: 5 } },
      { name: 'Clean chord with at least one "uncertain"', value: pct(s.cleanUncertain, s.clean), unit: '%' },
      { name: 'Healthy string blamed when another is muted', value: pct(s.othersBlamed, s.othersJudged), unit: '%' },
      { name: 'Compute time per strum', value: s.computeMs, unit: 'ms' },
    ],
    notes: hard.length ? `Hardest: ${hard.map(([k, v]) => `${k} (${v})`).join(', ')}.` : undefined,
  };
}

export function benchWeak(first: number, guitars: number, rate = BENCH_RATE): Section {
  let n = 0;
  let flagged = 0;
  let uncertain = 0;
  let extras = 0;
  let extraTotal = 0;
  for (let g = first; g < first + guitars; g++) {
    const guitar = makeGuitar(g);
    const profile = calibrateSim('modal', guitar, rate);
    const rng = new Rng(g * 17);
    for (const id of ['Em', 'Am', 'C', 'G', 'D']) {
      for (const s of chordStrings(CHORDS[id])) {
        const x = render('modal', guitar, strum({ chord: CHORDS[id], weak: [s] }, 0.05, rng), rate, 1.1, g * 1000 + s);
        const r = analyzeChord(x, Math.round(0.05 * rate), rate, CHORDS[id], profile).strings.find((q) => q.string === s)!;
        n++;
        if (r.state === 'weak' || r.state === 'dead') flagged++;
        else if (r.state === 'uncertain') uncertain++;
      }
    }
    for (const id of ['Am', 'C', 'D']) {
      const x = render('modal', guitar, strum({ chord: CHORDS[id], extra: [0] }, 0.05, rng), rate, 1.1, g * 2000);
      extraTotal++;
      if (analyzeChord(x, Math.round(0.05 * rate), rate, CHORDS[id], profile).extras.length > 0) extras++;
    }
  }
  return {
    id: 'chords-weak',
    title: 'Weak strings (17 dB down) and a stray low E (modal guitar)',
    metrics: [
      { name: 'Weak string flagged as weak or dead', value: pct(flagged, n), unit: '%', n },
      { name: 'Weak string "uncertain"', value: pct(uncertain, n), unit: '%' },
      { name: 'Stray open low E noticed (Am, C, D)', value: pct(extras, extraTotal), unit: '%', n: extraTotal },
    ],
  };
}

export function meets(m: Metric): boolean | null {
  if (!m.target) return null;
  if (m.target.op === '>=') return m.value >= m.target.value;
  if (m.target.op === '<=') return m.value <= m.target.value;
  return m.value < m.target.value;
}
