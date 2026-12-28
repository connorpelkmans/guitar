/** Imports real file formats, made here: Guitar Pro files written by alphaTab, and hand-written MusicXML. */
import * as alphaTab from '@coderline/alphatab/core';
import { describe, expect, it } from 'vitest';
import { convert, listTracks, soundsAt, unfold, type Conversion } from '../src/app/importer/convert';
import { readScore } from '../src/app/importer/load';
import { timeline, validateChart } from '../src/engine/chart';

/** alphaTex -> Guitar Pro 7 bytes -> read back, so the importer sees what a file gives it. */
async function gp(tex: string): Promise<alphaTab.model.Score> {
  const s = alphaTab.importer.ScoreLoader.loadAlphaTex(tex);
  return readScore(new alphaTab.exporter.Gp7Exporter().export(s, null as never));
}
const run = async (tex: string, path: 'riffs' | 'fingerstyle' = 'riffs'): Promise<Conversion> => convert(await gp(tex), 0, 0, { id: 'own-1', path });
const HEAD = '\\title "Test Tune" \\tempo 90 \\tuning (E4 B3 G3 D3 A2 E2)\n.\n';

const xml = (notes: string, attributes = ''): string => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>Paper Boat</work-title></work><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>${attributes}</attributes>${notes}</measure></part></score-partwise>`;
const pitch = (step: string, octave: number, duration: number, extra = ''): string => `<note>${extra.includes('<chord/>') ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${duration === 2 ? 'quarter' : 'half'}</type>${extra.replace('<chord/>', '')}</note>`;
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('Guitar Pro import', () => {
  it('keeps strings, frets, times and techniques', async () => {
    const { chart, blocked, remarks } = await run(`${HEAD}\\section "Verse" 3.6{pm}.4 5.5{h}.8 7.5.8 (0.3 1.2{b (0 4)}).4 5.4{sl}.8 7.4.8 | 5.5{h}.8 7.5{h}.8 5.5.4 x.3.4 2.2{lr}.4`);
    expect(blocked).toBeNull();
    expect(remarks).toEqual([]);
    expect(validateChart(chart)).toEqual([]);
    expect([chart!.title, chart!.bpm, chart!.bars[0].section]).toEqual(['Test Tune', 90, 'Verse']);
    const [a, b] = chart!.bars.map((x) => x.notes);
    expect(a[0]).toMatchObject({ at: 0, len: 1, string: 6, fret: 3, palmMute: true });
    expect(a[1]).toMatchObject({ at: 1, len: 0.5, string: 5, fret: 5 });
    expect(a[2]).toMatchObject({ at: 1.5, string: 5, fret: 7, hammerOn: true });
    expect(a.filter((n) => n.at === 2).map((n) => [n.string, n.fret, n.bend])).toEqual(expect.arrayContaining([[3, 0, undefined], [2, 1, 2]]));
    expect(a.at(-1)).toMatchObject({ string: 4, fret: 7, slide: true });
    expect(b[2]).toMatchObject({ fret: 5, pullOff: true });
    expect(b[3]).toMatchObject({ string: 3, dead: true });
    expect(b[4]).toMatchObject({ string: 2, fret: 2, letRing: true });
  });
  it('writes out repeats with first and second endings', async () => {
    const bar = (start: boolean, count: number, ending = 0): Parameters<typeof unfold>[0][number] => ({ isRepeatStart: start, repeatCount: count, alternateEndings: ending });
    expect(unfold([bar(false, 0), bar(true, 0), bar(false, 2), bar(false, 0)])).toEqual([0, 1, 2, 1, 2, 3]);
    expect(unfold([bar(true, 0), bar(false, 2, 1), bar(false, 0, 2), bar(false, 0)])).toEqual([0, 1, 0, 2, 3]);
    expect(unfold([bar(true, 0), bar(false, 2, 1), bar(false, 2, 2), bar(false, 0)])).toEqual([0, 1, 0, 2, 3]);
    expect(unfold([bar(false, 3), bar(false, 0)])).toEqual([0, 0, 0, 1]);
    const { chart } = await run(`${HEAD}\\ro 0.6.1 | \\rc 2 3.6.1 | 5.6.1`);
    expect(chart!.bars.map((b) => b.notes[0].fret)).toEqual([0, 3, 0, 3, 5]);
  });
  it('joins ties, also across a bar line', async () => {
    const { chart } = await run(`${HEAD}0.1.2 -.1.4 3.1.4 | 5.2.1 | -.2.2 3.2.2`);
    expect(chart!.bars[0].notes.map((n) => [n.fret, n.len])).toEqual([[0, 3], [3, 1]]);
    expect(chart!.bars[1].notes[0]).toMatchObject({ fret: 5, len: 4, letRing: true });
    expect(chart!.bars[2].notes.map((n) => [n.at, n.fret])).toEqual([[2, 3]]);
  });
  it('splits thumb and fingers for the fingerstyle path', async () => {
    const { chart } = await run(`${HEAD}(0.6 0.1).4 0.3.4 0.4.4 0.2.4`, 'fingerstyle');
    expect(chart!.bars[0].notes.map((n) => [n.string, n.voice])).toEqual(expect.arrayContaining([[6, 'bass'], [1, 'melody'], [4, 'bass'], [2, 'melody']]));
  });
  it('keeps other tunings, and asks for as little retuning as it can', async () => {
    const dropD = await run('\\tuning (E4 B3 G3 D3 A2 D2)\n.\n(0.6 0.5 0.4).1');
    expect(dropD.blocked).toBeNull();
    expect(dropD.chart!.tuning).toEqual([64, 59, 55, 50, 45, 38]);
    expect(timeline(dropD.chart!).notes.map((n) => n.midi)).toEqual([38, 45, 50]);
    expect(dropD.remarks).toEqual([]);
    // Drop C is drop D, two semitones lower.
    const dropC = '\\tuning (D4 A3 F3 C3 G2 C2)\n.\n3.6.1';
    const easy = await run(dropC);
    expect(easy.chart!.tuning).toEqual([64, 59, 55, 50, 45, 38]);
    expect(easy.remarks[0].text).toBe('Written for a guitar tuned Drop C. Tune to Drop D here: the frets are the same, it just sounds 2 semitones higher than the recording.');
    expect(easy.written).toBe('Drop C');
    const like = convert(await gp(dropC), 0, 0, { id: 'own-1', path: 'riffs', tuneAs: 'written' });
    expect(like.chart!.tuning).toEqual([62, 57, 53, 48, 43, 36]);
    expect(timeline(like.chart!).notes[0].midi).toBe(39);
  });
  it('keeps the frets of a guitar tuned half a step down, and explains the difference', async () => {
    const r = await run('\\tuning (Eb4 Bb3 Gb3 Db3 Ab2 Eb2)\n.\n3.6.1');
    expect(r.chart!.bars[0].notes[0]).toMatchObject({ string: 6, fret: 3 });
    expect(r.chart!.tuning).toBeUndefined();
    expect(r.remarks[0].text).toContain('1 semitone higher');
  });
  it('puts bass parts on the thick strings', async () => {
    const r = await run('\\tuning (G2 D2 A1 E1)\n.\n0.4.4 3.3.4 5.2.4 7.1.4');
    expect(r.chart!.bars[0].notes.map((n) => [n.string, n.fret])).toEqual([[6, 0], [5, 3], [4, 5], [3, 7]]);
    expect(r.chart!.tuning).toBeUndefined();
    expect(r.remarks[0].text).toContain('bass');
    // The low B string has no place of its own, so those notes move to another string, an octave up.
    const five = await run('\\tuning (G2 D2 A1 E1 B0)\n.\n3.5.2 0.4.2');
    expect(timeline(five.chart!).notes.map((n) => n.midi % 12)).toEqual([2, 4]);
    expect(five.chart!.bars[0].notes[1]).toMatchObject({ string: 6, fret: 0 });
  });
  it('fits seven strings onto six', async () => {
    const seven = '\\tuning (E4 B3 G3 D3 A2 E2 B1)\n.\n';
    // Everything on the low strings: they become the guitar's six.
    const low = await run(`${seven}(0.7 2.6 2.5).2 (3.7 5.6 5.5).2`);
    expect(low.chart!.bars[0].notes.map((n) => [n.string, n.fret])).toEqual(expect.arrayContaining([[6, 0], [5, 2], [4, 2], [6, 3], [5, 5], [4, 5]]));
    expect(timeline(low.chart!).notes.map((n) => n.midi)).toEqual([40, 47, 52, 43, 50, 55]);
    // All seven in use: the odd one out finds a place on the others.
    const all = await run(`${seven}0.1.4 0.2.4 0.6.4 1.7.4 | 0.1.1`);
    expect(all.chart!.bars[0].notes.map((n) => [n.string, n.fret])).toEqual([[1, 0], [2, 0], [6, 0], [5, 3]]);
  });
  it('takes unusual time signatures', async () => {
    const { chart, blocked } = await run(`${HEAD}\\ts 17 16 ${Array.from({ length: 17 }, (_, i) => `${i % 5}.1.16`).join(' ')} | \\ts 4 4 0.1.1`);
    expect(blocked).toBeNull();
    expect(chart!.bars[0].notes).toHaveLength(17);
    expect(validateChart(chart)).toEqual([]);
  });
  it('reports what it leaves out, with the bars', async () => {
    const r = await run(`${HEAD}0.6.1 | 12.6{nh}.2 3.6.2 | 3.6{tr 5}.1`);
    expect(r.remarks.find((x) => x.text.startsWith('Harmonics'))?.bars).toEqual([2]);
    expect(r.remarks.find((x) => x.text.startsWith('Trills'))?.bars).toEqual([3]);
    expect(r.chart!.bars[1].notes.map((n) => n.fret)).toEqual([3]);
  });
  it('lists every track, with drums marked as unusable', async () => {
    const s = await gp(`\\title "Two"\n.\n\\track "Lead" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 E2) 0.1.1 | 3.1.1\n\\track "Kit" \\instrument percussion \\articulation defaults KickHit.4 SnareHit.4 KickHit.4 SnareHit.4 | KickHit.1`);
    const t = listTracks(s);
    expect(t.map((x) => [x.name, x.notes, x.blocked === null])).toEqual([['Lead', 2, true], ['Kit', 5, false]]);
    expect(t[1].blocked).toContain('drum');
  });
});

describe('MusicXML import', () => {
  it('uses the tab in the file when there is one', async () => {
    const tab = (s: number, f: number): string => `<notations><technical><string>${s}</string><fret>${f}</fret></technical></notations>`;
    const tuning = `<staff-details><staff-lines>6</staff-lines>${['E2', 'A2', 'D3', 'G3', 'B3', 'E4'].map((n, i) => `<staff-tuning line="${i + 1}"><tuning-step>${n[0]}</tuning-step><tuning-octave>${n[1]}</tuning-octave></staff-tuning>`).join('')}</staff-details>`;
    const s = await readScore(bytes(xml(pitch('E', 4, 4, tab(2, 5)) + pitch('G', 3, 4, tab(4, 5)), tuning)));
    const r = convert(s, 0, 0, { id: 'own-2', path: 'riffs' });
    expect(r.blocked).toBeNull();
    expect(r.chart!.bars[0].notes.map((n) => [n.at, n.string, n.fret])).toEqual([[0, 2, 5], [2, 4, 5]]);
  });
  it('finds frets that sound right when the file has only notes', async () => {
    const s = await readScore(bytes(xml(pitch('C', 4, 2) + pitch('E', 4, 2) + pitch('G', 4, 2) + pitch('C', 3, 2) + pitch('E', 3, 2, '<chord/>'))));
    const r = convert(s, 0, 0, { id: 'own-3', path: 'fingerstyle' });
    expect(r.blocked).toBeNull();
    expect(r.remarks[0].text).toContain('worked out the frets myself');
    expect(r.chart!.bars[0].notes.map((n) => [n.at, soundsAt(n)]).sort((a, b) => a[0] - b[0] || a[1] - b[1])).toEqual([[0, 60], [1, 64], [2, 67], [3, 48], [3, 52]]);
    expect(validateChart(r.chart)).toEqual([]);
    expect(Math.max(...r.chart!.bars[0].notes.map((n) => n.fret))).toBeLessThanOrEqual(4);
  });
  it('leaves out notes a guitar doesn\'t have, and says so', async () => {
    const s = await readScore(bytes(xml(pitch('C', 2, 4) + pitch('E', 4, 4))));
    const r = convert(s, 0, 0, { id: 'own-4', path: 'riffs' });
    expect(r.chart!.bars[0].notes).toHaveLength(1);
    expect(r.remarks.some((x) => x.text.includes('range'))).toBe(true);
  });
});

describe('files that are not music', () => {
  it('get a readable message', async () => {
    await expect(readScore(new Uint8Array(0))).rejects.toThrow('empty');
    await expect(readScore(bytes('hello, this is not a score'))).rejects.toThrow('can’t read that file');
    await expect(readScore(bytes('<?xml version="1.0"?><html></html>'))).rejects.toThrow('can’t read that file');
  });
});
