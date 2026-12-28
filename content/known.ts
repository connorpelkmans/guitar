/**
 * Songs you know. Tunes whose copyright has run out everywhere, arranged for FretCoach from the notes in the
 * source named with each one. No modern arrangement was copied.
 */
import { b, piece, v } from './lang';

const RIGHTS = 'Public domain tune. Own arrangement for FretCoach';

export const known = [
  piece({
    id: 'k1-ode-to-joy', title: 'Ode to Joy', path: 'foundations', kind: 'song', level: 1, bpm: 104, grid: 0.5, backing: 'pop',
    composer: 'Ludwig van Beethoven, 1824. Words by Friedrich Schiller, 1785', rights: RIGHTS, source: 'Mutopia Project, "Ode to Joy" (public domain edition), moved from G to C',
    bars: [
      b('C', 'e0*2 e0*2 e1*2 e3*2', { section: 'Verse', lyric: 'Freu-de, schö-ner' }), b('G', 'e3*2 e1*2 e0*2 B3*2', { lyric: 'Göt-ter-fun-ken,' }),
      b('C', 'B1*2 B1*2 B3*2 e0*2', { lyric: 'Toch-ter aus E-' }), b('G', 'e0*3 B3 B3*4', { lyric: 'ly-si-um,' }),
      b('C', 'e0*2 e0*2 e1*2 e3*2', { lyric: 'wir be-tre-ten' }), b('G', 'e3*2 e1*2 e0*2 B3*2', { lyric: 'feu-er-trun-ken,' }),
      b('C', 'B1*2 B1*2 B3*2 e0*2', { lyric: 'Himm-li-sche, dein' }), b('C', 'B3*3 B1 B1*4', { lyric: 'Hei-lig-tum!' }),
      b('G', 'B3*2 B3*2 e0*2 B1*2', { section: 'Chorus', lyric: 'Dei-ne Zau-ber' }), b('G', 'B3*2 e0 e1 e0*2 B1*2', { lyric: 'bin-den wie-der,' }),
      b('E', 'B3*2 e0 e1 e0*2 B3*2', { lyric: 'was die Mo-de' }), b('G', 'B1*2 B3*2 G0*2 e0&*2', { lyric: 'streng ge-teilt; al-' }),
      b('C', '.*2 e0*2 e1*2 e3*2', { lyric: '-le Men-schen' }), b('G', 'e3*2 e1*2 e0*2 B3*2', { lyric: 'wer-den Brü-der,' }),
      b('C', 'B1*2 B1*2 B3*2 e0*2', { lyric: 'wo dein sanf-ter' }), b('C', 'B3*3 B1 B1*4', { lyric: 'Flü-gel weilt.' }),
    ],
  }),
  piece({
    id: 'k2-saints', title: 'When the Saints Go Marching In', path: 'foundations', kind: 'song', level: 2, bpm: 132, grid: 1, backing: 'march',
    composer: 'Traditional American spiritual, about 1900', rights: 'Public domain tune and words. Own arrangement for FretCoach', source: 'Words and chords as in Wikibooks (public domain), moved from D to G; the tune is traditional',
    about: 'The tune first, then strum the chords yourself.',
    bars: [
      { chord: 'G', play: 'G0 B0 B1', meter: [3, 4], section: 'Tune', lyric: 'Oh, when the' },
      b('G', 'B3*4', { lyric: 'saints' }), b('G', '. G0 B0 B1', { lyric: 'go march-ing' }), b('G', 'B3*4', { lyric: 'in,' }), b('G', '. G0 B0 B1', { lyric: 'oh, when the' }),
      b('G', 'B3*2 B0*2', { lyric: 'saints go' }), b('G', 'G0*2 B0*2', { lyric: 'march-ing' }), b('D', 'G2*4', { lyric: 'in,' }), b('D', '. B0 B0 G2', { lyric: 'oh Lord, I' }),
      b('G', 'G0*3 G0', { lyric: 'want to' }), b('G', 'B0*2 B3 B3', { lyric: 'be in that' }), b('C', 'B3 B1*3', { lyric: 'num-ber' }), b('C', '.*2 B0 B1', { lyric: 'when the' }),
      b('G', 'B3*2 B0*2', { lyric: 'saints go' }), b('D', 'G0*2 G2*2', { lyric: 'march-ing' }), b('G', 'G0*4', { lyric: 'in.' }), b('G', '.*4'),
      b('G', '@G @G @G @G', { section: 'Strum', lyric: 'saints' }), b('G', '@G @G @G @G', { lyric: 'go march-ing' }), b('G', '@G @G @G @G', { lyric: 'in,' }), b('G', '@G @G @G @G', { lyric: 'oh, when the' }),
      b('G', '@G @G @G @G', { lyric: 'saints go' }), b('G', '@G @G @G @G', { lyric: 'march-ing' }), b('D', '@D @D @D @D', { lyric: 'in,' }), b('D', '@D @D @D @D', { lyric: 'oh Lord, I' }),
      b('G', '@G @G @G @G', { lyric: 'want to' }), b('G', '@G @G @G @G', { lyric: 'be in that' }), b('C', '@C @C @C @C', { lyric: 'num-ber' }), b('C', '@C @C @C @C', { lyric: 'when the' }),
      b('G', '@G @G @G @G', { lyric: 'saints go' }), b('D', '@D @D @D @D', { lyric: 'march-ing' }), b('G', '@G @G @G @G', { lyric: 'in.' }), b('G', '@G*4'),
    ],
  }),

  piece({
    id: 'k3-silent-night', title: 'Silent Night', path: 'fingerstyle', kind: 'song', level: 2, bpm: 92, meter: [3, 4], grid: 0.5, ring: true, fingers: true, backing: 'waltz', bass: false,
    composer: 'Franz Xaver Gruber, 1818. English words by John Freeman Young, 1859', rights: 'Public domain tune and words. Own arrangement for FretCoach', source: 'Tune checked against Gruber\'s in the Mutopia Project; bass is new',
    bars: [
      v('C', 'A3*6', 'G0*3 G2 G0*2', { section: 'Verse', lyric: 'Si-lent' }), v('C', 'A3*2 .*4', 'D2*6', { lyric: 'night,' }), v('C', 'A3*6', 'G0*3 G2 G0*2', { lyric: 'ho-ly' }), v('C', 'A3*2 .*4', 'D2*6', { lyric: 'night,' }),
      v('G', 'E3*2 D0*4', 'B3*4 B3*2', { lyric: 'all is' }), v('G', 'E3*2 D0*4', 'B0*6', { lyric: 'calm,' }), v('C', 'A3*2 D2*4', 'B1*4 B1*2', { lyric: 'all is' }), v('C', 'A3*2 D2*4', 'G0*6', { lyric: 'bright' }),
      v('F', 'D3*6', 'G2*4 G2*2', { lyric: 'round yon' }), v('F', 'D3*6', 'B1*3 B0 G2*2', { lyric: 'vir-gin' }), v('C', 'A3*6', 'G0*3 G2 G0*2', { lyric: 'mo-ther and' }), v('C', 'A3*2 .*4', 'D2*6', { lyric: 'child,' }),
      v('F', 'D3*6', 'G2*4 G2*2', { lyric: 'ho-ly' }), v('F', 'D3*6', 'B1*3 B0 G2*2', { lyric: 'in-fant so' }), v('C', 'A3*6', 'G0*3 G2 G0*2', { lyric: 'ten-der and' }), v('C', 'A3*2 .*4', 'D2*6', { lyric: 'mild,' }),
      v('G', 'E3*2 D0*4', 'B3*4 B3*2', { lyric: 'sleep in' }), v('G', 'E3*2 D0*4', 'e1*3 B3 B0*2', { lyric: 'hea-ven-ly' }), v('C', 'A3*2 D2*4', 'B1*6', { lyric: 'peace,' }), v('C', 'A3*2 D2*4', 'e0*6'),
      v('C', 'A3*4 .*2', 'B1*2 G0*2 D2*2', { lyric: 'sleep in' }), v('G', 'E3*6', 'G0*3 D3 D0*2', { lyric: 'hea-ven-ly' }), { chord: 'C', melody: 'A3*6', lyric: 'peace.' }, { chord: 'C', play: 'A3+G0+B1+e0*6' },
    ],
  }),
  piece({
    id: 'k4-fur-elise', title: 'Für Elise', path: 'fingerstyle', kind: 'song', level: 4, bpm: 60, meter: [3, 8], grid: 0.25, fingers: true, backing: 'none', bass: false,
    composer: 'Ludwig van Beethoven, 1810', rights: RIGHTS, source: 'Mutopia Project, "Für Elise" WoO 59, after Breitkopf & Härtel 1888 (public domain), one octave down',
    about: 'The part everyone knows, down one octave so it fits the first frets.',
    bars: (() => {
      const turn = v('Am', '.*6', 'e0 B4 e0 B0 B3 B1');
      const home = v('Am', 'A0& D2& .*4', 'G2*3 A3 D2 G2');
      const away = v('E', 'E0& D2& .*4', 'B0*3 D2 G1 B0');
      const theme = [turn, home, away, v('Am', 'A0& D2& .*4', 'B1*3 D2 e0 B4'), turn, home, v('E', 'E0& D2& .*4', 'B0*3 D2 B1 B0')];
      return [
        { chord: 'Am', melody: 'e0 B4', meter: [1, 8] as [number, number], section: 'Theme' },
        ...theme, v('Am', 'A0& D2& .*4', 'G2*4 e0 B4'),
        ...theme, v('Am', 'A0& D2& .*4', 'G2*3 B0 B1 B3'),
        v('C', 'A3& D2& .*4', 'e0*3 G0 e1 e0', { section: 'Middle' }), v('G', 'E3& D0& .*4', 'B3*3 D3 e0 B3'), v('Am', 'A0& .*5', 'B1*3 D2 B3 B1'), v('E', 'E0& .*5', 'B0*2 D2*2 e0*2'),
        v('E', '.*6', 'e0*2 B4 e0*2 B4'), v('E', '.*6', 'e0 B4 e0 B4 e0 B4'),
        { ...theme[0], section: 'Theme Again' }, ...theme.slice(1), v('Am', 'A0*6', 'G2*6'),
      ];
    })(),
  }),

  piece({
    id: 'k5-mountain-king', title: 'In the Hall of the Mountain King', path: 'riffs', kind: 'song', level: 3, bpm: 126, grid: 0.5, alternate: true, backing: 'metal',
    composer: 'Edvard Grieg, 1875', rights: RIGHTS, source: 'Mutopia Project, Peer Gynt Suite No. 1 (public domain), moved from B minor to E minor',
    about: 'Grieg’s trolls on an electric guitar. It starts on tiptoe and ends in power chords.',
    bars: [
      b('Em', 'E0m E2m E3m A0m A2m E3m A2*2', { section: 'On Tiptoe' }), b('Em', 'A1m E2m A1*2 A0m E1m A0*2'), b('Em', 'E0m E2m E3m A0m A2m E3m A2m D2m'), b('Em', 'D0m A2m E3m A2m D0*4'),
      b('Em', 'E0m E2m E3m A0m A2m E3m A2*2'), b('Em', 'A1m E2m A1*2 A0m E1m A0*2'), b('Em', 'E0m E2m E3m A0m A2m E3m A2m D2m'), b('Em', 'D0m A2m E3m A2m D0*4'),
      b('B', 'A2 A4 D1 D2 D4 D1 D4*2', { section: 'Closer' }), b('B', 'D5 D1 D5*2 D4 D1 D4*2'), b('B', 'A2 A4 D1 D2 D4 D1 D4*2'), b('B', 'D5 D1 D5*2 D4*4'),
      b('Em', 'E0 E2 E3 A0 A2 E3 A2*2', { section: 'Running' }), b('Em', 'A1 E2 A1*2 A0 E1 A0*2'), b('Em', 'E0 E2 E3 A0 A2 E3 A2 D2'), b('Em', 'D0 A2 E3 A2 D0*4'),
      b('E5', 'E0+A2*2 .*2 E0+A2*2 .*2', { section: 'Caught' }), b('E5', 'E0+A2 E0+A2 E0+A2 E0+A2 E0+A2*2 .*2'), b('B5', 'A2+D4*2 .*2 A2+D4*2 .*2'), b('E5', 'E0+A2*8'),
    ],
  }),
  piece({
    id: 'k6-fifth-symphony', title: 'Beethoven’s Fifth', path: 'riffs', kind: 'song', level: 3, bpm: 112, grid: 0.5, backing: 'rock',
    composer: 'Ludwig van Beethoven, 1808', rights: RIGHTS, source: 'Symphony No. 5, opening of the first movement (public domain), moved from C minor to E minor',
    about: 'The most famous four notes in music were always a power chord riff.',
    bars: [
      b('E5', '. A2+D4 A2+D4 A2+D4 E3+A5*4', { section: 'Fate Knocks' }), b('A5', '. A0+D2 A0+D2 A0+D2 E2+A4*4'), b('E5', '. A2+D4 A2+D4 A2+D4 E3+A5*4'), b('A5', '. A0+D2 A0+D2 A0+D2 E2+A4*4'),
      b('Em', '. A2m A2m A2m E3 A3m A3m A3m', { section: 'Chase' }), b('Em', 'A2 D5m D5m D5m D2*4'), b('B', '. A2m A2m A2m E2 A3m A3m A3m'), b('B', 'A2 D7m D7m D7m D4*4'),
      b('Em', '. A2m A2m A2m E3 A3m A3m A3m'), b('Em', 'A2 D5m D5m D5m D2*4'), b('B', '. A2m A2m A2m E2 A3m A3m A3m'), b('B', 'A2 D7m D7m D7m D4*4'),
      b('E5', '. A2+D4 A2+D4 A2+D4 E3+A5*4', { section: 'Fate Again' }), b('A5', '. A0+D2 A0+D2 A0+D2 E2+A4*4'), b('C5', 'A3+D5*4 A2+D4*4'), b('E5', 'E0+A2*8'),
    ],
  }),
  piece({
    id: 'k7-johnny', title: 'When Johnny Comes Marching Home', path: 'riffs', kind: 'song', level: 3, bpm: 150, meter: [6, 8], grid: 0.5, backing: 'march',
    composer: 'Patrick Gilmore (as Louis Lambert), 1863', rights: 'Public domain tune and words. Own arrangement for FretCoach', source: 'Project Gutenberg, The Good Old Songs We Used to Sing, ’61 to ’65, moved from G minor to E minor',
    about: 'A marching song from 1863 that punk bands never let go of. Tune first, then power chords.',
    bars: [
      { chord: 'Em', play: 'D2', meter: [1, 8], section: 'Tune', lyric: 'When' },
      b('Em', 'A2 D2 D2 D2*2 D4', { lyric: 'John-ny comes march-ing' }), b('Em', 'G0*2 D4 G0*2 D2', { lyric: 'home a-gain, hur-' }), b('D', 'D0*5 A2', { lyric: 'rah, hur-' }), b('D', 'D0*5 D2', { lyric: 'rah! We’ll' }),
      b('Em', 'A2 D2 D2 D2*2 D4', { lyric: 'give him a hear-ty' }), b('Em', 'G0*2 D4 G0*2 G2', { lyric: 'wel-come then, hur-' }), b('G', 'B0*5 G0', { lyric: 'rah, hur-' }), { chord: 'G', play: 'B0*10 G0 G2', grid: 0.25, lyric: 'rah! The' },
      b('G', 'B0*2 B0 B0 G2 G0', { lyric: 'men will cheer, the' }), b('D', 'G2*2 G2 G2*2 D4', { lyric: 'boys will shout, the' }), b('Em', 'G0*2 G0 G0 D4 D2', { lyric: 'la-dies they will' }), b('B', 'D4*2 D4 D4 G0 G2', { lyric: 'all turn out, and we’ll' }),
      b('Em', 'B0*3 G2*3', { lyric: 'all feel' }), b('C', 'G0*3 D4*3', { lyric: 'gay when' }), b('B', 'A2 D2 D2 D2*2 D1', { lyric: 'John-ny comes march-ing' }), b('Em', 'D2*6', { lyric: 'home.' }),
      b('E5', 'E0+A2*2 E0+A2 E0+A2*2 E0+A2', { section: 'Power Chords' }), b('E5', 'E0+A2*2 E0+A2 E0+A2*3'), b('D5', 'A5+D7*2 A5+D7 A5+D7*2 A5+D7'), b('D5', 'A5+D7*2 A5+D7 A5+D7*3'),
      b('E5', 'E0+A2*2 E0+A2 E0+A2*2 E0+A2'), b('E5', 'E0+A2*2 E0+A2 E0+A2*3'), b('G5', 'E3+A5*2 E3+A5 E3+A5*2 E3+A5'), b('G5', 'E3+A5*2 E3+A5 E3+A5*3'),
      b('G5', 'E3+A5*2 E3+A5 E3+A5*3'), b('D5', 'A5+D7*2 A5+D7 A5+D7*3'), b('E5', 'E0+A2*2 E0+A2 E0+A2*3'), b('B5', 'A2+D4*2 A2+D4 A2+D4*3'),
      b('E5', 'E0+A2*3 A5+D7*3'), b('C5', 'A3+D5*3 A2+D4*3'), b('E5', 'E0+A2*2 E0+A2 E0+A2*2 E0+A2'), b('E5', 'E0+A2*6'),
    ],
  }),
];
