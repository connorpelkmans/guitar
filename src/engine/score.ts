/** Scores a recorded, labelled take. The same function runs in the Test Lab and in the CLI. */
import { analyzeChord } from './chord';
import { findOnsets, measureNoiseFloor } from './calibrate';
import type { ExpectedNote, JudgedNote, NoteDetail, TechniqueReading } from './judge';
import { STRINGS, fretMidi, noteName } from './music';
import type { LabelNote, TakeLabel } from './labels';
import { trackNotes } from './notes';
import { genericProfile } from './profile';
import { RingBuffer } from './ring';
import { AnalysisSession } from './session';

export type Verdict = 'correct' | 'wrong' | 'uncertain' | 'missed';

export interface Check {
  /** What kind of question this answers; results are added up per kind. */
  kind: string;
  what: string;
  expected: string;
  heard: string;
  verdict: Verdict;
}

export interface TakeScore {
  id: string;
  prompt: string;
  source: TakeLabel['source'];
  checks: Check[];
}

/** Wider than in the game: this measures the detector, not the player's timing. */
const SCORE_WINDOW = { hitWindow: 0.18, reach: 0.3 };

export function scoreTake(label: TakeLabel, samples: Float32Array, sampleRate: number): TakeScore {
  const profile = label.profile ?? genericProfile(sampleRate);
  const noise = label.profile?.noiseFloorDb ?? Math.min(-50, measureNoiseFloor(samples.subarray(0, Math.round(sampleRate * 0.4)), sampleRate));
  const out: TakeScore = { id: label.id, prompt: label.prompt, source: label.source, checks: [] };
  const e = label.expect;
  if (e.kind === 'silence') {
    const events = trackNotes(samples, sampleRate, (c) => new RingBuffer(c), { noiseFloorDb: noise });
    out.checks.push({ kind: 'silence', what: 'silence', expected: 'no notes', heard: `${events.length} notes`, verdict: events.length === 0 ? 'correct' : 'wrong' });
    return out;
  }
  if (e.kind === 'chord') {
    const onset = findOnsets(samples, sampleRate, noise)[0];
    if (!onset) {
      out.checks.push({ kind: 'strum', what: e.chord, expected: 'a strum', heard: 'nothing', verdict: 'missed' });
      return out;
    }
    const r = analyzeChord(samples, onset.sample, sampleRate, { frets: e.frets }, profile);
    for (const s of r.strings) {
      const want = e.dead.includes(s.string) ? 'dead' : e.weak?.includes(s.string) ? 'weak' : 'ringing';
      const same = s.state === want || (want !== 'ringing' && (s.state === 'weak' || s.state === 'dead'));
      out.checks.push({
        kind: want === 'ringing' ? 'ringing string in a chord' : `${want === 'dead' ? 'muted' : 'weak'} string in a chord`,
        what: `${e.chord} ${STRINGS[s.string].name} string`,
        expected: want,
        heard: r.status === 'heard' ? s.state : `${s.state} (${r.status})`,
        verdict: s.state === 'uncertain' ? 'uncertain' : same ? 'correct' : 'wrong',
      });
    }
    return out;
  }
  if (e.notes.every((n) => n.time !== null)) return scoreTimed(out, e.notes, label, samples, sampleRate);

  const events = trackNotes(samples, sampleRate, (c) => new RingBuffer(c), { noiseFloorDb: noise });
  e.notes.forEach((n, i) => {
    const midi = fretMidi(n.string, n.fret);
    const ev = events[i];
    out.checks.push({
      kind: 'note',
      what: `${STRINGS[n.string].name} string fret ${n.fret}`,
      expected: noteName(midi),
      heard: ev ? (ev.kind === 'note' ? noteName(ev.midi) : 'unclear') : 'nothing',
      verdict: !ev ? 'missed' : ev.kind === 'unpitched' ? 'uncertain' : ev.midi === midi ? 'correct' : 'wrong',
    });
  });
  return out;
}

const VERDICTS: Record<JudgedNote['verdict'], Verdict> = { hit: 'correct', early: 'correct', late: 'correct', wrong: 'wrong', miss: 'missed', uncertain: 'uncertain' };
const NAMES: Record<TechniqueReading['name'], string> = { 'palm-mute': 'palm mute', 'dead-note': 'dead note', 'hammer-on': 'hammer-on', 'pull-off': 'pull-off', slide: 'slide', bend: 'bend', vibrato: 'vibrato' };

