import { describe, expect, it } from 'vitest';
import { benchNotes, benchSilenceAndRepeats } from '../src/engine/sim/bench';
import { TEST_GUITAR, expectTargets } from './helpers';

describe('single notes on SYNTHETIC audio', () => {
  it('every string, frets 0-12, modal guitar', () => expectTargets(benchNotes('modal', TEST_GUITAR, 3, false)));
  it('every string, frets 0-12, waveguide guitar', () => expectTargets(benchNotes('waveguide', TEST_GUITAR, 3, false)));
  it('works at 44.1 kHz too', () => expectTargets(benchNotes('modal', TEST_GUITAR + 3, 1, false, 44100)));
  it('silence, repeated notes and wrong notes', () => expectTargets(benchSilenceAndRepeats(TEST_GUITAR, 6)));
  it('decides quickly enough to feel live', () => {
    const s = benchNotes('modal', TEST_GUITAR + 4, 1, false);
    expect(s.metrics.find((m) => m.name.includes('median'))!.value).toBeLessThanOrEqual(60);
  });
});
