import { describe, expect, it } from 'vitest';
import { pieces } from '../content/pieces';
import { timeline, validateChart, type Chart, type ChartNote } from '../src/engine/chart';
import { SheetError } from '../src/tabs/sheet';
import { readTextTab } from '../src/tabs/text';
import { sheetToChart, type TabConversion } from '../src/tabs/tochart';
import { STYLES, writable, writeTab } from './tabtext';

const read = (text: string): TabConversion => sheetToChart(readTextTab(text), { id: 'own-1', path: 'riffs' });
const chartOf = (text: string): Chart => {
  const r = read(text);
  expect(r.blocked).toBeNull();
  expect(validateChart(r.chart).filter((p) => !p.hand)).toEqual([]);
  return r.chart!;
};
/** "at:string/fret" plus letters for techniques. */
const brief = (notes: readonly ChartNote[]): string =>
  [...notes].sort((a, b) => a.at - b.at || b.string - a.string)
    .map((n) => `${+n.at.toFixed(2)}:${n.string}/${n.dead ? 'x' : n.fret}${n.hammerOn ? 'h' : ''}${n.pullOff ? 'p' : ''}${n.slide ? 's' : ''}${n.bend ? `b${n.bend}` : ''}${n.vibrato ? 'v' : ''}${n.palmMute ? 'm' : ''}${n.letRing ? 'r' : ''}`).join(' ');
const bars = (text: string): string[] => chartOf(text).bars.map((b) => brief(b.notes));

describe('typed tabs: every built-in piece, written out and read back', () => {
  for (const [name, style] of Object.entries(STYLES)) {
    const fitting = pieces.filter((p) => writable(p, style));
    it(`${name}: ${fitting.length} pieces come back note for note`, () => {
      expect(fitting.length).toBeGreaterThan(8);
      for (const piece of fitting) {
        const got = chartOf(writeTab(piece, style));
        expect([got.title, got.bpm, got.meter, got.bars.length], piece.id).toEqual([piece.title, piece.bpm, piece.meter, piece.bars.length]);
        piece.bars.forEach((bar, b) => {
          // A typed tab can't say "let ring" here, and a bend without a number is taken as a full one.
          const want = bar.notes.map((n) => ({ ...n, letRing: undefined, bend: n.bend && name === 'wide' ? 2 : n.bend }));
          expect(brief(got.bars[b].notes.map((n) => ({ ...n, letRing: undefined }))), `${piece.id}, bar ${b + 1}`).toBe(brief(want));
          if (style.chords && bar.chord) expect(got.bars[b].chord, `${piece.id}, bar ${b + 1}`).toBe(bar.chord);
        });
      }
    });
  }
});