/** Which check a labelled note asks for, if any. */
function techniqueOf(n: LabelNote): TechniqueReading['name'] | null {
  if (n.how === 'hammer') return 'hammer-on';
  if (n.how === 'pull') return 'pull-off';
  if (n.how === 'slide') return 'slide';
  return n.palmMute ? 'palm-mute' : n.dead ? 'dead-note' : n.bend ? 'bend' : n.vibrato ? 'vibrato' : null;
}

/** Notes played to clicks go through the live judge, exactly as in a song. */
function scoreTimed(out: TakeScore, notes: readonly LabelNote[], label: TakeLabel, samples: Float32Array, sampleRate: number): TakeScore {
  const session = new AnalysisSession(sampleRate);
  if (label.profile) session.command({ type: 'profile', profile: label.profile });
  session.command({ type: 'judge-start', run: 1, options: SCORE_WINDOW });
  const expected: ExpectedNote[] = notes.map((n, id) => ({
    id, time: n.time!, duration: n.duration ?? 0.5, string: n.string, fret: n.fret, how: n.how ?? 'pluck', fromFret: n.fromFret ?? null,
    palmMute: !!n.palmMute, dead: !!n.dead, bend: n.bend ?? null, vibrato: !!n.vibrato,
  }));
  session.command({ type: 'judge-add', notes: expected });
  const judged = new Map<number, JudgedNote>();
  const readings = new Map<number, NoteDetail['techniques']>();
  // A little silence at the end lets the last note's checks finish.
  const padded = new Float32Array(samples.length + Math.round(sampleRate * 0.6));
  padded.set(samples);
  for (let i = 0; i < padded.length; i += 512) {
    for (const ev of session.process(padded.subarray(i, i + 512))) {
      if (ev.type === 'judged') judged.set(ev.note.id, ev.note);
      else if (ev.type === 'detail') readings.set(ev.detail.id, [...(readings.get(ev.detail.id) ?? []), ...ev.detail.techniques]);
    }
  }
  notes.forEach((n, id) => {
    const midi = fretMidi(n.string, n.fret);
    const j = judged.get(id);
    const together = notes.filter((m) => Math.abs(m.time! - n.time!) < 1e-3).length;
    const what = `${STRINGS[n.string].name} string fret ${n.fret}`;
    out.checks.push({
      kind: n.dead ? 'dead note noticed' : together === 1 ? 'note' : together === 2 ? 'note of a pair' : 'note of a chord in time',
      what, expected: n.dead ? 'a click' : noteName(midi),
      heard: !j || j.verdict === 'miss' ? 'nothing' : j.verdict === 'uncertain' ? 'unclear' : j.verdict === 'wrong' ? (j.midi === null ? 'another note' : noteName(j.midi)) : n.dead ? 'a click' : noteName(midi),
      verdict: VERDICTS[j?.verdict ?? 'miss'],
    });
    const name = techniqueOf(n);
    if (!name) return;
    const r = readings.get(id)?.find((t) => t.name === name);
    const value = r?.value == null ? '' : name === 'bend' ? ` (${r.value >= 0 ? '+' : ''}${r.value.toFixed(0)} cents)` : name === 'vibrato' ? ` (${r.value.toFixed(0)} cents)` : '';
    out.checks.push({
      kind: n.plain ? `${NAMES[name]} left out on purpose` : NAMES[name],
      what: `${what}, ${NAMES[name]}`,
      expected: n.plain ? 'not there' : 'there',
      heard: !r || r.verdict === 'uncertain' ? 'uncertain' : (r.verdict === 'ok' ? 'there' : 'not there') + value,
      verdict: !r || r.verdict === 'uncertain' ? 'uncertain' : (r.verdict === 'ok') === !n.plain ? 'correct' : 'wrong',
    });
  });
  return out;
}

export interface KindSummary {
  kind: string;
  total: number;
  correct: number;
  wrong: number;
  missed: number;
  uncertain: number;
}

/** Results per kind of question, in the order they first appear. */
export function summarise(results: readonly TakeScore[]): KindSummary[] {
  const kinds = new Map<string, KindSummary>();
  for (const c of results.flatMap((r) => r.checks)) {
    const k = kinds.get(c.kind) ?? { kind: c.kind, total: 0, correct: 0, wrong: 0, missed: 0, uncertain: 0 };
    k.total++;
    k[c.verdict]++;
    kinds.set(c.kind, k);
  }
  return [...kinds.values()];
}
