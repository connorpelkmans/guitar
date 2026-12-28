import { describe, it } from 'vitest';
import { benchArpeggio } from '../src/engine/sim/bench-playing';
import { TEST_GUITAR, expectTargets } from './helpers';

describe('arpeggios over ringing strings, SYNTHETIC audio', () => {
  it('modal guitar', () => expectTargets(benchArpeggio('modal', TEST_GUITAR, 4, 3)));
  it('waveguide guitar', () => expectTargets(benchArpeggio('waveguide', TEST_GUITAR, 3, 3)));
});
