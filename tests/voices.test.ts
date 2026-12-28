/** When the notes of a bar of ordinary notation start, with one or two voices on a staff. */
import { describe, expect, test } from 'vitest';
import { fitBar, type Timed } from '../src/tabs/voices';

/** As printed: the length that is there, and what else it could be. */
const note = (x: number, len: number, more: Partial<Timed> = {}): Timed => ({ x, options: [[len, 0], [len * 1.5, 1], [len * 2, 1.3], [len / 2, 1.2]], up: true, ...more });
const low = (x: number, len: number): Timed => note(x, len, { up: false });
const at = (events: Timed[], beats: number | null = 4): number[] => fitBar(events, beats, 18).at;

describe('note starts', () => {
  test('one voice after the other', () => {
    expect(at([note(0, 1), note(40, 0.5), note(60, 0.5), note(80, 2)])).toEqual([0, 1, 1.5, 2]);
  });

  test('rests take their time', () => {
    expect(at([note(0, 1), note(40, 1, { rest: true }), note(80, 2)])).toEqual([0, 1, 2]);
  });

  test('melody over a slow bass', () => {
    expect(at([note(0, 0.5), low(1, 2), note(30, 0.5), note(60, 1), note(100, 1), low(101, 2), note(140, 1)])).toEqual([0, 0, 0.5, 1, 2, 2, 3]);
  });

  test('two voices that stand close, but one after the other', () => {
    expect(at([note(0, 1.5), low(1, 1), low(60, 1), note(72, 0.5), note(110, 1), low(111, 1), note(150, 1), low(151, 1)])).toEqual([0, 0, 1, 1.5, 2, 2, 3, 3]);
  });

  test('three in the time of two', () => {
    const three = (x: number): Timed[] => [note(x, 0.5, { beam: true }), note(x + 25, 0.5, { beam: true }), note(x + 50, 0.5)];
    const { at: starts, len } = fitBar([note(0, 1), ...three(40), note(120, 2)], 4, 18);
    expect(starts.map((v) => +v.toFixed(3))).toEqual([0, 1, 1.333, 1.667, 2]);
    expect(len[1]).toBeCloseTo(1 / 3, 5);
  });

  test('one misread length is put right by the bar', () => {
    // The second was read as a quarter but must be a dotted one.
    const { at: starts, cost } = fitBar([note(0, 1), note(40, 1), note(100, 0.5), note(130, 1)], 4, 18);
    expect(starts).toEqual([0, 1, 2.5, 3]);
    expect(cost).toBeGreaterThan(0.5);
  });

  test('without a time signature the bar is as long as its notes', () => {
    expect(fitBar([note(0, 1.5), note(60, 1.5)], null, 18).end).toBe(3);
    expect(fitBar([], 3, 18)).toEqual({ at: [], len: [], cost: 0, end: 3 });
  });
});
