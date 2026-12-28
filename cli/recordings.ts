/** How well tabs are lined up with recordings. The recordings are SYNTHETIC: made from the charts, so their true beat times are known. */
import { readFileSync } from 'node:fs';
import { placeNotes, type Chart } from '../src/engine/chart';
import { Rng } from '../src/engine/rng';
import type { Section } from '../src/engine/sim/bench';
import { featuresOf } from '../src/engine/track/features';
import { fitChart, secondsAt } from '../src/engine/track/fit';
import { makeRecording } from '../tools/band/recording';

const SONGS = [
  'h4-counting', 'k7-johnny', 's3-night-bus', 'h6-perfect', 'q2-city-on-mute', 'h11-stay', 's6-greensleeves', 'k3-silent-night', 'h12-cruel', 'g3-iron-stairs', 'q3-half-past-summer', 'k5-mountain-king',
  'h2-birds', 's8-static', 'h9-despacito', 'k2-saints',
];
const load = (id: string): Chart => JSON.parse(readFileSync(new URL(`../src/charts/${id}.json`, import.meta.url), 'utf8')) as Chart;

export function benchRecordings(first: number, songs: number): Section {
  const ids = SONGS.slice(0, songs);
  let right = 0;
  let keys = 0;
  let sureRight = 0;
  let sureWrong = 0;
  let claimed = 0;
  const off: number[] = [];
  ids.forEach((id, n) => {
    const chart = load(id);
    const g = new Rng(first * 101 + n * 13);
    const key = g.pick([0, 0, -1, -2, 1]);
    const r = makeRecording(chart, { seed: first + n, speed: g.range(0.9, 1.12), drift: g.range(0, 0.025), intro: g.int(0, 6), key, guitar: g.range(0.3, 1) });
    const f = featuresOf(r.samples, r.sampleRate);
    const fit = fitChart(chart, f);
    if (!fit) return;
    const errors = Array.from({ length: Math.floor(placeNotes(chart).total) }, (_, q) => Math.abs(secondsAt(fit, q) - r.at(q)) * 1000).sort((a, b) => a - b);
    const ok = errors[errors.length >> 1] < 50;
    if (ok) {
      right++;
      off.push(...errors);
    }
    if (fit.shift + key === 0) keys++;
    if (fit.sure) ok ? sureRight++ : sureWrong++;
    if (fitChart(load(ids[(n + 1) % ids.length]), f)?.sure) claimed++;
  });
  off.sort((a, b) => a - b);
  const n = ids.length;
  const of = (x: number): number => (100 * x) / n;
  return {
    id: 'recordings',
    title: 'Lining a tab up with a recording of the song',
    metrics: [
      { name: 'Start and beats right', value: of(right), unit: '%', n },
      { name: 'Key right', value: of(keys), unit: '%', n },
      { name: 'Right, and the app says it is sure', value: of(sureRight), unit: '%', n },
      { name: 'Wrong, but the app says it is sure', value: of(sureWrong), unit: '%', n },
      { name: 'Another song’s tab called a fit', value: of(claimed), unit: '%', n },
      { name: 'Beat time error when right, median', value: off[off.length >> 1] ?? NaN, unit: 'ms' },
      { name: 'Beat time error when right, 95th percentile', value: off[Math.floor(off.length * 0.95)] ?? NaN, unit: 'ms' },
    ],
  };
}
