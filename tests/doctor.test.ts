import { describe, expect, it } from 'vitest';
import { tipsFor } from '../src/coach/advice';
import { startDoctor, step, type DoctorState } from '../src/coach/doctor';
import { HEALED_AFTER, dueSpots, recordChordPass, recordFailure } from '../src/coach/weakspots';
import type { ChordReading, StringState } from '../src/engine/chord';
import { CHORDS, chordStrings, fretMidi } from '../src/engine/music';

function reading(chord: string, states: Partial<Record<number, StringState>> = {}): ChordReading {
  return {
    status: 'heard', extras: [], unexplained: 0, fresh: 1, windowSeconds: 0.8, levelDb: -20,
    strings: chordStrings(CHORDS[chord]).map((s) => {
      const state = states[s] ?? 'ringing';
      return { string: s, fret: CHORDS[chord].frets[s]!, midi: fretMidi(s, CHORDS[chord].frets[s]!), state, absent: state === 'dead' ? 0.95 : state === 'uncertain' ? 0.5 : 0.05, relativeDb: 0, gainDb: 0, confidence: 0.9 };
    }),
  };
}
const strum = (s: DoctorState, states?: Partial<Record<number, StringState>>): DoctorState => step(s, { type: 'chord', reading: reading(s.chord, states) });
const pick = (s: DoctorState, string: number, rings = true): DoctorState =>
  step(s, { type: 'pick', midi: rings ? fretMidi(string, CHORDS[s.chord].frets[string]!) : null, rings });

describe('Chord Doctor', () => {
  it('passes after three clean strums in a row', () => {
    let s = startDoctor('Em');
    s = strum(s);
    s = strum(s);
    expect(s.phase).toBe('strum');
    expect(strum(s).phase).toBe('passed');
  });

  it('walks from a dead string through picking, a fix, a drill and a retest', () => {
    let s = strum(startDoctor('C'), { 3: 'dead' });
    expect(s.phase).toBe('pick');
    expect(s.message).toContain("Your G string isn't ringing");
    expect(s.asking).toBe(1);
    s = pick(s, 1);
    s = pick(s, 2);
    expect(s.asking).toBe(3);
    s = pick(s, 3, false);
    expect(s.asking).toBe(3); // one second chance
    s = pick(s, 3, false);
    s = pick(s, 4);
    s = pick(s, 5);
    expect(s.phase).toBe('fix');
    expect(s.patient).toBe(3);
    expect(s.confirmed).toEqual([3]);
    s = step(s, { type: 'next' });
    for (let i = 0; i < 4; i++) s = pick(s, 3);
    expect(s.phase).toBe('retest');
    s = strum(strum(strum(s)));
    expect(s.phase).toBe('passed');
  });

  it('a slip resets the count of clean strums', () => {
    let s = strum(strum(startDoctor('G')));
    expect(s.clean).toBe(2);
    s = strum(s, { 5: 'weak' });
    expect(s.clean).toBe(0);
    expect(s.phase).toBe('pick');
  });

  it('treats uncertain as a reason to check, never as clean', () => {
    const s = strum(startDoctor('Em'), { 5: 'uncertain' });
    expect(s.phase).toBe('pick');
    expect(s.message).toContain("can't be sure about your high E string");
    expect(s.clean).toBe(0);
  });

  it('once a string rang alone, "uncertain" in a strum asks again without punishing', () => {
    let s = strum(startDoctor('Em'), { 5: 'uncertain' });
    for (const x of chordStrings(CHORDS.Em)) s = pick(s, x);
    expect(s.phase).toBe('retest');
    s = strum(s);
    s = strum(s, { 5: 'uncertain' });
    expect(s.phase).toBe('retest');
    expect(s.clean).toBe(1);
  });

  it('asks again when the wrong string may have been picked', () => {
    let s = strum(startDoctor('Am'), { 3: 'dead' });
    s = step(s, { type: 'pick', midi: 60, rings: true });
    expect(s.asking).toBe(1);
    expect(s.detail).toContain('I heard C4');
  });

  it('only ever suggests causes', () => {
    for (const c of Object.values(CHORDS)) {
      for (const s of chordStrings(c)) {
        const tips = tipsFor(c, s);
        expect(tips.length, `${c.id} ${s}`).toBeGreaterThan(1);
        for (const t of tips) expect(t.text).not.toMatch(/\b(because|you are touching|is muted by)\b/i);
      }
    }
    expect(tipsFor(CHORDS.C, 3)[0].text).toContain('middle finger on the D string');
  });
});

describe('weak spots', () => {
  const day = (n: number): Date => new Date(Date.UTC(2026, 0, 1 + n));
  it('come back later, with growing gaps, until healed', () => {
    let spots = recordFailure([], 'C', 3, day(0));
    expect(dueSpots(spots, day(0))).toHaveLength(0);
    expect(dueSpots(spots, day(1))).toHaveLength(1);
    let gap = 0;
    let at = 1;
    for (let i = 1; i < HEALED_AFTER; i++) {
      spots = recordChordPass(spots, 'C', day(at));
      const next = (new Date(spots[0].due).getTime() - day(at).getTime()) / 86400000;
      expect(next).toBeGreaterThan(gap);
      gap = next;
      at += next;
    }
    expect(recordChordPass(spots, 'C', day(at))).toEqual([]);
  });
  it('a new failure starts the gaps over and counts up', () => {
    let spots = recordFailure([], 'C', 3, day(0));
    spots = recordChordPass(spots, 'C', day(1));
    spots = recordFailure(spots, 'C', 3, day(2));
    expect(spots).toHaveLength(1);
    expect(spots[0]).toMatchObject({ fails: 2, streak: 0 });
  });
});
