import { expect } from 'vitest';
import { meets, type Section } from '../src/engine/sim/bench';
import { HELD_OUT_FIRST_GUITAR } from '../src/engine/sim/corpus';

/** Test guitars: held out from tuning and different from the ones in `npm run bench`. */
export const TEST_GUITAR = HELD_OUT_FIRST_GUITAR + 500;

/**
 * Targets that are not met, by metric name. `npm run bench` reports them as "not met" in docs/ACCURACY.md;
 * they are listed here so that nothing else can slip through unnoticed.
 */
export const KNOWN_MISSES = {
  /** A one-fret slide is a single step in pitch, like a hammer-on, so it is left "uncertain". Longer slides are checked apart. */
  slides: 'slides: heard as such',
  /** Strong pull-offs get as loud as picked notes. The check would rather miss a picked note than doubt a good pull-off. */
  pulls: 'pull-offs: noticed when missing',
};

export function expectTargets(section: Section, known: readonly string[] = []): void {
  for (const name of known) expect(section.metrics.map((m) => m.name)).toContain(name);
  for (const m of section.metrics) {
    if (m.target && !known.includes(m.name)) expect(meets(m), `${section.title}: ${m.name} = ${m.value.toFixed(1)}, target ${m.target.op} ${m.target.value}`).toBe(true);
  }
}
