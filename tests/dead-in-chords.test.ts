/** Muted strings inside a ringing chord, played by the simulated guitar. SYNTHETIC. */
import { describe, expect, it } from 'vitest';
import { grade, type Report } from '../src/coach/grade';
import { CHART_FORMAT, CHART_VERSION, timeline, type Chart, type ChartNote } from '../src/engine/chart';
import { calibrateSim } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';
import { perform } from '../src/engine/sim/performer';
import { playThrough } from '../src/engine/sim/play';

const SR = 44100;
const guitar = makeGuitar(1500);
const profile = calibrateSim('modal', guitar, SR);
const n = (at: number, len: number, string: number, fret: number, more: Partial<ChartNote> = {}): ChartNote => ({ at, len, string, fret, ...more });
const chart = (bar: ChartNote[]): Chart => ({
  format: CHART_FORMAT, version: CHART_VERSION, id: 'x', title: 'X', path: 'riffs', kind: 'song', level: 1, composer: '', rights: '', bpm: 90, meter: [4, 4],
  bars: Array.from({ length: 4 }, () => ({ notes: bar })), backing: { style: 'click' },
});
const play = (c: Chart, ringing = false): Report => {
  const { notes } = timeline(c);
  const played = perform(notes, 3, 'pick', {}).notes.map((p) => (ringing ? { ...p, condition: 'ringing' as const, fret: 3 } : p));
  const r = playThrough(notes, played, guitar, profile, SR, 3);
  return grade(notes, r.judged, r.details, { extras: r.extras.length });
};
const dead = { dead: true };

describe('muted strings', () => {
  it('struck together with ringing ones, they are never called wrong', () => {
    const r = play(chart([
      n(0, 1, 6, 3), n(1, 1, 4, 0), n(1, 1, 3, 0), n(1, 1, 2, 3),
      n(2, 1, 6, 0, dead), n(2, 1, 5, 0, dead), n(2, 1, 4, 0), n(2, 1, 3, 0), n(2, 1, 2, 3), n(3, 1, 3, 2),
    ]));
    expect(r.techniques['dead-note']?.off ?? 0).toBe(0);
    expect(r.feedback.focus).toBe('clean');
  });
  it('on their own, they are heard as muted, and as wrong when they ring', () => {
    const alone = chart([n(0, 1, 5, 0, dead), n(1, 1, 5, 0, dead), n(2, 1, 5, 0, dead), n(3, 1, 5, 0, dead)]);
    const good = play(alone).techniques['dead-note']!;
    expect(good.ok).toBeGreaterThanOrEqual(14);
    const bad = play(alone, true).techniques['dead-note']!;
    expect(bad.off).toBeGreaterThanOrEqual(12);
  });
});
