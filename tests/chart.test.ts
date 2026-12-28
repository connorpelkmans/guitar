import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { print } from '../content/build';
import { pieces } from '../content/pieces';
import { ITEMS, PATHS, POP, checkPass, itemsOf, nextStep } from '../src/coach/lessons';
import { backingFor } from '../src/coach/backing';
import { CHART_FORMAT, CHART_VERSION, placeNotes, timeline, validateChart, type Chart, type ChartNote } from '../src/engine/chart';

const chart = (notes: Partial<ChartNote>[], more: Partial<Chart> = {}): Chart => ({
  format: CHART_FORMAT, version: CHART_VERSION, id: 't', title: 'T', path: 'riffs', kind: 'riff', level: 1, composer: 'x', rights: 'x', bpm: 100, meter: [4, 4],
  bars: [{ notes: notes.map((n) => ({ at: 0, len: 1, string: 1, fret: 0, ...n })) }], ...more,
});
const problems = (c: unknown): string => validateChart(c).map((p) => p.message).join(' | ');

describe('chart validator', () => {
  it('accepts a sensible bar', () => {
    expect(problems(chart([{ at: 0, string: 6 }, { at: 1, string: 5, fret: 2 }, { at: 1, string: 4, fret: 2 }]))).toBe('');
  });
  it('checks bar lengths', () => {
    expect(problems(chart([{ at: 3.5, len: 1 }]))).not.toBe('');
    expect(problems(chart([{ at: 4 }]))).not.toBe('');
  });
  it('refuses two notes on one string', () => {
    expect(problems(chart([{ at: 0, fret: 1 }, { at: 0, fret: 3 }]))).not.toBe('');
    expect(problems(chart([{ at: 0, len: 2, fret: 1 }, { at: 1, fret: 3 }]))).not.toBe('');
  });
  it('refuses stretches no hand can make, low on the neck but not high up', () => {
    const reach = (a: number, b: number): string => problems(chart([{ string: 6, fret: a }, { string: 4, fret: b }]));
    expect(reach(1, 7)).not.toBe('');
    expect(reach(12, 16)).toBe('');
  });
  it('refuses slurs that come from nowhere or go the wrong way', () => {
    expect(problems(chart([{ at: 0, fret: 2, hammerOn: true }]))).not.toBe('');
    expect(problems(chart([{ at: 0, fret: 5 }, { at: 1, fret: 3, hammerOn: true }]))).not.toBe('');
    expect(problems(chart([{ at: 0, fret: 3 }, { at: 1, fret: 5, hammerOn: true }]))).toBe('');
  });
  it('refuses things that are not charts', () => {
    for (const x of [null, 3, {}, { format: 'other' }, { ...chart([]), version: 9 }]) expect(problems(x)).not.toBe('');
  });
});

