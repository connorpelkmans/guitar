/**
 * Makes screenshots of a player from test sheets and checks how they are read: one line of the tab, cut off anywhere, the
 * bar being played marked, and a playback line somewhere on top. SYNTHETIC: drawn by this file, not by a real player.
 *   npx tsx tools/tabsheets/scrolling.ts <folder from make.ts> [--only regex] [--part 1/4] [--seed 1] [--verbose] [--save folder]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pieces } from '../../content/pieces';
import type { ChartBar } from '../../src/engine/chart';
import { barBeats } from '../../src/engine/chart';
import { Rng } from '../../src/engine/rng';
import { inkOf } from '../../src/tabs/image/bitmap';
import { readPicture } from '../../src/tabs/image/index';
import type { SheetBar } from '../../src/tabs/sheet';
import { sheetToChart } from '../../src/tabs/tochart';
import type { Rgba } from './photo';
import { readPng, writePng } from './png';
import { loadNets } from './score';

type Colour = [number, number, number];
export const LINES: { name: string; colour: Colour; see: number }[] = [
  { name: 'pale blue', colour: [120, 185, 220], see: 0.75 }, { name: 'blue', colour: [30, 110, 240], see: 1 }, { name: 'red', colour: [230, 40, 40], see: 1 },
  { name: 'green', colour: [40, 180, 90], see: 0.8 }, { name: 'orange', colour: [255, 150, 30], see: 0.9 }, { name: 'black', colour: [20, 20, 20], see: 1 },
];

/** Part of a sheet with the look of a player: `marked` is a stretch with a coloured background, `line` the playback line. */
export function screenshot(from: Rgba, box: { x0: number; x1: number; y0: number; y1: number }, look: { marked?: [number, number]; line?: { x: number; w: number; colour: Colour; see: number; y0: number; y1: number }; dark?: boolean }): Rgba {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x + box.x0;
    const sy = y + box.y0;
    const inside = sx >= 0 && sy >= 0 && sx < from.w && sy < from.h;
    const { line, marked } = look;
    for (let c = 0; c < 3; c++) {
      const see = inside ? from.rgba[(sy * from.w + sx) * 4 + 3] / 255 : 0;
      let v = 255 * (1 - see) + (inside ? from.rgba[(sy * from.w + sx) * 4 + c] : 0) * see;
      if (look.dark) v = 25 + (255 - v) * 0.85;
      if (marked && sx >= marked[0] && sx < marked[1]) v = look.dark ? Math.min(255, v + [0, 12, 30][c]) : (v * [250, 250, 215][c]) / 255;
      if (line && sx >= line.x && sx < line.x + line.w && sy >= line.y0 && sy < line.y1) v = v * (1 - line.see) + (look.dark && line.colour[0] === 20 ? 235 : line.colour[c]) * line.see;
      rgba[(y * w + x) * 4 + c] = v;
    }
    rgba[(y * w + x) * 4 + 3] = 255;
  }
  return { w, h, rgba };
}

const flag = (f: string, or = ''): string => (process.argv.includes(f) ? process.argv[process.argv.indexOf(f) + 1] : or);

