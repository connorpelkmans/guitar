import { describe, it } from 'vitest';
import { benchPinch } from '../src/engine/sim/bench-playing';
import { TEST_GUITAR, expectTargets } from './helpers';

describe('two notes at once, SYNTHETIC audio', () => {
  it('pinches, modal guitar', () => expectTargets(benchPinch('modal', TEST_GUITAR, 4, 3)));
  it('pinches, waveguide guitar', () => expectTargets(benchPinch('waveguide', TEST_GUITAR, 3, 3)));
});
