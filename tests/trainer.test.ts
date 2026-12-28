import { describe, expect, it } from 'vitest';
import { pieces } from '../content/pieces';
import { MAX_SPEED, MIN_SPEED, afterPass, miniLoop, startTrainer, troubleNotes } from '../src/coach/trainer';
import { timeline } from '../src/engine/chart';
import type { JudgedNote, NoteVerdict } from '../src/engine/judge';

const riff = pieces.find((p) => p.id === 'g1-neon-sign')!;
const { notes } = timeline(riff);
const heard = (bad: Record<number, NoteVerdict> = {}): Map<number, JudgedNote> =>
  new Map(notes.map((n) => [n.id, { id: n.id, verdict: bad[n.id] ?? 'hit', offset: 0, midi: n.midi, gainDb: 0 }]));

describe('Riff Trainer', () => {
  it('starts at 60 %, goes up 5 % after three clean passes', () => {
    let s = startTrainer();
    expect(s.speed).toBe(60);
    s = afterPass(s, 1, notes, heard());
    s = afterPass(s, 0.95, notes, heard());
    expect(s.speed).toBe(60);
    s = afterPass(s, 1, notes, heard());
    expect([s.speed, s.change, s.clean]).toEqual([65, 'up', 0]);
  });
  it('goes down 5 % after three failed passes, and not below the floor', () => {
    let s = startTrainer();
    for (let i = 0; i < 3; i++) s = afterPass(s, 0.4, notes, heard());
    expect([s.speed, s.change]).toEqual([55, 'down']);
    for (let i = 0; i < 60; i++) s = afterPass(s, 0.4, notes, heard());
    expect(s.speed).toBe(MIN_SPEED);
  });
  it('needs the clean passes in a row', () => {
    let s = startTrainer();
    for (const a of [1, 1, 0.3, 1, 1]) s = afterPass(s, a, notes, heard());
    expect(s.speed).toBe(60);
  });
  it('ends at full speed', () => {
    let s = startTrainer(MAX_SPEED);
    for (let i = 0; i < 3; i++) s = afterPass(s, 1, notes, heard());
    expect([s.speed, s.change]).toEqual([MAX_SPEED, 'mastered']);
  });
  it('finds the exact notes that keep failing, not one-off slips or unclear ones', () => {
    let s = startTrainer();
    s = afterPass(s, 0.9, notes, heard({ 7: 'miss', 12: 'wrong', 20: 'uncertain' }));
    s = afterPass(s, 0.9, notes, heard({ 7: 'miss', 20: 'uncertain' }));
    s = afterPass(s, 0.9, notes, heard({ 7: 'wrong', 20: 'uncertain' }));
    expect(troubleNotes(s, notes).map((n) => n.id)).toEqual([7]);
  });
  it('makes a short loop around them, with a note to come from and one to go to', () => {
    const bad = notes.filter((n) => [7, 8].includes(n.id));
    const loop = miniLoop(notes, bad, riff.bpm)!;
    const beat = 60 / riff.bpm;
    expect(loop.from).toBeLessThan(bad[0].time);
    expect(loop.to).toBeGreaterThan(bad[1].time);
    expect((loop.to - loop.from) / beat).toBeLessThanOrEqual(6.01);
    expect((loop.from / beat) % 1).toBeCloseTo(0);
    expect(miniLoop(notes, [], riff.bpm)).toBeNull();
  });
});
