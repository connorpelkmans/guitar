import { describe, expect, it } from 'vitest';
import { Echo, midiBytes, velocityOf, type EchoMessage } from '../src/engine/echo';
import { fretMidi } from '../src/engine/music';
import { AnalysisSession } from '../src/engine/session';
import { render } from '../src/engine/sim/corpus';
import { makeGuitar, type SimNote } from '../src/engine/sim/guitar';
import { TEST_GUITAR } from './helpers';

const SR = 48000;
function echo(notes: SimNote[], seconds: number, shift = 0): (EchoMessage & { at: number })[] {
  const x = render('modal', makeGuitar(TEST_GUITAR), notes, SR, seconds, 3);
  const session = new AnalysisSession(SR);
  const logic = new Echo({ shift, minConfidence: 0.5 });
  const out: (EchoMessage & { at: number })[] = [];
  for (let i = 0; i + 128 <= x.length; i += 128) for (const e of session.process(x.subarray(i, i + 128), i)) for (const m of logic.handle(e)) out.push({ ...m, at: (i + 128) / SR });
  return out;
}

describe('Echo mode, SYNTHETIC audio', () => {
  const line: SimNote[] = [[0, 0], [1, 2], [2, 2], [3, 0], [4, 1], [5, 3]].map(([string, fret], i) => ({ time: 0.3 + i * 0.5, string, fret, duration: 0.42 }));
  it('answers every single note with the same note, once', () => {
    const on = echo(line, 3.8).filter((m) => m.type === 'on');
    expect(on.map((m) => m.midi)).toEqual(line.map((n) => fretMidi(n.string, n.fret)));
  });
  it('never leaves a note hanging: each one is stopped before the next, and when the string dies', () => {
    const all = echo(line, 5);
    let sounding: number | null = null;
    for (const m of all) {
      if (m.type === 'on') {
        expect(sounding).toBeNull();
        sounding = m.midi;
      } else {
        expect(m.midi).toBe(sounding);
        sounding = null;
      }
    }
    expect(sounding).toBeNull();
  });
  it('is slower on low E than on high E, as the screen says', () => {
    const lag = (string: number): number => {
      const m = echo([{ time: 0.3, string, fret: 0 }], 1)[0];
      return m.at - 0.3;
    };
    expect(lag(0)).toBeGreaterThan(lag(5));
    expect(lag(0)).toBeLessThan(0.15);
  });
  it('shifts by an octave', () => {
    expect(echo([{ time: 0.3, string: 3, fret: 0 }], 1, 12)[0].midi).toBe(fretMidi(3, 0) + 12);
  });
  it('makes valid MIDI', () => {
    expect(midiBytes({ type: 'on', midi: 64, velocity: 100, playedAt: 0 })).toEqual([0x90, 64, 100]);
    expect(midiBytes({ type: 'off', midi: 64 })).toEqual([0x80, 64, 0]);
    for (const db of [-120, -48, -20, 0, 20]) expect(velocityOf(db) >= 1 && velocityOf(db) <= 127).toBe(true);
    expect(velocityOf(-15)).toBeGreaterThan(velocityOf(-35));
  });
});