describe('typed tabs: how people really write them', () => {
  it('reads names, title and tempo from the top', () => {
    const c = chartOf(`Garage Song by The Examples
Tabbed by: somebody
Tempo = 92
[Intro]
e|-----------------|
B|-----------------|
G|-----------------|
D|-2---2---4---5---|
A|-2---2---4---5---|
E|-0---0---2---3---|
`);
    expect([c.title, c.composer, c.bpm, c.bars[0].section]).toEqual(['Garage Song', 'The Examples', 92, 'Intro']);
    expect(brief(c.bars[0].notes)).toBe('0:6/0 0:5/2 0:4/2 1:6/0 1:5/2 1:4/2 2:6/2 2:5/4 2:4/4 3:6/3 3:5/5 3:4/5');
  });
  it('reads lines without names, with other dashes and other bar lines', () => {
    expect(bars(`
│–0–––3–––5–––––––│
│–––––––––––––––––│
│–––––––––––––––––│
│–––––––––––––––––│
│–––––––––––––––––│
│–––––––––––––––––│`)).toEqual(['0:1/0 1:1/3 2:1/5']);
  });
  it('reads HTML copied from a web page', () => {
    expect(bars('<pre>e|-0---1---3---1---|<br>B|-----------------|<br>G|-----------------|<br>D|-----------------|<br>A|-----------------|<br>E|-----------------|</pre>')).toEqual(['0:1/0 1:1/1 2:1/3 3:1/1']);
  });
  it('writes out repeats', () => {
    const block = (end: string): string => ['e', 'B', 'G', 'D', 'A', 'E'].map((n, i) => `${n}|-${i === 5 ? '0---3---0---5---' : '-'.repeat(16)}|${i === 2 ? end : ''}`).join('\n');
    expect(bars(block(' x3'))).toHaveLength(3);
    expect(bars(`${block('')}\n\n(repeat 2 times)`)).toHaveLength(1);
    expect(bars(`(x2)\n${block('')}`)).toHaveLength(2);
    expect(bars(`
e||:-----------------|-----------------:||
B||:-----------------|-----------------:||
G||*-----------------|-----------------*||
D||*-----------------|-----------------*||
A||:-----------------|-----------------:||
E||:-0---3---0---5---|-0---3---7---5---:||`)).toEqual(['0:6/0 1:6/3 2:6/0 3:6/5', '0:6/0 1:6/3 2:6/7 3:6/5', '0:6/0 1:6/3 2:6/0 3:6/5', '0:6/0 1:6/3 2:6/7 3:6/5']);
  });
  it('knows first and second endings', () => {
    expect(bars(`
                      1.--------------- 2.---------------
e||-----------------|-----------------:|-----------------||
B||-----------------|-----------------:|-----------------||
G||-----------------|-----------------:|-----------------||
D||-----------------|-----------------:|-----------------||
A||-----------------|-----------------:|-----------------||
E||-0---------------|-3---------------:|-5---------------||`)).toEqual(['0:6/0', '0:6/3', '0:6/0', '0:6/5']);
  });
  it('reads techniques', () => {
    expect(bars(`
e|-----------------|-----------------|
B|-----------------|-8b10---8b9--8~--|
G|-5h7-7p5-5/7-7\\5-|-----------------|
D|-----------------|-----------------|
A|-----------------|-----------------|
E|-----------------|-----------------|`)[0]).toBe('0:3/5 0.5:3/7h 1:3/7 1.5:3/5p 2:3/5 2.5:3/7s 3:3/7 3.5:3/5s');
  });
  it('reads bends in all spellings', () => {
    for (const [text, bend] of [['7b9', 2], ['7b8', 1], ['7b(9)', 2], ['7bfull', 2], ['7b1/2', 1], ['7b9r7', 2], ['7^', 2], ['7b10', 3]] as const) {
      const c = chartOf(['e', 'B', 'G', 'D', 'A', 'E'].map((n) => `${n}|-${n === 'G' ? text.padEnd(16, '-') : '-'.repeat(16)}|`).join('\n'));
      expect(c.bars[0].notes.map((x) => [x.fret, x.bend]), text).toEqual([[7, bend]]);
    }
  });
  it('spreads palm muting and let ring over the notes under the line', () => {
    expect(bars(`
   PM--------|     let ring------|
e|-----------------|-0---------------|
B|-----------------|-----1-----------|
G|-----------------|---------0-------|
D|-----------------|-----------------|
A|-----------------|-----------------|
E|-0-0-0-0-0-0-3---|-----------------|`)).toEqual(['0:6/0m 0.5:6/0m 1:6/0m 1.5:6/0m 2:6/0m 2.5:6/0m 3:6/3', '0:1/0r 1:2/1r 2:3/0r']);
  });
  it('takes note lengths from letters above and counting below', () => {
    expect(bars(`
   Q    E  E  H
e|-0----1--3--5--------|
B|---------------------|
G|---------------------|
D|---------------------|
A|---------------------|
E|---------------------|`)).toEqual(['0:1/0 1:1/1 1.5:1/3 2:1/5']);
    expect(bars(`
e|-0---1-3-5---|
B|-------------|
G|-------------|
D|-------------|
A|-------------|
E|-------------|
   1   2 & 3 4`)).toEqual(['0:1/0 1:1/1 1.5:1/3 2:1/5']);
  });
  it('lines up bars where one line has a dash too many', () => {
    const r = read(`
e|-0---0---0---0---|-0---0---0---0---|
B|-1---1---1---1----|-1---1---1---1---|
G|-----------------|-----------------|
D|-----------------|-----------------|
A|-----------------|-----------------|
E|-----------------|-----------------|`);
    expect(r.chart!.bars.map((b) => brief(b.notes))).toEqual(['0:2/1 0:1/0 1:2/1 1:1/0 2:2/1 2:1/0 3:2/1 3:1/0', '0:2/1 0:1/0 1:2/1 1:1/0 2:2/1 2:1/0 3:2/1 3:1/0']);
    expect(readTextTab(`
e|-0---0---0---0---|-0---0---0---0---|
B|-1---1---1---1----|-1---1---1---1---|
G|-----------------|-----------------|
D|-----------------|-----------------|
A|-----------------|-----------------|
E|-----------------|-----------------|`).bars[0].notes[0].doubt).toMatch(/don’t have the same length/);
  });
  it('puts in bar lines when there are none', () => {
    const c = read(['e', 'B', 'G', 'D', 'A', 'E'].map((n) => `${n} ${n === 'A' ? '0-0-3-0-5-0-3-0-0-0-3-0-5-0-3-0-0-0-3-0-5-0-3-0-' : '-'.repeat(48)}`).join('\n'));
    expect(c.chart!.bars.map((b) => b.notes.length)).toEqual([8, 8, 8]);
    expect(c.remarks.some((r) => r.text.includes('no bar lines'))).toBe(true);
  });
  it('recognises waltz time from the spacing', () => {
    const line = (n: string, t: string): string => `${n}|${t}|${t}|${t}|${t}|`;
    const c = chartOf([line('e', '-------------'), line('B', '-----1---1---'), line('G', '-----0---0---'), line('D', '-------------'), line('A', '-3-----------'), line('E', '-------------')].join('\n'));
    expect(c.meter).toEqual([3, 4]);
    expect(brief(c.bars[0].notes)).toBe('0:5/3 1:3/0 1:2/1 2:3/0 2:2/1');
  });
  it('explains half-step tunings and capos, and keeps the others', () => {
    const body = (names: string[], last: string): string => names.map((n, i) => `${n}|-${(i === 5 ? last : i === 3 ? '2' : '-').padEnd(8, '-')}|`).join('\n');
    const half = read(`Capo: 2nd fret\n${body(['Eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'], '0')}`);
    expect(half.chart!.tuning).toBeUndefined();
    expect(half.remarks.map((r) => r.text).join(' ')).toMatch(/tuned a half step down and with a capo on fret 2.*1 semitone lower/);
    const dropD = read(body(['e', 'B', 'G', 'D', 'A', 'D'], '0'));
    expect(dropD.chart!.tuning).toEqual([64, 59, 55, 50, 45, 38]);
    expect(timeline(dropD.chart!).notes.map((n) => n.midi)).toEqual([38, 52]);
    // A tuning written above the tab counts as well.
    const words = (t: string): number[] | undefined => read(`${t}\n\n${body(['', '', '', '', '', ''], '0')}`).chart!.tuning;
    expect(words('Tuning: DADGAD')).toEqual([62, 57, 55, 50, 45, 38]);
    expect(words('Tuning: Open G')).toEqual([62, 59, 55, 50, 43, 38]);
    expect(words('Tuning: D standard')).toBeUndefined();
  });
  it('flags what it is not sure about', () => {
    const doubts = (g: string): (string | undefined)[] => readTextTab(['e', 'B', 'G', 'D', 'A', 'E'].map((n) => `${n}|-${(n === 'G' ? g : '').padEnd(16, '-')}|`).join('\n')).bars[0].notes.map((n) => n.doubt);
    expect(doubts('7---57')).toEqual([undefined, expect.stringContaining('right next to each other'), expect.stringContaining('right next to each other')]);
    expect(doubts('(7)')).toEqual([expect.stringContaining('brackets')]);
    expect(doubts('7b')).toEqual([expect.stringContaining('without a target')]);
  });
  it('reads bass, seven strings and ukulele', () => {
    const lines = (names: string[], at: Record<number, string>): string => names.map((n, i) => `${n}|-${(at[i] ?? '').padEnd(12, '-')}|`).join('\n');
    const bass = read(lines(['G', 'D', 'A', 'E'], { 1: '---7', 2: '5', 3: '------3' }));
    expect(bass.chart!.bars[0].notes.map((n) => [n.string, n.fret])).toEqual([[5, 5], [4, 7], [6, 3]]);
    expect(bass.remarks[0].text).toMatch(/bass/);
    const seven = read(lines(['e', 'B', 'G', 'D', 'A', 'E', 'B'], { 4: '2', 5: '2', 6: '0--0--3' }));
    expect(seven.chart!.bars[0].notes.map((n) => [n.string, n.fret])).toEqual([[4, 2], [5, 2], [6, 0], [6, 0], [6, 3]].sort(() => 0));
    const uke = read(lines(['A', 'E', 'C', 'G'], { 0: '3', 1: '---3', 2: '------0' }));
    expect(uke.chart!.bars[0].notes.map((n) => [n.string, n.fret])).toEqual([[1, 3], [2, 3], [3, 0]]);
    expect(uke.chart!.tuning).toBeUndefined();
  });
  it('says what is wrong with things that are no guitar tab', () => {
    const fail = (t: string): string => {
      try {
        readTextTab(t);
      } catch (e) {
        expect(e).toBeInstanceOf(SheetError);
        return (e as Error).message;
      }
      return 'read';
    };
    expect(fail('Dear diary, today I practised.')).toMatch(/can’t find a tab/);
    expect(fail('G      D      Em     C\nHere are some words to sing')).toMatch(/chord names and words/);
    expect(fail(['e', 'B', 'G', 'D', 'A', 'E'].map((n) => `${n}|-----------|`).join('\n'))).toMatch(/no fret numbers/);
  });
  it('reads lines that hold notes with ~ instead of dashes', () => {
    expect(bars(`
E|--0~~~~~~~~~~~~-|
B|------1---1-----|
G|----0---0---0---|
D|----------------|
A|----------------|
E|----------------|`)[0]).toMatch(/^0:1\/0v? 0\.\d+:3\/0 .*:2\/1 .*:3\/0 .*:2\/1 .*:3\/0$/);
  });
  it('isn\'t thrown by triplet brackets and barre lines that touch the tab', () => {
    const plain = `
E|-0---1---3---1---|
B|-----------------|
G|-----------------|
D|-----------------|
A|-----------------|
E|-3-------3-------|`;
    const want = bars(plain);
    expect(bars(`\n   |--3--|   |--3--|${plain}`)).toEqual(want);
    expect(bars(`\n  CIII-------------${plain}`)).toEqual(want);
    expect(bars(`${plain}\n   p   i   m   a`)).toEqual(want);
  });
  it('reads a line with a word in it like its neighbours', () => {
    const got = bars(`
E|-----------------|-----------------|
B|-1---1---1---1---|-1---1---1---1---|
G|-----------------|---(let ring)----|
D|-2---2---2---2---|-2---2---2---2---|
A|-3-------3-------|-3-------3-------|
E|-----------------|-----------------|`);
    expect(got).toHaveLength(2);
    expect(got[1]).toBe(got[0]);
  });
  it('finds tuning and capo wherever they stand in the first lines', () => {
    const sheet = readTextTab(`Paper Boat
Tuning: D-A-D-G-B-D, Capo 4th fret

D|-0---1---3---1---|
B|-----------------|
G|-----------------|
D|-----------------|
A|-----------------|
D|-3-------3-------|`);
    expect(sheet.capo).toBe(4);
    expect(sheet.tuning?.map((m) => m % 12)).toEqual([2, 11, 7, 2, 9, 2]);
  });
  it('keeps text between the lines out of the music', () => {
    const c = chartOf(`
You should practise this slowly - it gets easier.
      Am              G
e|-----------------|-----------------|
B|---1-------1-----|---0-------0-----|
G|-----2-------2---|-----0-------0---|
D|-----------------|-----------------|
A|-0-------0-------|-----------------|
E|-----------------|-3-------3-------|
   Here  comes the  song that no-one knows

Legend: h = hammer-on, p = pull-off, b = bend
`);
    expect(c.bars.map((b) => b.chord)).toEqual(['Am', 'G']);
    expect(c.bars[0].lyric).toBe('Here comes the');
    expect(brief(c.bars[0].notes)).toBe('0:5/0 0.5:2/1 1:3/2 2:5/0 2.5:2/1 3:3/2');
  });
});
