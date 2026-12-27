/** Scores a recorded, labelled take. The same function runs in the Test Lab and in the CLI. */
import { analyzeChord } from './chord';
import { findOnsets, measureNoiseFloor } from './calibrate';
import { STRINGS, fretMidi, noteName } from './music';
import type { TakeLabel } from './labels';
import { trackNotes } from './notes';
import { genericProfile } from './profile';
import { RingBuffer } from './ring';

export type Verdict = 'correct' | 'wrong' | 'uncertain' | 'missed';

export interface TakeScore {
  id: string;
  prompt: string;
  source: TakeLabel['source'];
  checks: { what: string; expected: string; heard: string; verdict: Verdict }[];
}

export function scoreTake(label: TakeLabel, samples: Float32Array, sampleRate: number): TakeScore {
  const profile = label.profile ?? genericProfile(sampleRate);
  const noise = label.profile?.noiseFloorDb ?? Math.min(-50, measureNoiseFloor(samples.subarray(0, Math.round(sampleRate * 0.4)), sampleRate));
  const out: TakeScore = { id: label.id, prompt: label.prompt, source: label.source, checks: [] };
  const e = label.expect;
  if (e.kind === 'silence') {
    const events = trackNotes(samples, sampleRate, (c) => new RingBuffer(c), { noiseFloorDb: noise });
    out.checks.push({ what: 'silence', expected: 'no notes', heard: `${events.length} notes`, verdict: events.length === 0 ? 'correct' : 'wrong' });
    return out;
  }
  if (e.kind === 'chord') {
    const onset = findOnsets(samples, sampleRate, noise)[0];
    if (!onset) {
      out.checks.push({ what: e.chord, expected: 'a strum', heard: 'nothing', verdict: 'missed' });
      return out;
    }
    const r = analyzeChord(samples, onset.sample, sampleRate, { frets: e.frets }, profile);
    for (const s of r.strings) {
      const want = e.dead.includes(s.string) ? 'dead' : e.weak?.includes(s.string) ? 'weak' : 'ringing';
      const same = s.state === want || (want !== 'ringing' && (s.state === 'weak' || s.state === 'dead'));
      out.checks.push({
        what: `${e.chord} ${STRINGS[s.string].name} string`,
        expected: want,
        heard: r.status === 'heard' ? s.state : `${s.state} (${r.status})`,
        verdict: s.state === 'uncertain' ? 'uncertain' : same ? 'correct' : 'wrong',
      });
    }
    return out;
  }
  const events = trackNotes(samples, sampleRate, (c) => new RingBuffer(c), { noiseFloorDb: noise });
  let next = 0;
  for (const n of e.notes) {
    const midi = fretMidi(n.string, n.fret);
    const timed = n.time !== null;
    const i = events.findIndex((ev, k) => k >= next && (!timed || Math.abs(ev.time - n.time!) < 0.25));
    const ev = i >= 0 ? events[i] : undefined;
    if (ev) next = i + 1;
    out.checks.push({
      what: `${STRINGS[n.string].name} string fret ${n.fret}`,
      expected: noteName(midi),
      heard: ev ? (ev.kind === 'note' ? noteName(ev.midi) : 'unclear') : 'nothing',
      verdict: !ev ? 'missed' : ev.kind === 'unpitched' ? 'uncertain' : ev.midi === midi ? 'correct' : 'wrong',
    });
  }
  return out;
}
