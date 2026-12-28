import { describe, expect, it } from 'vitest';
import { benchTunings } from '../src/engine/sim/bench-playing';
import { lowestHz, nearStandard, openMidi, retuned, retuneText, tuningName, tuningProblem } from '../src/engine/tuning';
import { TEST_GUITAR, expectTargets } from './helpers';

describe('guitars tuned another way, SYNTHETIC audio', () => {
  it('modal guitar', { timeout: 120_000 }, () => expectTargets(benchTunings('modal', TEST_GUITAR, 1, 1)));
  it('waveguide guitar', { timeout: 120_000 }, () => expectTargets(benchTunings('waveguide', TEST_GUITAR, 1, 1)));
});

describe('tunings', () => {
  const dropC = [62, 57, 53, 48, 43, 36];
  it('knows their names', () => {
    expect(tuningName(openMidi({}))).toBe('Standard');
    expect(tuningName(openMidi({ tuning: dropC }))).toBe('Drop C');
    expect(tuningName(openMidi({ tuning: [63, 58, 54, 49, 44, 39] }))).toBe('Half Step Down');
    expect(tuningName(openMidi({ tuning: [64, 59, 55, 50, 45, 37] }))).toBe('C♯ A D G B E');
  });
  it('keeps retuning to what the frets need', () => {
    expect(nearStandard({ tuning: dropC })).toEqual({ tuning: [64, 59, 55, 50, 45, 38] });
    expect(nearStandard({ tuning: [63, 58, 54, 49, 44, 39] })).toEqual({});
    expect(nearStandard({ capo: 4 })).toEqual({});
    expect(retuned([38, 45, 50, 55, 59, 64]).map(retuneText)).toEqual(['the low E string down to D2']);
  });
  it('looks lower for lower strings and rejects nonsense', () => {
    expect(lowestHz(openMidi({ tuning: dropC }))).toBeLessThan(65.4);
    expect(tuningProblem({ tuning: [64, 59, 55] })).toMatch(/six/);
    expect(tuningProblem({ tuning: [64, 59, 55, 50, 45, 5] })).toMatch(/no guitar/);
    expect(tuningProblem({ capo: 30 })).toMatch(/capo/);
    expect(tuningProblem({ tuning: dropC, capo: 2 })).toBeNull();
  });
});
