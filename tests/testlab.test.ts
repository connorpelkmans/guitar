import { describe, expect, it } from 'vitest';
import { LAB_PROMPTS, MAX_TAKE, timingOf } from '../src/coach/testlab';
import { validateChart } from '../src/engine/chart';
import { parseLabel } from '../src/engine/labels';
import { CHORDS, CHORD_ORDER, chordStrings } from '../src/engine/music';
import { scoreTake, summarise } from '../src/engine/score';
import { calibrateSim } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';
import { simulateTake } from '../src/engine/sim/labtake';
import { TEST_GUITAR } from './helpers';

const SR = 44100;

describe('Test Lab prompts', () => {
  it('have unique ids, playable music, and fit into the recording buffer', () => {
    expect(new Set(LAB_PROMPTS.map((p) => p.id)).size).toBe(LAB_PROMPTS.length);
    for (const p of LAB_PROMPTS) {
      if (p.what.kind !== 'timed') continue;
      expect(validateChart(p.what.chart), p.id).toEqual([]);
      // Room for the lead-in and up to 0.4 s of delay in the player's setup.
      expect(timingOf(p.what.chart).seconds + 0.75, p.id).toBeLessThanOrEqual(MAX_TAKE);
    }
  });
  it('ask for every chord clean, and with each played string muted in turn', () => {
    for (const id of CHORD_ORDER) {
      const own = LAB_PROMPTS.flatMap((p) => (p.what.kind === 'strum' && p.what.chord === id ? [p.what.dead] : []));
      expect(own.filter((d) => d.length === 0).length).toBe(2);
      expect(own.filter((d) => d.length).flat().sort()).toEqual(chordStrings(CHORDS[id]).sort());
    }
  });
  it('ask for every technique with a pick and with fingers', () => {
    for (const t of ['power', 'palm', 'dead', 'hammer', 'pull', 'slide', 'bend', 'vibrato', 'arpeggio-Em', 'pinch-C']) {
      for (const a of ['pick', 'fingers']) expect(LAB_PROMPTS.some((p) => p.id === `${t}-${a}`), `${t} ${a}`).toBe(true);
    }
  });
  it('keep the first session short', () => {
    const first = LAB_PROMPTS.filter((p) => p.first);
    expect(first.length).toBeLessThanOrEqual(20);
    expect(first.reduce((n, p) => n + p.takes, 0)).toBeLessThanOrEqual(40);
  });
});

describe('scoring Test Lab takes, SYNTHETIC audio', () => {
  const guitar = makeGuitar(TEST_GUITAR + 20);
  const profile = calibrateSim('modal', guitar, SR);
  const results = LAB_PROMPTS.filter((_, i) => i % 2 === 0).map((p, i) => {
    const t = simulateTake(p, guitar, profile, SR, 7000 + i);
    // Through JSON, as the files go.
    return { p, r: scoreTake(parseLabel(JSON.parse(JSON.stringify(t.label))), t.samples, SR) };
  });
  it('answers every question in the label', () => {
    for (const { p, r } of results) expect(r.checks.length, p.id).toBeGreaterThan(0);
    for (const { r } of results) expect(r.source).toBe('simulated');
  });
  it('gets nearly all of it right on a guitar it was never tuned on', () => {
    const kinds = summarise(results.map((x) => x.r));
    const share = (kind: string): number => {
      const k = kinds.find((x) => x.kind === kind)!;
      return k.correct / k.total;
    };
    expect(share('silence')).toBe(1);
    expect(share('note')).toBeGreaterThanOrEqual(0.98);
    expect(share('ringing string in a chord')).toBeGreaterThanOrEqual(0.95);
    // Only a dozen strings here; the 90 % target is checked on many more in accuracy-chords.test.ts.
    expect(share('muted string in a chord')).toBeGreaterThanOrEqual(0.8);
    const all = results.flatMap((x) => x.r.checks);
    expect(all.filter((c) => c.verdict === 'correct').length / all.length).toBeGreaterThanOrEqual(0.93);
  });
  it('sees a take that is not what the label says', () => {
    const p = LAB_PROMPTS.find((x) => x.id === 'chord-C-clean-pick')!;
    const other = simulateTake(LAB_PROMPTS.find((x) => x.id === 'chord-C-mute3')!, guitar, profile, SR, 5);
    const label = { ...simulateTake(p, guitar, profile, SR, 5).label };
    expect(scoreTake(label, other.samples, SR).checks.find((c) => c.what === 'C G string')!.verdict).not.toBe('correct');
  });
});
