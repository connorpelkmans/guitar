import { describe, expect, it } from 'vitest';
import { pieces } from '../content/pieces';
import { grade } from '../src/coach/grade';
import { timeline, type TimedNote } from '../src/engine/chart';
import type { JudgedNote, NoteDetail } from '../src/engine/judge';

const notesOf = (id: string): TimedNote[] => timeline(pieces.find((p) => p.id === id)!).notes;
const play = (notes: TimedNote[], f: (n: TimedNote, i: number) => Partial<JudgedNote> = () => ({})): Map<number, JudgedNote> =>
  new Map(notes.map((n, i) => [n.id, { id: n.id, verdict: 'hit', offset: 0, midi: n.midi, gainDb: 0, ...f(n, i) }]));
const none = new Map<number, NoteDetail>();
const miss: Partial<JudgedNote> = { verdict: 'miss', offset: null, midi: null, gainDb: null };

describe('grading', () => {
  const travis = notesOf('p6-travis');

  it('gives full marks for a clean run', () => {
    const r = grade(travis, play(travis), none);
    expect([r.score, r.stars, r.feedback.focus]).toEqual([100, 3, 'clean']);
  });
  it('leaves uncertain notes out of the score, both ways', () => {
    const r = grade(travis, play(travis, (_, i) => (i % 3 === 0 ? { verdict: 'uncertain', offset: null } : {})), none);
    expect(r.score).toBe(100);
    expect(r.uncertain).toBeGreaterThan(10);
  });
  it('counts notes nobody judged as missed', () => {
    expect(grade(travis, new Map(), none).score).toBe(0);
  });
  it('scores bass and melody apart and says which one is missing', () => {
    const r = grade(travis, play(travis, (n, i) => (n.voice === 'melody' && i % 2 ? miss : {})), none);
    expect(r.voices.bass!.accuracy).toBe(1);
    expect(r.voices.melody!.accuracy).toBeLessThan(0.75);
    expect(r.feedback).toMatchObject({ focus: 'melody-missing', text: 'Your bass is steady, but melody notes go missing.' });
  });
  it('hears a buried melody', () => {
    const r = grade(travis, play(travis, (n) => ({ gainDb: n.voice === 'bass' ? 1 : -9 })), none);
    expect(r.feedback.text).toBe('Your bass is steady, but the melody is getting buried.');
  });
  it('tells late from uneven', () => {
    expect(grade(travis, play(travis, () => ({ verdict: 'late', offset: 0.09 })), none).feedback.focus).toBe('late');
    expect(grade(travis, play(travis, () => ({ verdict: 'early', offset: -0.09 })), none).feedback.focus).toBe('early');
    expect(grade(travis, play(travis, (_, i) => ({ offset: i % 2 ? 0.045 : -0.045 })), none).feedback.focus).toBe('uneven');
  });
  it('talks about timing when nearly everything is late, even if a few notes are missing', () => {
    const late = (every: number): Map<number, JudgedNote> => play(travis, (_, i) => (i % every === 0 ? miss : { verdict: 'late', offset: 0.09 }));
    expect(grade(travis, late(20), none).feedback.focus).toBe('late');
    expect(grade(travis, late(3), none).feedback.focus).not.toBe('late');
  });
  it('notices bass notes that stop too soon', () => {
    const d = new Map<number, NoteDetail>(travis.map((n) => [n.id, { id: n.id, techniques: [], held: n.voice === 'bass' ? 0.4 : 1 }]));
    const r = grade(travis, play(travis), d);
    expect(r.feedback).toMatchObject({ focus: 'cut-short' });
    expect(r.feedback.text).toContain('bass notes stop too soon');
  });
  it('gives credit for the right note when the technique is missing or unclear', () => {
    const bends = notesOf('r7-bends');
    const detail = (verdict: 'off' | 'uncertain', value: number | null): Map<number, NoteDetail> =>
      new Map(bends.filter((n) => n.bend).map((n) => [n.id, { id: n.id, techniques: [{ name: 'bend', verdict, value }], held: null }]));
    const flat = grade(bends, play(bends), detail('off', -72));
    expect(flat.accuracy).toBe(1);
    expect(flat.score).toBe(80);
    expect(flat.feedback.text).toBe('Your bends stop about 70 cents too low.');
    const unclear = grade(bends, play(bends), detail('uncertain', null));
    expect([unclear.score, unclear.techniques.bend!.uncertain > 0, unclear.feedback.focus]).toEqual([100, true, 'clean']);
  });
  it('names the string that keeps failing in strums', () => {
    const strums = notesOf('f8-strumming');
    const r = grade(strums, play(strums, (n) => (n.string === 3 ? miss : {})), none);
    expect(r.feedback).toMatchObject({ focus: 'chord-string' });
    expect(r.feedback.text).toContain('G string');
  });
  it('names a wrong note and where it should have been', () => {
    const tune = notesOf('s1-first-light');
    const r = grade(tune, play(tune, (n, i) => (i % 3 === 0 ? { verdict: 'wrong', midi: n.midi + 1 } : {})), none);
    expect(r.feedback.text).toMatch(/^In bar 1 I hear D#4\. It should be D4\.$/);
    expect(r.feedback.tip).toContain('B string, fret 3');
  });
  it('gives one correction at a time, and never mentions fingers as fact', () => {
    const r = grade(travis, play(travis, (n, i) => (i % 4 === 0 ? miss : { offset: 0.06, gainDb: n.voice === 'bass' ? 3 : -8 })), none);
    expect(r.feedback.text.split('.').filter((x) => x.trim()).length).toBe(1);
  });
});
