/**
 * Reads test sheets and compares with the pieces they were printed from.
 *   npx tsx tools/tabsheets/score.ts <folder from make.ts> [--photo] [--only text] [--pieces a,b] [--not text] [--verbose]
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pieces } from '../../content/pieces';
import type { Chart, ChartBar } from '../../src/engine/chart';
import { Rng } from '../../src/engine/rng';
import { inkOf } from '../../src/tabs/image/bitmap';
import { readPicture, type Nets } from '../../src/tabs/image/index';
import { Net, type NetFile } from '../../src/tabs/image/net';
import { sheetToChart, type TabConversion } from '../../src/tabs/tochart';
import type { Sheet } from '../../src/tabs/sheet';
import { photo } from './photo';
import { readPng } from './png';

export const loadNets = (): Nets => {
  const load = (n: string): Net => new Net(JSON.parse(readFileSync(new URL(`../../src/tabs/image/${n}.json`, import.meta.url), 'utf8')) as NetFile);
  return { print: load('print'), mono: load('mono'), notes: load('notes') };
};

export interface Tally {
  sheets: number;
  failed: number;
  truth: number;
  right: number;
  missing: number;
  extra: number;
  /** Wrong or extra notes that were marked for a second look. */
  flaggedWrong: number;
  flagged: number;
  bars: number;
  /** Bars where every note and every time is right. */
  perfectNotes: number;
  perfectTime: number;
}
export const empty = (): Tally => ({ sheets: 0, failed: 0, truth: 0, right: 0, missing: 0, extra: 0, flaggedWrong: 0, flagged: 0, bars: 0, perfectNotes: 0, perfectTime: 0 });

interface Token {
  key: string;
  bar: number;
  flagged: boolean;
}

/** Longest common run of notes, so one missed bar line doesn't count as a page of mistakes. */
function common(a: Token[], b: Token[]): { a: boolean[]; b: boolean[] } {
  const w = b.length + 1;
  const t = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = a[i].key === b[j].key ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const ra = a.map(() => false);
  const rb = b.map(() => false);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i].key === b[j].key) {
      ra[i++] = true;
      rb[j++] = true;
    } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return { a: ra, b: rb };
}

export function compare(chart: Chart, sheet: Sheet, result: TabConversion, tally: Tally): string[] {
  const notes: string[] = [];
  const key = (n: { string: number; fret: number; dead?: boolean }): string => `${n.string}/${n.dead ? 'x' : n.fret}`;
  const truth = chart.bars.flatMap((bar, b) => [...bar.notes].sort((x, y) => x.at - y.at || x.string - y.string).map((n): Token => ({ key: key(n), bar: b, flagged: false })));
  const read = sheet.bars.flatMap((_, b) => (result.timed[b]?.moments ?? []).flatMap((m) => [...m.notes].sort((x, y) => x.line - y.line).map((n): Token => ({ key: key({ string: n.line, fret: n.fret, dead: n.dead }), bar: b, flagged: !!n.doubt }))));
  const { a, b } = common(truth, read);
  tally.truth += truth.length;
  tally.right += a.filter(Boolean).length;
  tally.missing += a.filter((x) => !x).length;
  tally.extra += b.filter((x) => !x).length;
  tally.flagged += read.filter((r) => r.flagged).length;
  tally.flaggedWrong += read.filter((r, i) => r.flagged && !b[i]).length;
  truth.forEach((t, i) => !a[i] && notes.push(`bar ${t.bar + 1}: missing ${t.key}`));
  read.forEach((t, i) => !b[i] && notes.push(`bar ${t.bar + 1}: extra ${t.key}${t.flagged ? ' (flagged)' : ''}`));
  if (sheet.bars.length !== chart.bars.length) notes.push(`${sheet.bars.length} bars instead of ${chart.bars.length}`);
  chart.bars.forEach((bar, i) => {
    tally.bars++;
    const own = (result.timed[i]?.moments ?? []).flatMap((m) => m.notes.map((n) => ({ k: key({ string: n.line, fret: n.fret, dead: n.dead }), at: m.at })));
    const want = bar.notes.map((n) => ({ k: key(n), at: n.at }));
    const flat = (x: { k: string }[]): string => x.map((n) => n.k).sort().join(' ');
    const timed = (x: { k: string; at: number }[]): string => x.map((n) => `${n.at.toFixed(2)}:${n.k}`).sort().join(' ');
    if (flat(own) === flat(want)) {
      tally.perfectNotes++;
      if (timed(own) === timed(want)) tally.perfectTime++;
      else notes.push(`bar ${i + 1}: timing ${[...new Set(own.map((n) => n.at.toFixed(2)))].join(' ')} instead of ${[...new Set(want.map((n) => n.at.toFixed(2)))].sort().join(' ')}`);
    }
  });
  return notes;
}

