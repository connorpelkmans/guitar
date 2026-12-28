import { describe, expect, it } from 'vitest';
import { benchBends, benchTechniques } from '../src/engine/sim/bench-playing';
import { KNOWN_MISSES, TEST_GUITAR, expectTargets } from './helpers';

describe('playing techniques, SYNTHETIC audio', () => {
  it('palm mutes and dead notes', () => expectTargets(benchTechniques(['palm-mute', 'dead-note'], TEST_GUITAR, 3, 4)));
  it('hammer-ons and pull-offs', () => expectTargets(benchTechniques(['hammer-on', 'pull-off'], TEST_GUITAR, 5, 5), [KNOWN_MISSES.pulls]));
  it('slides and vibrato', () => {
    const s = benchTechniques(['slide', 'vibrato'], TEST_GUITAR, 4, 4);
    expectTargets(s, [KNOWN_MISSES.slides]);
    const value = (name: string): number => s.metrics.find((m) => m.name === name)!.value;
    expect(value('slides over two frets or more: heard as such')).toBeGreaterThanOrEqual(85);
    expect(value('slides over one fret: wrongly called missing')).toBeLessThanOrEqual(5);
  });
  it('bends', () => expectTargets(benchBends(TEST_GUITAR, 3, 4)));
});
