import { expect } from 'vitest';
import { meets, type Section } from '../src/engine/sim/bench';
import { HELD_OUT_FIRST_GUITAR } from '../src/engine/sim/corpus';

/** Test guitars: held out from tuning and different from the ones in `npm run bench`. */
export const TEST_GUITAR = HELD_OUT_FIRST_GUITAR + 500;

export function expectTargets(section: Section): void {
  for (const m of section.metrics) {
    if (m.target) expect(meets(m), `${section.title}: ${m.name} = ${m.value.toFixed(1)}, target ${m.target.op} ${m.target.value}`).toBe(true);
  }
}
