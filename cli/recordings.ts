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

/** An uploaded tab: notes, but no chord names. */
const notesOnly = (c: Chart): Chart => ({ ...c, bars: c.bars.map((b) => ({ meter: b.meter, notes: b.notes })) });

interface Tally { right: number; keys: number; sureRight: number; sureWrong: number; claimed: number; off: number[] }

export function benchRecordings(first: number, songs: number): Section {
  const ids = SONGS.slice(0, songs);
  const empty = (): Tally => ({ right: 0, keys: 0, sureRight: 0, sureWrong: 0, claimed: 0, off: [] });
  const kinds: [string, (c: Chart) => Chart, Tally][] = [['Tab with chord names', (c) => c, empty()], ['Notes only', notesOnly, empty()]];
  ids.forEach((id, n) => {
    const chart = load(id);
    const g = new Rng(first * 101 + n * 13);
    const key = g.pick([0, 0, -1, -2, 1]);
    const r = makeRecording(chart, { seed: first + n, speed: g.range(0.9, 1.12), drift: g.range(0, 0.025), intro: g.int(0, 6), key, guitar: g.range(0.3, 1) });
    const f = featuresOf(r.samples, r.sampleRate);
    for (const [, as, t] of kinds) {
      if (fitChart(as(load(ids[(n + 1) % ids.length])), f)?.sure) t.claimed++;
      const fit = fitChart(as(chart), f);
      if (!fit) continue;
      const errors = Array.from({ length: Math.floor(placeNotes(chart).total) }, (_, q) => Math.abs(secondsAt(fit, q) - r.at(q)) * 1000).sort((a, b) => a - b);
      const ok = errors[errors.length >> 1] < 50;
      if (ok) {
        t.right++;
        t.off.push(...errors);
      }
      if (fit.shift + key === 0) t.keys++;
      if (fit.sure) ok ? t.sureRight++ : t.sureWrong++;
    }
  });
  const n = ids.length;
  const of = (x: number): number => (100 * x) / n;
  return {
    id: 'recordings',
    title: 'Lining a tab up with a recording of the song',
    metrics: kinds.flatMap(([kind, , t]) => {
      t.off.sort((a, b) => a - b);
      return [
        { name: `${kind}: start and beats right`, value: of(t.right), unit: '%' as const, n },
        { name: `${kind}: key right`, value: of(t.keys), unit: '%' as const, n },
        { name: `${kind}: right, and the app says it is sure`, value: of(t.sureRight), unit: '%' as const, n },
        { name: `${kind}: wrong, but the app says it is sure`, value: of(t.sureWrong), unit: '%' as const, n },
        { name: `${kind}: another song’s tab called a fit`, value: of(t.claimed), unit: '%' as const, n },
        { name: `${kind}: beat time error when right, median`, value: t.off[t.off.length >> 1] ?? NaN, unit: 'ms' as const },
        { name: `${kind}: beat time error when right, 95th percentile`, value: t.off[Math.floor(t.off.length * 0.95)] ?? NaN, unit: 'ms' as const },
      ];
    }),
  };
}
