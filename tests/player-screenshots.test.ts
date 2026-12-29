/** Screenshots of a tab that scrolls by: a playback line on top, a marked bar, cut off anywhere. SYNTHETIC, made from our own sheets. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { pieces } from '../content/pieces';
import { inkOf } from '../src/tabs/image/bitmap';
import { withoutCursor } from '../src/tabs/image/cursor';
import { readPicture, type PictureResult } from '../src/tabs/image/index';
import { sheetToChart } from '../src/tabs/tochart';
import type { Rgba } from '../tools/tabsheets/photo';
import { readPng } from '../tools/tabsheets/png';
import { loadNets } from '../tools/tabsheets/score';
import { LINES, screenshot } from '../tools/tabsheets/scrolling';

const nets = loadNets();
const load = (name: string): Rgba => readPng(readFileSync(new URL(`fixtures/sheets/${name}.png`, import.meta.url)));
const read = (p: Rgba): PictureResult => readPicture(inkOf(p.rgba, p.w, p.h), nets);
const timed = (r: PictureResult): string[] => sheetToChart(r.sheet, { id: 'x', path: 'riffs' }).chart!.bars.map((b) => b.notes.map((n) => `${n.at}:${n.string}/${n.dead ? 'x' : n.fret}`).sort().join(' '));
const truth = (id: string): string[] => pieces.find((p) => p.id === id)!.bars.map((b) => b.notes.map((n) => `${n.at}:${n.string}/${n.dead ? 'x' : n.fret}`).sort().join(' '));

describe('screenshots of a player', () => {
  const sheet = load('k1-ode-to-joy.gp-tab');
  const bars = read(sheet).sheet.bars.map((b) => b.box!);
  const [second, third, fourth] = [bars[1], bars[2], bars[3]];
  const gap = second.h / 7;
  const look = { x: Math.round(third.x + third.w * 0.36), w: 3, y0: Math.round(third.y - gap * 2), y1: Math.round(third.y + third.h + gap) };

  // The line was once taken for a bar line. That made two bars out of one, and every note after it came at the wrong time.
  test.each(LINES)('a $name playback line is no bar line', ({ name, colour, see }) => {
    // Nothing shines through a black one, so that one stands between two numbers.
    const line = { ...look, colour, see, ...(name === 'black' ? { x: look.x + Math.round(third.w * 0.09) } : {}) };
    for (const dark of [false, true]) {
      const shot = screenshot(sheet, { x0: Math.round(second.x - 2), x1: Math.round(fourth.x + fourth.w + 4), y0: Math.round(second.y - gap * 3), y1: Math.round(second.y + second.h + gap * 2) }, { line, marked: [third.x, third.x + third.w], dark });
      const r = read(shot);
      expect(timed(r), dark ? 'dark' : 'light').toEqual(truth('k1-ode-to-joy').slice(1, 4));
      expect(r.sheet.remarks.some((q) => /playback line/.test(q))).toBe(true);
    }
  });

  test('bars cut off at the edges are only as long as what can be seen of them', () => {
    const own = pieces.find((p) => p.id === 'k1-ode-to-joy')!;
    expect(own.bars[1].notes.map((n) => n.at)).toEqual([0, 1, 2, 3]);
    const box = { x0: Math.round(second.x + second.w * 0.5), x1: Math.round(fourth.x + fourth.w * 0.3), y0: Math.round(second.y - gap * 3), y1: Math.round(second.y + second.h + gap * 2) };
    const c = sheetToChart(read(screenshot(sheet, box, { line: { ...look, colour: LINES[0].colour, see: 0.7 } })).sheet, { id: 'x', path: 'riffs' });
    expect(c.chart!.bars).toHaveLength(3);
    const [a, b, z] = c.chart!.bars;
    expect(a.notes.map((n) => n.at)).toEqual([0, 1]);
    expect(a.meter).toEqual([2, 4]);
    expect(b.notes.map((n) => n.at)).toEqual([0, 1, 2, 3]);
    expect(z.meter![0]).toBeLessThan(4);
    expect(c.remarks.find((r) => /cuts this bar off/.test(r.text))?.bars).toEqual([1, 3]);
  });

  test('a sheet printed in colour keeps its bar lines, and pictures without such a line stay as they are', () => {
    expect(withoutCursor(sheet.rgba, sheet.w, sheet.h)).toBe(sheet.rgba);
    const blue = { ...sheet, rgba: Uint8Array.from(sheet.rgba, (v, i) => (i % 4 === 2 ? 255 - (255 - v) * 0.2 : v)) };
    expect(timed(read(blue))).toEqual(timed(read(sheet)));
    expect(read(blue).sheet.remarks.some((q) => /playback line/.test(q))).toBe(false);
  });
});

describe('slurs and slides', () => {
  // On small sheets the lines of the staff themselves were taken for slurs, and one slur over three notes for none at all.
  test.each(['r5-legato.lily-plain', 'r5-legato.gp-tab', 'r6-slides.lily-plain'])('%s: found where they are, and nowhere else', (name) => {
    const own = pieces.find((p) => p.id === name.split('.')[0])!;
    const how = (n: { hammerOn?: boolean; pullOff?: boolean; slide?: boolean; hammer?: boolean; pull?: boolean }): string => (n.hammerOn || n.hammer ? 'h' : n.pullOff || n.pull ? 'p' : n.slide ? 's' : '-');
    const got = read(load(name)).sheet.bars.map((b) => [...b.notes].sort((a, z) => a.x - z.x).map(how).join(''));
    const want = own.bars.map((b) => [...b.notes].sort((a, z) => a.at - z.at).map(how).join(''));
    expect(got).toEqual(want);
  });

  test('one slur over three numbers', () => {
    const p = load('k1-ode-to-joy.gp-tab');
    const { bars } = read(p).sheet;
    const at = bars.flatMap((b) => b.notes.map((_, i) => b.notes.slice(i, i + 3))).find(([a, b, c]) => c && a.line === b.line && b.line === c.line && a.fret !== b.fret && b.fret !== c.fret && a.fret !== c.fret)
      ?? bars.flatMap((b) => b.notes.map((_, i) => b.notes.slice(i, i + 3))).find(([a, b, c]) => c && a.line === b.line && b.line === c.line && a.fret !== b.fret && b.fret !== c.fret)!;
    const [a, , c] = at.map((n) => n.box!);
    const x0 = a.x + a.w / 2;
    const x1 = c.x + c.w / 2;
    const gap = a.h / 1.1;
    for (let x = Math.ceil(x0); x < x1; x += 0.25) {
      const f = (x - x0) / (x1 - x0);
      const y = a.y + a.h / 2 - gap * (0.6 + 0.5 * (4 * f * (1 - f)) ** 0.75);
      const thick = 0.5 + 1.2 * Math.sin(Math.PI * f);
      for (let d = -thick; d <= thick; d += 0.5) for (let q = 0; q < 3; q++) p.rgba[(Math.round(y + d) * p.w + Math.round(x)) * 4 + q] = 20;
    }
    const marked = read(p).sheet.bars.flatMap((b) => b.notes).filter((n) => n.hammer || n.pull);
    expect(marked.map((n) => Math.round(n.box!.x))).toEqual(at.slice(1).map((n) => Math.round(n.box!.x)));
  });
});
