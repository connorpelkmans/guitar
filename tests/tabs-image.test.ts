/** Pictures of our own pieces, printed by three music programs or typed. SYNTHETIC: clean renders, no photos. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { pieces } from '../content/pieces';
import { Rng } from '../src/engine/rng';
import { inkOf } from '../src/tabs/image/bitmap';
import { readPicture } from '../src/tabs/image/index';
import type { TextPiece } from '../src/tabs/pdftext';
import { USUAL } from '../src/tabs/sheet';
import { sheetToChart } from '../src/tabs/tochart';
import { photo } from '../tools/tabsheets/photo';
import { readPng } from '../tools/tabsheets/png';
import { loadNets } from '../tools/tabsheets/score';

const nets = loadNets();
const load = (name: string): ReturnType<typeof readPng> => readPng(readFileSync(new URL(`fixtures/sheets/${name}.png`, import.meta.url)));
const read = (name: string, pieces?: TextPiece[]): ReturnType<typeof readPicture> => {
  const p = load(name);
  return readPicture(inkOf(p.rgba, p.w, p.h), nets, 0, pieces);
};
const notesOf = (bars: readonly { notes: readonly { line?: number; string?: number; fret: number }[] }[], down = 0): string[] =>
  bars.map((b) => b.notes.map((n) => `${(n.line ?? n.string)! + down}/${n.fret}`).sort().join(' '));
const pitches = (bars: Parameters<typeof notesOf>[0]): number[][] => bars.map((b) => b.notes.map((n) => USUAL[6][(n.line ?? n.string)! - 1] + n.fret).sort((x, y) => x - y));
const truth = (id: string, down = 0): string[] => notesOf(pieces.find((p) => p.id === id)!.bars, down);

describe('pictures of tabs', () => {
  // MuseScore chose other strings for some notes of its sheet, so there the pitches are compared.
  test.each(['g3-iron-stairs.gp-stems', 'g1-neon-sign.lily-tab', 'r7-bends.muse-both', 'r7-bends.gp-both', 'k1-ode-to-joy.gp-tab', 'g1-neon-sign.typed-light', 'r7-bends.typed-dark'])('%s: every note in its bar, and the tempo', (name) => {
    const { sheet } = read(name);
    const id = name.split('.')[0];
    const own = pieces.find((p) => p.id === id)!;
    if (name.includes('.muse')) expect(pitches(sheet.bars)).toEqual(pitches(own.bars));
    else expect(notesOf(sheet.bars)).toEqual(truth(id));
    expect(sheet.bpm).toBe(own.bpm);
  });

  test('note lengths come from the stems', () => {
    const own = pieces.find((p) => p.id === 'g3-iron-stairs')!;
    const { timed, meter } = sheetToChart(read('g3-iron-stairs.gp-stems').sheet, { id: 'x', path: 'riffs' });
    expect(meter).toEqual(own.meter);
    timed.forEach((bar, i) => expect(bar.moments.map((m) => m.at)).toEqual([...new Set(own.bars[i].notes.map((n) => n.at))].sort((a, b) => a - b)));
  });

  test('four lines are a bass', () => {
    const { sheet } = read('g3-iron-stairs.gp-bass');
    expect(sheet.tuning).toEqual(USUAL[4]);
    expect(notesOf(sheet.bars)).toEqual(truth('g3-iron-stairs', -2));
  });

  test('a crooked photo of a sheet', () => {
    const p = photo(load('g3-iron-stairs.gp-stems'), new Rng(1500));
    const { sheet } = readPicture(inkOf(p.rgba, p.w, p.h), nets);
    expect(notesOf(sheet.bars)).toEqual(truth('g3-iron-stairs'));
  });

  test('a picture without a tab says so', () => {
    const blank = new Uint8Array(400 * 300 * 4).fill(255);
    expect(() => readPicture(inkOf(blank, 400, 300), nets)).toThrow(/can’t find the lines of a tab/);
  });

  test('a PDF adds its own words and numbers', () => {
    const plain = read('k1-ode-to-joy.gp-tab');
    const box = plain.sheet.bars[0].notes[0].box!;
    const pieces: TextPiece[] = [
      { str: 'Ode to Something', x: 300, y: 60, w: 200, h: 30 }, { str: 'Capo 2', x: 60, y: 90, w: 60, h: 12 }, { str: 'Tuning: Drop D', x: 60, y: 105, w: 90, h: 12 },
      { str: '7', x: box.x, y: box.y + box.h * 0.8, w: box.w, h: box.h * 0.8 },
    ];
    const { sheet } = read('k1-ode-to-joy.gp-tab', pieces);
    expect(sheet.title).toBe('Ode to Something');
    expect(sheet.capo).toBe(2);
    expect(sheet.tuning?.at(-1)).toBe(38);
    expect(sheet.bars[0].notes[0].fret).toBe(7);
  });
});