const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(1)} %` : '–').padStart(8);
export const line = (name: string, t: Tally): string =>
  `${name.padEnd(16)}${String(t.sheets).padStart(4)}${String(t.failed).padStart(5)}  notes ${pct(t.right, t.truth)}  extra ${pct(t.extra, t.truth)}  bars: notes ${pct(t.perfectNotes, t.bars)}  +rhythm ${pct(t.perfectTime, t.bars)}  mistakes flagged ${t.flaggedWrong}/${t.extra}  flags on right notes ${pct(t.flagged - t.flaggedWrong, t.truth)}`;

if (process.argv[1]?.endsWith('score.ts')) {
  const folder = resolve(process.argv[2]);
  const has = (f: string): boolean => process.argv.includes(f);
  const value = (f: string): string => (has(f) ? process.argv[process.argv.indexOf(f) + 1] : '');
  const only = value('--only');
  const not = value('--not');
  const some = value('--pieces').split(',').filter(Boolean);
  const nets = loadNets();
  const list = (JSON.parse(readFileSync(join(folder, 'sheets.json'), 'utf8')) as { file: string; piece: string; kind: string; shown?: ChartBar['notes'][] }[]).filter((s) => s.file.includes(only) && !(not && s.file.includes(not)) && (!some.length || some.includes(s.piece)));
  const kinds = new Map<string, Tally>();
  const all = empty();
  let ms = 0;
  for (const [i, s] of list.entries()) {
    let chart = pieces.find((p) => p.id === s.piece)!;
    if (s.shown) chart = { ...chart, bars: chart.bars.map((b, k) => ({ ...b, notes: s.shown![k] ?? [] })) };
    const png = readPng(readFileSync(join(folder, s.file)));
    const picture = has('--photo') ? photo(png, new Rng(2000 + i)) : png;
    const t = kinds.get(s.kind) ?? empty();
    kinds.set(s.kind, t);
    const own = empty();
    own.sheets = 1;
    const t0 = performance.now();
    let notes: string[] = [];
    try {
      const { sheet } = readPicture(inkOf(picture.rgba, picture.w, picture.h), nets);
      notes = compare(chart, sheet, sheetToChart(sheet, { id: 'x', path: 'riffs' }), own);
    } catch (e) {
      own.failed = 1;
      own.truth = own.missing = chart.bars.reduce((a, b) => a + b.notes.length, 0);
      own.bars = chart.bars.length;
      notes = [(e as Error).message];
    }
    ms += performance.now() - t0;
    for (const k of Object.keys(own) as (keyof Tally)[]) {
      t[k] += own[k];
      all[k] += own[k];
    }
    if (has('--verbose') && notes.length) console.log(`${s.file}\n   ${notes.slice(0, 14).join('\n   ')}`);
  }
  console.log('kind          sheets fail');
  for (const [k, t] of [...kinds].sort()) console.log(line(k, t));
  console.log(line('all', all), ` ${(ms / list.length / 1000).toFixed(1)} s each`);
}