describe('built-in charts', () => {
  it('are valid, playable and match the source they are built from', () => {
    for (const p of pieces) {
      expect(validateChart(p), p.id).toEqual([]);
      expect(readFileSync(join('src/charts', `${p.id}.json`), 'utf8'), `${p.id}: run npm run charts`).toBe(print(p));
    }
    expect(readdirSync('src/charts').length).toBe(pieces.length);
  });
  it('cover every chart the paths ask for, and nothing is left out', () => {
    const all = [...ITEMS, ...POP];
    const wanted = all.filter((i) => i.type === 'chart').map((i) => i.id).sort();
    expect(pieces.map((p) => p.id).sort()).toEqual(wanted);
    for (const p of pieces) expect(all.find((i) => i.id === p.id)!.path, p.id).toBe(p.path);
  });
  it('has pop to choose from: chords of a dozen hits and new songs with a singer, apart from the paths', () => {
    expect(POP.filter((i) => i.shelf === 'hits')).toHaveLength(12);
    const songs = POP.filter((i) => i.shelf === 'pop').map((i) => pieces.find((p) => p.id === i.id)!);
    expect(songs.length).toBeGreaterThanOrEqual(5);
    for (const s of songs) expect(s.bars.filter((b) => b.sung?.length && b.lyric).length, s.id).toBeGreaterThanOrEqual(12);
    for (const p of PATHS) expect(itemsOf(p.id).filter((i) => i.shelf)).toEqual([]);
  });
  it('have the promised number of lessons, riffs and songs', () => {
    const n = (path: 'foundations' | 'fingerstyle' | 'riffs', kind: string): number => itemsOf(path).filter((i) => i.kind === kind).length;
    expect([n('foundations', 'lesson'), n('fingerstyle', 'lesson'), n('riffs', 'lesson')]).toEqual([8, 8, 8]);
    expect(n('foundations', 'song')).toBeGreaterThanOrEqual(3);
    expect(n('fingerstyle', 'song')).toBeGreaterThanOrEqual(4);
    expect(n('riffs', 'riff')).toBeGreaterThanOrEqual(6);
    expect(n('riffs', 'song')).toBeGreaterThanOrEqual(2);
  });
  it('say where the tune comes from when it is not original', () => {
    for (const p of pieces) if (!p.rights.startsWith('Original')) expect(p.source, p.id).toBeTruthy();
  });
  it('get a band part that stays inside the piece', () => {
    for (const p of pieces) {
      const end = timeline(p).seconds;
      const events = backingFor(p);
      if (p.backing!.style !== 'none') expect(events.length, p.id).toBeGreaterThan(p.bars.length / 2);
      for (const e of events) expect(e.time >= 0 && e.time < end, p.id).toBe(true);
      for (const e of events) if (e.sound === 'bass') expect(e.midi! >= 28 && e.midi! <= 55, p.id).toBe(true);
    }
  });
});

describe('timeline', () => {
  it('scales with speed and keeps note ids', () => {
    const c = pieces.find((p) => p.id === 's5-amazing-grace')!;
    const a = timeline(c);
    const b = timeline(c, 0.5);
    expect(b.seconds).toBeCloseTo(a.seconds * 2);
    expect(b.notes.map((n) => n.id)).toEqual(a.notes.map((n) => n.id));
    expect(a.bars.length).toBe(c.bars.length + 1);
    // A pickup bar is one beat long.
    expect(a.bars[1]).toBeCloseTo(60 / c.bpm);
  });
  it('lets ringing notes ring until their string is needed', () => {
    const c = chart([{ at: 0, len: 1, string: 3, letRing: true }, { at: 1, len: 1, string: 2 }, { at: 3, len: 1, string: 3 }]);
    const { notes } = placeNotes(c);
    expect(notes[0].end - notes[0].start).toBeCloseTo(3);
  });
});

describe('learning paths', () => {
  it('suggest the first open lesson, then mix songs in', () => {
    for (const p of PATHS) expect(nextStep(p.id, {})!.kind).toBe('lesson');
    const passed = Object.fromEntries(itemsOf('riffs').slice(0, 4).map((i) => [i.id, { passedAt: 'x' }]));
    expect(nextStep('riffs', passed)!.kind).toBe('riff');
    expect(nextStep('riffs', Object.fromEntries(itemsOf('riffs').map((i) => [i.id, { passedAt: 'x' }])))).toBeNull();
  });
  it('need the score, the speed and the technique to pass', () => {
    const r = { score: 90, techniques: {} } as Parameters<typeof checkPass>[1];
    expect(checkPass({ score: 80, speed: 80 }, r, 80).passed).toBe(true);
    expect(checkPass({ score: 80, speed: 80 }, r, 75).passed).toBe(false);
    expect(checkPass({ score: 95, speed: 80 }, r, 100).passed).toBe(false);
    const plain = { score: 90, techniques: { bend: { ok: 1, off: 4, uncertain: 0, value: -80 } } } as unknown as Parameters<typeof checkPass>[1];
    expect(checkPass({ score: 80, speed: 80, technique: 'bend' }, plain, 100).passed).toBe(false);
  });
});
