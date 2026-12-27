import { describe, expect, it } from 'vitest';
import { analyzeChord } from '../src/engine/chord';
import { CHORDS } from '../src/engine/music';
import { Rng } from '../src/engine/rng';
import { benchChords } from '../src/engine/sim/bench';
import { calibrateSim, render, strum } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';
import { TEST_GUITAR, expectTargets } from './helpers';

const now = (): number => performance.now();
const RATE = 48000;

describe('expected-chord check on SYNTHETIC audio', () => {
  it('meets the targets on calibrated guitars', () => expectTargets(benchChords('modal', TEST_GUITAR, 5, false, now, RATE, 6)));

  it('says so when it hears a different chord or nothing', () => {
    const guitar = makeGuitar(TEST_GUITAR);
    const profile = calibrateSim('modal', guitar, RATE);
    const x = render('modal', guitar, strum({ chord: { frets: [1, 3, 3, 2, 1, 1] } }, 0.05, new Rng(1)), RATE, 1.1, 1);
    const r = analyzeChord(x, 2400, RATE, CHORDS.G, profile);
    expect(r.status).toBe('different');
    expect(r.strings.every((s) => s.state === 'uncertain')).toBe(true);
    const quiet = render('modal', guitar, [], RATE, 1.1, 2);
    expect(analyzeChord(quiet, 2400, RATE, CHORDS.G, profile).status).toBe('too-quiet');
  });

  it('never calls a string ringing without evidence when the take is too short', () => {
    const guitar = makeGuitar(TEST_GUITAR);
    const profile = calibrateSim('modal', guitar, RATE);
    const x = render('modal', guitar, strum({ chord: CHORDS.C }, 0.05, new Rng(1)), RATE, 0.3, 1);
    expect(analyzeChord(x, 2400, RATE, CHORDS.C, profile).strings.every((s) => s.state === 'uncertain')).toBe(true);
  });
});
