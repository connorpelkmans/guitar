import { describe, expect, it } from 'vitest';
import { AnalysisSession, type Command, type SessionEvent } from '../src/engine/session';
import { CHORDS } from '../src/engine/music';
import { calibrateSim, strum } from '../src/engine/sim/corpus';
import { makeGuitar, renderGuitar } from '../src/engine/sim/guitar';
import { Rng } from '../src/engine/rng';
import { estimateOffset, matchTaps } from '../src/engine/timing';

const SR = 48000;
const guitar = makeGuitar(1510);
const profile = calibrateSim('modal', guitar, SR);

/** Push audio through in worklet-sized blocks, starting at a clock that isn't zero. */
function run(x: Float32Array, commands: Command[], startFrame = 96_000, block = 512): SessionEvent[] {
  const s = new AnalysisSession(SR);
  for (const c of commands) s.command(c);
  const out: SessionEvent[] = [];
  for (let i = 0; i < x.length; i += block) out.push(...s.process(x.subarray(i, i + block), startFrame + i));
  return out;
}
const only = <T extends SessionEvent['type']>(e: SessionEvent[], type: T) => e.filter((x): x is Extract<SessionEvent, { type: T }> => x.type === type);

describe('live analysis session (synthetic audio)', () => {
  it('stays on the audio clock when the browser skips some audio, and ignores wobbling labels', () => {
    const x = renderGuitar(guitar, [{ time: 0.7, string: 1, fret: 3, duration: 0.8 }], { sampleRate: SR, seconds: 1.8, seed: 3 });
    const noteAt = (label: (i: number) => number, from = 0): number => {
      const s = new AnalysisSession(SR);
      s.command({ type: 'profile', profile });
      const out: SessionEvent[] = [];
      for (let i = 0; i < x.length; i += 256) if (i < 1536 || i >= from) out.push(...s.process(x.subarray(i, i + 256), label(i)));
      return only(out, 'note')[0].note.time;
    };
    const right = noteAt((i) => i);
    // 2048 samples never arrive.
    expect(noteAt((i) => i, 1536 + 2048)).toBeCloseTo(right, 2);
    // One label in a while is 128 too low.
    expect(noteAt((i) => (i % 10240 === 0 && i > 0 ? i - 128 : i))).toBeCloseTo(right, 4);
  });

  it('reports notes on the audio clock', () => {
    const x = renderGuitar(guitar, [{ time: 0.5, string: 1, fret: 3, duration: 0.8 }], { sampleRate: SR, seconds: 1.6, seed: 3 });
    const notes = only(run(x, [{ type: 'profile', profile }]), 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0].note.midi).toBe(48);
    expect(notes[0].note.time).toBeGreaterThan(2.49);
    expect(notes[0].note.time).toBeLessThan(2.53);
  });

  it('judges each strum once and names the muted string', () => {
    const rng = new Rng(5);
    const chord = CHORDS.C;
    const notes = [...strum({ chord }, 0.5, rng, { velocityDb: -2 }), ...strum({ chord, dead: [3] }, 2.5, rng, { velocityDb: -2 })];
    const x = renderGuitar(guitar, notes, { sampleRate: SR, seconds: 4.2, seed: 8 });
    const chords = only(run(x, [{ type: 'profile', profile }, { type: 'chord', frets: [...chord.frets] }]), 'chord');
    expect(chords.map((c) => c.reading.strings.filter((s) => s.state === 'dead').map((s) => s.string))).toEqual([[], [3]]);
    expect(chords[0].time).toBeCloseTo(2.5, 1);
  });

  it('tells a ringing pick from a choked one', () => {
    const x = renderGuitar(guitar, [
      { time: 0.5, string: 3, fret: 0, duration: 1 },
      { time: 2, string: 3, fret: 0, condition: 'dead' },
    ], { sampleRate: SR, seconds: 3, seed: 4 });
    const ring = only(run(x, []), 'ring');
    expect(ring).toHaveLength(2);
    expect(ring[0].dropDb).toBeLessThan(15);
    expect(ring[1].dropDb).toBeGreaterThan(15);
    expect(ring[0].earlyDropDb).toBeLessThan(8);
    expect(ring[1].earlyDropDb).toBeGreaterThan(13);
  });

  it('captures from the attack, with lead-in', () => {
    const x = renderGuitar(guitar, [{ time: 0.7, string: 2, fret: 2 }], { sampleRate: SR, seconds: 2.6, seed: 5 });
    const [cap] = only(run(x, [{ type: 'capture', id: 'a', seconds: 1.5, trigger: 'onset' }]), 'captured');
    expect(cap.samples.length).toBe(1.5 * SR);
    expect(cap.onset! / SR).toBeCloseTo(0.15, 2);
    expect(cap.startTime).toBeCloseTo(2.55, 1);
  });
});

describe('timing calibration', () => {
  it('takes the median and ignores a stray note', () => {
    const clicks = Array.from({ length: 12 }, (_, i) => 1 + i * 0.6);
    const taps = clicks.map((c, i) => c + 0.045 + (i % 3) * 0.004);
    taps[4] += 0.2;
    taps.push(3.3);
    const r = estimateOffset(clicks, taps);
    expect(r.offsetMs).toBeCloseTo(49, 0);
    expect(r.steady).toBe(true);
  });
  it('does not pretend with too few taps', () => {
    expect(estimateOffset([1, 2, 3, 4, 5, 6], [1.05, 2.05]).steady).toBe(false);
    expect(matchTaps([1], [2])).toEqual([]);
  });
});
