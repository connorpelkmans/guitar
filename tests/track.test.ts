/** Own recordings as backing. All recordings here are SYNTHETIC: made from the charts, with known beat times. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { placeNotes, timeline, type Chart } from '../src/engine/chart';
import { featuresOf } from '../src/engine/track/features';
import { fitChart, secondsAt } from '../src/engine/track/fit';
import { Stretcher } from '../src/engine/track/stretch';
import { makeRecording, type Take } from '../tools/band/recording';

const load = (id: string): Chart => JSON.parse(readFileSync(new URL(`../src/charts/${id}.json`, import.meta.url), 'utf8')) as Chart;

describe('lining a tab up with a recording (synthetic)', () => {
  const cases: [string, Take][] = [
    ['h4-counting', { seed: 1501, speed: 1.04, drift: 0.015, intro: 3 }],
    ['k7-johnny', { seed: 1502, speed: 0.95, drift: 0.01, intro: 2, key: -1 }],
    ['s3-night-bus', { seed: 1503, speed: 1.08, drift: 0.02, intro: 5 }],
    ['h6-perfect', { seed: 1504, speed: 0.97, drift: 0.01, intro: 1, key: -2 }],
  ];
  for (const [id, take] of cases) {
    it(`${id}: finds the start, the beats and the key`, () => {
      const chart = load(id);
      const r = makeRecording(chart, take);
      const fit = fitChart(chart, featuresOf(r.samples, r.sampleRate))!;
      const off = Array.from({ length: Math.floor(placeNotes(chart).total) }, (_, q) => Math.abs(secondsAt(fit, q) - r.at(q)) * 1000).sort((a, b) => a - b);
      expect(off[off.length >> 1]).toBeLessThan(15);
      expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(60);
      expect(fit.shift + (take.key ?? 0)).toBe(0);
      expect(fit.sure).toBe(true);
    }, 60_000);
  }

  it('manages without chord names, as in most uploaded tabs', () => {
    const chart = load('q3-half-past-summer');
    const r = makeRecording(chart, { seed: 1506, speed: 1.05, drift: 0.01, intro: 3, guitar: 0.6 });
    const fit = fitChart({ ...chart, bars: chart.bars.map((b) => ({ notes: b.notes })) }, featuresOf(r.samples, r.sampleRate))!;
    const off = Array.from({ length: Math.floor(placeNotes(chart).total) }, (_, q) => Math.abs(secondsAt(fit, q) - r.at(q)) * 1000).sort((a, b) => a - b);
    expect(off[off.length >> 1]).toBeLessThan(15);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(60);
  }, 60_000);

  it('does not claim that another song fits', () => {
    const r = makeRecording(load('s3-night-bus'), { seed: 1505, intro: 2 });
    const fit = fitChart(load('h11-stay'), featuresOf(r.samples, r.sampleRate));
    expect(fit?.sure ?? false).toBe(false);
  }, 60_000);
});

describe('a piece on the clock of a recording', () => {
  it('puts notes, bars and beats where the recording has them', () => {
    const chart = load('h4-counting');
    const clock = (q: number): number => q * 0.5 + 0.02 * Math.sin(q / 7);
    const line = timeline(chart, 1, clock);
    const placed = placeNotes(chart);
    expect(line.seconds).toBeCloseTo(clock(placed.total), 6);
    line.notes.forEach((n, i) => expect(n.time).toBeCloseTo(clock(placed.notes[i].start), 6));
  });
});

describe('slower and in another key', () => {
  const sr = 24000;
  const seconds = 6;
  /** A steady tone with a click every half second. */
  const tone = Float32Array.from({ length: sr * seconds }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 220 * i) / sr) + (i % (sr / 2) < 24 ? 0.7 : 0));
  const crossings = (x: Float32Array): number => {
    let n = 0;
    for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
    return n / (x.length / sr);
  };
  const run = (speed: number, shift: number, out: number, from = 0): Float32Array => {
    const s = new Stretcher([tone], sr);
    s.begin(from, speed, shift);
    const parts: Float32Array[] = [];
    for (let n = 0; n < out; n += 6000) parts.push(s.next(6000)[0]);
    const all = new Float32Array(parts.length * 6000);
    parts.forEach((p, i) => all.set(p, i * 6000));
    return all.subarray(0, out);
  };

  it('keeps the pitch when slowed down', () => {
    for (const speed of [0.5, 0.7, 0.9]) expect(crossings(run(speed, 0, sr * 5).subarray(sr))).toBeCloseTo(220, -0.8);
  });

  it('moves the key and keeps the speed', () => {
    expect(crossings(run(1, 2, sr * 4).subarray(sr)) / 220).toBeCloseTo(2 ** (2 / 12), 1);
    expect(crossings(run(1, -3, sr * 4).subarray(sr)) / 220).toBeCloseTo(2 ** (-3 / 12), 1);
  });

  it('brings every attack at its slowed-down time, also from the middle', () => {
    for (const [speed, from] of [[0.5, 0], [0.7, 0], [0.8, sr]] as const) {
      const y = run(speed, 0, sr * 5, from);
      for (let k = 1; k < 6; k++) {
        const due = Math.round((k * sr) / 2 / speed);
        if (due + 1500 > y.length) break;
        let top = 0;
        let at = 0;
        for (let i = due - 1200; i < due + 1200; i++) if (Math.abs(y[i]) > top) [top, at] = [Math.abs(y[i]), i];
        expect(Math.abs(at - due) / sr, `click ${k} at speed ${speed}`).toBeLessThan(0.02);
      }
    }
  });
});
