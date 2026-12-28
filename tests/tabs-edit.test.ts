import { describe, expect, it } from 'vitest';
import { detect, rtfText, wordText } from '../src/app/importer/detect';
import { addNote, confirmNote, doubts, moveNote, removeNote, setNote, shiftMoment } from '../src/tabs/edit';
import { pageText, type TextPiece } from '../src/tabs/pdftext';
import type { Sheet } from '../src/tabs/sheet';
import { readTextTab } from '../src/tabs/text';
import { sheetToChart } from '../src/tabs/tochart';

const TAB = `e|-----0---|---------|
B|---1---1-|---3-----|
G|-0-------|-----0---|
D|---------|---------|
A|-3-------|---------|
E|---------|-3-----3-|`;
const opts = { id: 'x', path: 'riffs' as const };
const timed = (s: Sheet): ReturnType<typeof sheetToChart>['timed'] => sheetToChart(s, opts).timed;
const read = (s: Sheet, bar: number): string[] => sheetToChart(s, opts).chart!.bars[bar].notes.map((n) => `${n.at}:${n.string}/${n.dead ? 'x' : n.fret}`);

describe('correcting what was read', () => {
  const sheet = readTextTab(TAB);
  it('starts from the tab', () => expect(read(sheet, 0)).toEqual(['0:3/0', '0:5/3', '1:2/1', '2:1/0', '3:2/1']));

  it('changes a fret and leaves everything else alone', () => {
    const next = setNote(sheet, timed(sheet)[0], { bar: 0, moment: 1, line: 2 }, { fret: 3 });
    expect(read(next, 0)).toEqual(['0:3/0', '0:5/3', '1:2/3', '2:1/0', '3:2/1']);
    expect(read(next, 1)).toEqual(read(sheet, 1));
    expect(read(sheet, 0)[2]).toBe('1:2/1');
  });

  it('removes, adds and moves notes', () => {
    let s = removeNote(sheet, timed(sheet)[0], { bar: 0, moment: 2, line: 1 });
    expect(read(s, 0)).toEqual(['0:3/0', '0:5/3', '1:2/1', '3:2/1']);
    const added = addNote(s, timed(s)[0], 0, 4, 1.52, 2);
    expect(added.spot).toEqual({ bar: 0, moment: 2, line: 4 });
    s = added.sheet;
    expect(read(s, 0)).toEqual(['0:3/0', '0:5/3', '1:2/1', '1.5:4/2', '3:2/1']);
    // Next to an existing note it joins that moment.
    s = addNote(s, timed(s)[0], 0, 1, 1.05, 0).sheet;
    expect(read(s, 0)).toContain('1:1/0');
    const moved = moveNote(s, timed(s)[0], { bar: 0, moment: 1, line: 1 }, 1);
    // String 2 is taken, so it goes on to string 3.
    expect(moved.spot.line).toBe(3);
  });

  it('moves notes in time, but not past their neighbours', () => {
    let s = shiftMoment(sheet, timed(sheet)[0], { bar: 0, moment: 1, line: 2 }, 0.5, 4);
    expect(read(s, 0)).toContain('1.5:2/1');
    s = shiftMoment(s, timed(s)[0], { bar: 0, moment: 1, line: 2 }, 0.5, 4);
    expect(read(s, 0)).toContain('1.5:2/1');
  });

  it('adds a note to a silent bar', () => {
    const s = readTextTab(TAB.replace('---3-----', '---------').replace('-----0---|\nD', '---------|\nD').replace('-3-----3-|', '---------|'));
    expect(read(addNote(s, timed(s)[1], 1, 6, 0, 3).sheet, 1)).toEqual(['0:6/3']);
  });

  it('keeps a list of doubts and drops the ones that are settled', () => {
    const s: Sheet = { ...sheet, bars: sheet.bars.map((b, i) => (i ? b : { ...b, notes: b.notes.map((n, k) => (k < 2 ? { ...n, doubt: 'Hm.' } : n)) })) };
    const list = doubts(timed(s));
    expect(list).toHaveLength(2);
    const one = confirmNote(s, timed(s)[0], list[0].spot);
    expect(doubts(timed(one))).toHaveLength(1);
    expect(read(one, 0)).toEqual(read(s, 0));
    expect(doubts(timed(setNote(one, timed(one)[0], doubts(timed(one))[0].spot, { fret: 2 })))).toHaveLength(0);
  });

  it('writes techniques into the song', () => {
    const s = setNote(sheet, timed(sheet)[0], { bar: 0, moment: 3, line: 2 }, { fret: 3, marks: { hammer: true } });
    expect(sheetToChart(s, opts).chart!.bars[0].notes.at(-1)).toMatchObject({ fret: 3, hammerOn: true });
  });
});

describe('files of many kinds', () => {
  const bytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
  it('looks inside instead of trusting the name', () => {
    expect(detect(bytes('%PDF-1.7 …'), 'song.txt')).toBe('pdf');
    expect(detect(bytes('\x89PNG\r\n'))).toBe('picture');
    expect(detect(bytes('\xff\xd8\xff\xe0'))).toBe('picture');
    expect(detect(bytes('\x18FICHIER GUITAR PRO v5.10'))).toBe('score');
    expect(detect(bytes('<?xml version="1.0"?><!DOCTYPE score-partwise>'))).toBe('score');
    expect(detect(bytes(TAB))).toBe('text');
    expect(detect(bytes('{\\rtf1 hi}'))).toBe('rtf');
    expect(detect(new Uint8Array())).toBe('empty');
  });
  it('says what to do about files it can’t read', () => {
    for (const [head, word] of [['\0\0\0\x18ftypheic', 'JPEG'], ['MThd\0\0', 'MIDI'], ['II*\0', 'PNG'], ['ptab-4', 'MuseScore']]) expect(detect(bytes(head))).toEqual({ cannot: expect.stringContaining(word) });
  });
  it('gets the tab out of an RTF file', () => {
    const rtf = `{\\rtf1\\ansi{\\fonttbl{\\f0 Courier;}}\\f0\\fs20 ${TAB.replace(/\n/g, '\\par\n')}}`;
    expect(read(readTextTab(rtfText(rtf)), 0)).toEqual(read(readTextTab(TAB), 0));
  });
  it('gets the tab out of a Word file', async () => {
    const xml = `<w:document><w:body>${TAB.split('\n').map((l) => `<w:p><w:r><w:t xml:space="preserve">${l}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
    expect(read(readTextTab(await wordText(await zip('word/document.xml', xml))), 1)).toEqual(read(readTextTab(TAB), 1));
  });
  it('puts scattered pieces of a PDF page back into columns', () => {
    // Every run of dashes and every number on its own, in no particular order, as many programs write them.
    const pieces: TextPiece[] = TAB.split('\n').flatMap((line, r) => [...line.matchAll(/-+|[^-]+/g)].map((m) => ({ str: m[0], x: 50 + m.index * 6.01, y: 100 + r * 12, w: m[0].length * 6.01, h: 10 }))).reverse();
    expect(pageText(pieces)).toBe(TAB);
  });
});

/** A one-file zip archive. */
async function zip(name: string, content: string): Promise<Uint8Array> {
  const packed = new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const n = new TextEncoder().encode(name);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(26, n.length, true);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(10, 8, true);
  central.setUint32(20, packed.length, true);
  central.setUint16(28, n.length, true);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, 1, true);
  end.setUint32(16, 30 + n.length + packed.length, true);
  return new Uint8Array(await new Blob([local, n, packed, central, n, end]).arrayBuffer());
}