if (process.argv[1]?.endsWith('scrolling.ts')) {
  const folder = resolve(process.argv[2]);
  const [part, parts] = flag('--part', '1/1').split('/').map(Number);
  const save = flag('--save');
  if (save) mkdirSync(save, { recursive: true });
  const nets = loadNets();
  const list = (JSON.parse(readFileSync(join(folder, 'sheets.json'), 'utf8')) as { file: string; piece: string; kind: string; shown?: ChartBar['notes'][] }[])
    .filter((s) => new RegExp(flag('--only', '(gp-tab|gp-serif|lily-plain|lily-tab|muse-tab)')).test(s.file) && !s.file.includes('typed')).filter((_, i) => i % parts === part - 1);
  const sum = new Map<string, { n: number; count: number; bars: number; notes: number; time: number; cut: number; cutTime: number; failed: number }>();
  for (const [i, s] of list.entries()) {
    const rng = new Rng(Number(flag('--seed', '1')) * 1000 + part * 100 + i);
    const png = readPng(readFileSync(join(folder, s.file)));
    const chart = pieces.find((p) => p.id === s.piece)!;
    const truth = chart.bars.map((b, k) => ({ ...b, notes: s.shown?.[k] ?? b.notes }));
    let whole: SheetBar[];
    try {
      whole = readPicture(inkOf(png.rgba, png.w, png.h), nets).sheet.bars;
    } catch {
      continue;
    }
    if (whole.length !== truth.length) continue;
    // One line of the sheet.
    const rows: number[][] = [];
    whole.forEach((b, k) => (k > 0 && !b.head ? rows[rows.length - 1].push(k) : rows.push([k])));
    const long = rows.filter((r) => r.length > 2);
    if (long.length === 0) continue;
    const row = rng.pick(long);
    const first = whole[row[0]].box!;
    const last = whole[row[row.length - 1]].box!;
    const tall = first.h;
    // It starts in the first bar shown and ends in the last one.
    const x0 = Math.round(first.x + first.w * rng.range(0.15, 0.7));
    const x1 = Math.round(last.x + last.w * rng.range(0.25, 0.8));
    if (x1 - x0 < tall * 2) continue;
    const box = { x0, x1, y0: Math.round(first.y - tall * 0.55), y1: Math.round(first.y + tall * 1.35) };
    const played = whole[rng.pick(row.slice(1, -1))].box!;
    const look = LINES[i % LINES.length];
    const line = { x: Math.round(Math.max(x0 + 20, played.x + played.w * rng.range(0.1, 0.9))), w: Math.max(2, Math.round(tall * rng.range(0.012, 0.035))), colour: look.colour, see: look.see, y0: Math.round(first.y - tall * 0.35), y1: Math.round(first.y + tall * 1.1) };
    const dark = i % 4 === 3;
    const shot = screenshot(png, box, { line, dark, ...(i % 3 ? { marked: [played.x, played.x + played.w] as [number, number] } : {}) });
    if (save) writeFileSync(join(save, s.file), writePng(shot.rgba.filter((_, k) => k % 4 !== 3), shot.w, shot.h, 3));
    const t = sum.get(look.name) ?? { n: 0, count: 0, bars: 0, notes: 0, time: 0, cut: 0, cutTime: 0, failed: 0 };
    sum.set(look.name, t);
    t.n++;
    const bad: string[] = [];
    try {
      const { sheet } = readPicture(inkOf(shot.rgba, shot.w, shot.h), nets);
      const c = sheetToChart(sheet, { id: 'x', path: 'riffs' });
      // Bars in view, with the notes whose numbers are in view. The playback line may hide one: that isn't counted.
      const want = row.map((k) => ({ k, notes: truth[k].notes })).filter(({ k }) => whole[k].box!.x + whole[k].box!.w > x0 && whole[k].box!.x < x1);
      const middle = (b: SheetBar): number => b.box!.x + b.box!.w / 2 + x0;
      for (const { k } of want) {
        const b = whole[k].box!;
        const edge = b.x < x0 || b.x + b.w > x1 + 1;
        const own = sheet.bars.map((q, j) => ({ q, j })).filter(({ q }) => middle(q) > b.x && middle(q) < b.x + b.w);
        const seen = whole[k].notes.filter((n) => n.box!.x > x0 + 2 && n.box!.x + n.box!.w < x1 - 2).length;
        if (edge) {
          if (seen === 0) continue;
          t.cut++;
        } else t.bars++;
        if (own.length !== 1) {
          bad.push(`bar ${k + 1}${edge ? ' (cut)' : ''}: read as ${own.length} bars`);
          continue;
        }
        const got = c.timed[own[0].j].moments;
        const full = barBeats(chart, truth[k]);
        const all = truth[k].notes.map((n) => ({ at: n.at, key: `${n.string}/${n.dead ? 'x' : n.fret}` })).sort((a, q) => a.at - q.at);
        const ats = [...new Set(all.map((n) => n.at))];
        const flat = got.flatMap((m) => m.notes.map((n) => `${n.line}/${n.dead ? 'x' : n.fret}`));
        if (!edge) {
          const okNotes = [...flat].sort().join() === all.map((n) => n.key).sort().join();
          const okTime = okNotes && got.map((m) => m.at.toFixed(2)).join() === ats.map((x) => x.toFixed(2)).join();
          if (okNotes) t.notes++;
          else bad.push(`bar ${k + 1}: ${flat.join(' ')} instead of ${all.map((n) => n.key).join(' ')}`);
          if (okTime) t.time++;
          else if (okNotes) bad.push(`bar ${k + 1}: ${got.map((m) => m.at.toFixed(2)).join(' ')} instead of ${ats.map((x) => x.toFixed(2)).join(' ')}`);
        } else {
          // Steps between the notes in view, and to the next bar where that is in view.
          const left = b.x < x0;
          const some = left ? ats.slice(ats.length - got.length) : ats.slice(0, got.length);
          const steps = (xs: number[], end: number): string => xs.map((x, q) => (xs[q + 1] ?? end) - x).slice(0, left ? undefined : -1).map((x) => x.toFixed(2)).join(' ');
          const mine = steps(got.map((m) => m.at), (got.at(-1)?.at ?? 0) + (got.at(-1)?.len ?? 0));
          if (mine === steps(some, full)) t.cutTime++;
          else bad.push(`bar ${k + 1} (cut): steps ${mine} instead of ${steps(some, full)}`);
        }
      }
      const there = want.filter(({ k }) => whole[k].notes.some((n) => n.box!.x > x0 + 2 && n.box!.x + n.box!.w < x1 - 2)).length;
      if (sheet.bars.filter((b) => b.notes.length).length === there) t.count++;
      else bad.push(`${sheet.bars.length} bars instead of ${there}`);
    } catch (e) {
      t.failed++;
      bad.push((e as Error).message);
    }
    if (process.argv.includes('--verbose') && bad.length) console.log(`${s.file} (${look.name}${dark ? ', dark' : ''})\n   ${bad.join('\n   ')}`);
  }
  for (const [name, t] of sum) console.log(['SUM', name, t.n, t.failed, t.count, t.bars, t.notes, t.time, t.cut, t.cutTime].join('\t'));
}
