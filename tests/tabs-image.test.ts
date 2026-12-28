/** Pictures of our own pieces, printed by three music programs or typed. SYNTHETIC: clean renders, no photos. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { pieces } from '../content/pieces';
import { Rng } from '../src/engine/rng';
import { inkOf } from '../src/tabs/image/bitmap';
import { readPicture } from '../src/tabs/image/index';
import { findStaves } from '../src/tabs/image/staves';
import { readTyped } from '../src/tabs/image/typed';
import type { TextPiece } from '../src/tabs/pdftext';
import { SheetError, USUAL } from '../src/tabs/sheet';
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

  // Each of these was once misread: chords and half notes taken for time signatures, crowded strings or strings under beams
  // not taken for lines, a row of dashes taken for a string, a long screenshot shrunk too far, ...
  test.each(['q3-half-past-summer.lily-tab', 'q5-glass-elevator.typed-courier', 'q2-city-on-mute.typed-dark', 'q2-city-on-mute.gp-both', 'f7-changes.gp-tab', 'g5-fire-exit.lily-plain', 'k3-silent-night.lily-tab', 'f8-strumming.typed-small', 'f8-strumming.muse-both', 'k1-ode-to-joy.muse-both'])('%s: every note in its bar', (name) => {
    const { sheet } = read(name);
    const own = pieces.find((p) => p.id === name.split('.')[0])!;
    if (name.includes('.muse')) expect(pitches(sheet.bars)).toEqual(pitches(own.bars));
    else expect(notesOf(sheet.bars)).toEqual(truth(own.id));
    // ... and note heads for beams, or a full first bar for a pickup.
    if (!name.includes('.muse')) return;
    const { timed } = sheetToChart(sheet, { id: 'x', path: 'riffs' });
    timed.forEach((bar, i) => expect(bar.moments.map((m) => m.at), `bar ${i + 1}`).toEqual([...new Set(own.bars[i].notes.map((n) => n.at))].sort((a, b) => a - b)));
  });

  // Tab websites print thin grey lines, often on a dark page. Bar lines were missed there, and a stem without a number, which
  // means that the note before it goes on, was not counted: right notes, wrong rhythm.
  test.each(['g1-neon-sign.site-dark', 'r8-full-speed.site-dark', 'h6-perfect.site-light'])('%s: held notes and pale bar lines', (name) => {
    const { sheet } = read(name);
    const own = pieces.find((p) => p.id === name.split('.')[0])!;
    expect(notesOf(sheet.bars)).toEqual(truth(own.id));
    const { timed } = sheetToChart(sheet, { id: 'x', path: 'riffs' });
    timed.forEach((bar, i) => expect(bar.moments.map((m) => m.at), `bar ${i + 1}`).toEqual([...new Set(own.bars[i].notes.map((n) => n.at))].sort((a, b) => a - b)));
  });

  test('chord names of the line below are no stems', () => {
    const own = pieces.find((p) => p.id === 'h5-shape')!;
    const { timed } = sheetToChart(read('h5-shape.lily-plain').sheet, { id: 'x', path: 'riffs' });
    timed.forEach((bar, i) => expect(bar.moments.map((m) => m.at), `bar ${i + 1}`).toEqual([...new Set(own.bars[i].notes.map((n) => n.at))].sort((a, b) => a - b)));
  });

  test('seven strings, with "P.M." dashes right above that look like a line', () => {
    const { sheet } = read('q5-glass-elevator.gp-seven');
    expect(sheet.bars.length).toBe(33);
    expect(sheet.tuning?.length).toBe(7);
  });

  test('stems that cross the lines: half notes have two, dotted ones a dot', () => {
    const own = pieces.find((p) => p.id === 'h5-shape')!;
    const { timed } = sheetToChart(read('h5-shape.lily-tab').sheet, { id: 'x', path: 'riffs' });
    timed.forEach((bar, i) => expect(bar.moments.map((m) => m.at), `bar ${i + 1}`).toEqual([...new Set(own.bars[i].notes.map((n) => n.at))].sort((a, b) => a - b)));
  });

  test('a "1" in a blurred stack of numbers is no stem', () => {
    const p = photo(load('h4-counting.lily-tab'), new Rng(2003));
    const { sheet } = readPicture(inkOf(p.rgba, p.w, p.h), nets);
    expect(notesOf(sheet.bars)).toEqual(truth('h4-counting'));
  });

  test('repeat signs with first and second endings', () => {
    const signs = (name: string): string => read(name).sheet.bars.map((b) => (b.repeatStart ? ':' : '') + b.notes.length + (b.endings ? `e${b.endings.toString(2)}` : '') + (b.repeatEnd ? ':' : '')).join(' ');
    expect(signs('repeats.muse')).toBe(':4 4e1: 4e10 4 :4 4:');
    expect(signs('repeats.gp')).toBe(':4 4e1: 4e10 4 :4 4:');
    // Three systems with the same music: numbers only, with notes above, and with stems. "1.2." is played twice.
    expect(signs('repeats.lily')).toBe(Array(3).fill('4 5: :4 2e11: 1e100 4 1').join(' '));
    const { order } = sheetToChart(read('repeats.muse').sheet, { id: 'x', path: 'riffs' });
    expect(order).toEqual([0, 1, 0, 2, 3, 4, 5, 4, 5]);
  });

  test.each(['g3-iron-stairs.gp-stems', 'g1-neon-sign.lily-tab', 'r7-bends.muse-both', 'k1-ode-to-joy.gp-tab'])('%s: no repeat signs where there are none', (name) => {
    expect(read(name).sheet.bars.some((b) => b.repeatStart || b.repeatEnd || b.endings)).toBe(false);
  });

  test('a short last line belongs to the sheet, chord diagrams do not', () => {
    const boxes = new Uint8Array(900 * 300 * 4).fill(255);
    const dark = (x: number, y: number): void => void [0, 1, 2].forEach((c) => (boxes[(y * 900 + x) * 4 + c] = 0));
    for (let k = 0; k < 4; k++) for (let line = 0; line < 6; line++) for (let d = 0; d < 110; d++) for (const t of [0, 1]) {
      dark(60 + k * 210 + line * 22 + t, 90 + d);
      if (line < 5) dark(60 + k * 210 + d, 90 + line * 27 + t);
      // Turned round, they are six level lines.
      dark(60 + k * 210 + d, 90 + line * 22 + t);
    }
    expect(() => readPicture(inkOf(boxes, 900, 300), nets)).toThrow();
  });

  test('a crooked photo of a typed tab', () => {
    const p = photo(load('g1-neon-sign.typed-light'), new Rng(1500));
    const { sheet } = readPicture(inkOf(p.rgba, p.w, p.h), nets);
    expect(notesOf(sheet.bars)).toEqual(truth('g1-neon-sign'));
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

  test('a PDF fills in numbers the picture did not give away', () => {
    const name = 'g3-iron-stairs.gp-stems';
    // As if a PDF had every number of the sheet as text, and some of them were covered in the picture.
    const p = load(name);
    const all = readPicture(inkOf(p.rgba, p.w, p.h), nets).sheet.bars.flatMap((b) => b.notes);
    const text: TextPiece[] = all.map((n) => ({ str: String(n.fret), x: n.box!.x + n.box!.w * 0.2, y: n.box!.y + n.box!.h * 0.8, w: n.box!.w * 0.6, h: n.box!.h * 0.8 }));
    for (const n of [all[1], all[7]]) for (let y = Math.floor(n.box!.y); y < n.box!.y + n.box!.h; y++) for (let x = Math.floor(n.box!.x - 1); x < n.box!.x + n.box!.w + 1; x++) p.rgba.fill(255, (y * p.w + x) * 4, (y * p.w + x) * 4 + 4);
    expect(readPicture(inkOf(p.rgba, p.w, p.h), nets).sheet.bars.flatMap((b) => b.notes).length).toBe(all.length - 2);
    const small = { str: '3', x: all[1].box!.x + all[1].box!.w * 1.6, y: all[1].box!.y + all[1].box!.h * 0.5, w: 3, h: 6 };
    expect(notesOf(readPicture(inkOf(p.rgba, p.w, p.h), nets, 0, [...text, small]).sheet.bars)).toEqual(truth('g3-iron-stairs'));
  });

  test('lines that hang on a frame, with no characters: not typed, and no crash', () => {
    // Everything here hangs on one tall frame, so nothing is left once the edges of the page are taken out.
    const [w, h] = [640, 200];
    const data = new Uint8Array(w * h);
    const dot = (x: number, y: number): void => void (data[y * w + x] = 255);
    for (let y = 10; y < 190; y++) for (let k = 0; k < 4; k++) dot(20 + k, y);
    for (let line = 0; line < 6; line++) for (let x = 20; x < 620; x++) {
      dot(x, 60 + line * 16);
      if (x % 8 < 5) dot(x, 61 + line * 16);
    }
    const ink = { w, h, data };
    const staves = findStaves(ink);
    expect(staves).toHaveLength(1);
    expect(readTyped(ink, staves, nets.mono)).toBeNull();
    expect(() => readPicture(ink, nets)).toThrow(SheetError);
  });
});
