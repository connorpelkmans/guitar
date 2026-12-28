/** Pictures of our own pieces in ordinary notes, for one guitar and for a whole band. SYNTHETIC: clean renders, no photos. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { pieces } from '../content/pieces';
import { inkOf } from '../src/tabs/image/bitmap';
import { readPicture, type PictureResult } from '../src/tabs/image/index';
import { likely, partsOf, type ScorePart } from '../src/tabs/image/score';
import { USUAL } from '../src/tabs/sheet';
import { sheetToChart } from '../src/tabs/tochart';
import { bandOf, type Band } from '../tools/tabsheets/band';
import { shrink, type Rgba } from '../tools/tabsheets/photo';
import { readPng } from '../tools/tabsheets/png';
import { loadNets } from '../tools/tabsheets/score';

const nets = loadNets();
const load = (name: string): Rgba => readPng(readFileSync(new URL(`fixtures/notes/${name}.png`, import.meta.url)));
const read = (p: Rgba): PictureResult => readPicture(inkOf(p.rgba, p.w, p.h), nets);
/** What was printed. `seed` is the one the sheet was made with. */
const printed = (name: string, seed = 0): Band['parts'] => bandOf(pieces.find((p) => p.id === name.split('.')[0])!, name.includes('.band'), seed)!.parts.filter((p) => p.clef !== 'P');
const line = (notes: readonly { at: number; midi: number }[]): string => notes.map((n) => `${n.at.toFixed(2)} ${n.midi}`).sort().join(', ');
const heard = (p: ScorePart): string[] => p.sheet.bars.map((_, b) => line(p.heard.filter((n) => n.bar === b)));

describe('pictures of ordinary notes', () => {
  // Two voices in 6/8; ties, flags and a pickup bar; a bass under a melody.
  test.each(['s6-greensleeves.solo-lily', 'k7-johnny.solo-muse', 'p6-travis.solo-muse'])('%s: every note, when it starts and how high it is', (name) => {
    const r = read(load(name));
    expect(r.kind).toBe('notes');
    const parts = partsOf([r.notes!]);
    expect(parts).toHaveLength(1);
    expect(heard(parts[0])).toEqual(printed(name)[0].truth.map(line));
  });

  // From fixtures/notes/two-voices.ly.
  test('heads that belong to two voices, a sextuplet, and a 3 that is a finger', () => {
    const [part] = partsOf([read(load('two-voices')).notes!]);
    const run = (from: number, step: number, notes: number[]): { at: number; midi: number }[] => notes.map((midi, i) => ({ at: from + i * step, midi }));
    expect(heard(part)).toEqual([
      run(0, 0.5, [57, 60]),
      [...run(0, 0.25, [53, 57, 60, 65, 60, 57, 53, 57, 60, 65, 60, 57]), ...run(1, 1, [53, 53])],
      run(0, 0.5, [50, 57, 65, 57, 62, 57]),
      [...run(0.5, 0.5, [57, 64, 57, 61, 57]), ...run(0, 1, [45]), ...run(1.5, 0.5, [45, 45])],
      [...run(0, 1 / 6, [65, 64, 62, 60, 58, 57]), { at: 1, midi: 55 }, { at: 1.75, midi: 57 }, ...run(2, 0.5, [58, 57]), { at: 0, midi: 46 }, ...run(1, 1, [48, 48])],
      [{ at: 0, midi: 53 }, { at: 0, midi: 41 }],
    ].map(line));
    // The grace note in the last bar.
    expect(part.sheet.remarks).toEqual(['Small grace notes aren\'t played. I left out one.']);
    expect(part.sheet.meter).toEqual([3, 4]);
    expect(part.sheet.bars.map((b) => b.meter)).toEqual([[1, 4], undefined, undefined, undefined, undefined, [2, 4]]);
  });

  test('the frets that are chosen sound like the notes on the page', () => {
    const { sheet } = read(load('p6-travis.solo-muse'));
    const { chart } = sheetToChart(sheet, { id: 'x', path: 'fingerstyle' });
    const sounds = chart!.bars.map((b) => line(b.notes.map((n) => ({ at: n.at, midi: USUAL[6][n.string - 1] + n.fret }))));
    expect(sounds).toEqual(printed('p6-travis')[0].truth.map(line));
  });

  describe('a whole band on one page', () => {
    const name = 'g1-neon-sign.band-lily';
    const want = printed(name, 1);

    test('each instrument gets its own notes, and the drums stay out', () => {
      const parts = partsOf([read(load(name)).notes!]);
      expect(parts.map((p) => p.sheet.bars.length)).toEqual(want.map((p) => p.truth.length));
      parts.forEach((p, i) => expect(heard(p), want[i].name).toEqual(want[i].truth.map(line)));
      expect(parts.every((p) => p.label)).toBe(true);
      // The first guitar, not the singer and not the bass.
      expect(want[likely(parts)].name).toBe('Guitar 1');
    });

    test('one short bar in the last line, where the notes of all parts stand right above each other', () => {
      const parts = partsOf([read(load('f3-first-frets.band-gp')).notes!]);
      parts.forEach((p, i) => expect(heard(p)).toEqual(printed('f3-first-frets.band', 0)[i].truth.map(line)));
      expect(parts).toHaveLength(4);
    });

    test('in small print, with six pixels between the lines', () => {
      const parts = partsOf([read(shrink(load(name), 0.83)).notes!]);
      expect(parts).toHaveLength(want.length);
      const right = parts.flatMap((p, i) => heard(p).map((b, k) => b === line(want[i].truth[k])));
      expect(right.filter((v) => v).length / right.length).toBeGreaterThan(0.9);
    });
  });
});
