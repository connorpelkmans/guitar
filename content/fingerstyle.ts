import { b, piece, v } from './lang';

const lesson = { path: 'fingerstyle', kind: 'lesson', ring: true, fingers: true } as const;
const song = { path: 'fingerstyle', kind: 'song', ring: true, fingers: true } as const;

export const fingerstyle = [
  piece({
    ...lesson, id: 'p1-thumb', title: 'Thumb on the bass strings', level: 1, bpm: 72, grid: 1, backing: 'click',
    bars: [
      b('Em', 'E0 E0 A0 A0'), b('Em', 'D0 D0 A0 A0'), b('Em', 'E0 A0 D0 A0'), b('Em', 'E0 A0 D0 A0'),
      b('Em', 'E0 D0 A0 D0'), b('Am', 'A0 D2 A0 D2'), b('G', 'E3 D0 E3 D0'), b('Em', 'E0*4'),
    ],
  }),
  piece({
    ...lesson, id: 'p2-pima', title: 'p-i-m-a on open strings', level: 1, bpm: 60, grid: 0.5, backing: 'click',
    bars: [
      b('Em', 'D0*2 G0*2 B0*2 e0*2'), b('Em', 'D0*2 G0*2 B0*2 e0*2'), b('Em', 'A0*2 G0*2 B0*2 e0*2'), b('Em', 'E0*2 G0*2 B0*2 e0*2'),
      b('Em', 'D0 G0 B0 e0 B0 G0 B0 G0'), b('Em', 'A0 G0 B0 e0 B0 G0 B0 G0'), b('Em', 'E0 G0 B0 e0 B0 G0 B0 G0'), b('Em', 'E0*8'),
    ],
  }),
  piece({
    ...lesson, id: 'p3-arpeggios', title: 'Arpeggios on Em, Am, C and G', level: 2, bpm: 72, grid: 0.5, backing: 'click',
    bars: [
      b('Em', 'E0 G0 B0 e0 B0 G0 B0 G0'), b('Em', 'E0 G0 B0 e0 B0 G0 B0 G0'), b('Am', 'A0 G2 B1 e0 B1 G2 B1 G2'), b('Am', 'A0 G2 B1 e0 B1 G2 B1 G2'),
      b('C', 'A3 G0 B1 e0 B1 G0 B1 G0'), b('C', 'A3 G0 B1 e0 B1 G0 B1 G0'), b('G', 'E3 G0 B0 e3 B0 G0 B0 G0'), b('G', 'E3 G0 B0 e3 B0 G0 B0 G0'),
      b('Em', 'E0*8'),
    ],
  }),
  piece({
    ...lesson, id: 'p4-alternating', title: 'Steady alternating bass', level: 2, bpm: 84, grid: 1, backing: 'click',
    bars: [
      b('C', 'A3 D2 A3 D2'), b('C', 'A3 D2 A3 D2'), b('Am', 'A0 D2 A0 D2'), b('Am', 'A0 D2 A0 D2'),
      b('G', 'E3 D0 E3 D0'), b('G', 'E3 D0 E3 D0'), b('Em', 'E0 D2 E0 D2'), b('C', 'A3 D2 A3*2'),
    ],
  }),
  piece({
    ...lesson, id: 'p5-pinches', title: 'Pinches: bass and melody together', level: 2, bpm: 72, grid: 1, backing: 'click',
    bars: [
      b('C', 'A3+e0 D2 A3+B1 D2'), b('C', 'A3+B1 D2 A3+e0 D2'), b('Am', 'A0+e0 D2 A0+B1 D2'), b('Am', 'A0+B1 D2 A0+e0 D2'),
      b('G', 'E3+e3 D0 E3+B0 D0'), b('G', 'E3+B0 D0 E3+e3 D0'), b('Em', 'E0+B0 D2 E0+e0 D2'), b('C', 'A3+e0*4'),
    ],
  }),
  piece({
    ...lesson, id: 'p6-travis', title: 'A Travis-picking pattern', level: 3, bpm: 76, grid: 0.5, backing: 'click',
    about: 'The thumb never stops. Fingers fall between its beats.',
    bars: [
      b('C', 'A3+e0*2 D2 B1 A3 G0 D2*2'), b('C', 'A3+e0*2 D2 B1 A3 G0 D2*2'), b('Am', 'A0+e0*2 D2 B1 A0 G2 D2*2'), b('Am', 'A0+e0*2 D2 B1 A0 G2 D2*2'),
      b('G', 'E3+e3*2 D0 B0 E3 G0 D0*2'), b('G', 'E3+e3*2 D0 B0 E3 G0 D0*2'), b('Em', 'E0+e0*2 D2 B0 E0 G0 D2*2'), b('C', 'A3+e0*8'),
    ],
  }),
  piece({
    ...lesson, id: 'p7-melody-over-bass', title: 'Melody over bass', level: 3, bpm: 76, grid: 0.5, backing: 'click',
    bars: [
      v('C', 'A3*4 A3*4', 'e0*2 B3*2 B1*2 B3*2'), v('C', 'A3*4 D2*4', 'e0*2 e0*2 e0*4'), v('G', 'E3*4 D0*4', 'B3*2 B3*2 B3*4'), v('C', 'A3*4 D2*4', 'e0*2 e3*2 e3*4'),
      v('Am', 'A0*4 D2*4', 'e0*2 B1*2 G2*2 B1*2'), v('G', 'E3*4 D0*4', 'B0*2 B3*2 B0*2 G0*2'), v('G', 'E3*4 D0*4', 'G0*2 B0*2 B3*2 B0*2'), v('C', 'A3*8', 'B1*8'),
    ],
  }),
  piece({
    ...lesson, id: 'p8-first-walk', title: 'First Walk', level: 3, bpm: 80, grid: 0.5, backing: 'folk', bass: false,
    about: 'A whole little piece: arpeggios, pinches and a melody on top.',
    bars: [
      b('C', 'A3+e0 G0 B1 G0 D2 G0 B1 G0', { section: 'First part' }), b('Am', 'A0+e0 G2 B1 G2 D2 G2 B1 G2'), b('C', 'A3+B3 G0 B1 G0 D2 G0 B1 G0'), b('G', 'E3+B3 G0 B0 G0 D0 G0 B0 G0'),
      b('C', 'A3+e0 G0 B1 G0 D2 G0 B1 G0'), b('Am', 'A0+e0 G2 B1 G2 D2 G2 B1 G2'), b('G', 'E3+B3 G0 B0 G0 D0 G0 B0 B3'), b('C', 'A3+B1*8'),
      b('Em', 'E0+B0 D2 G0 B0 E0 D2 G0 B0', { section: 'Second part' }), b('C', 'A3+B1 D2 G0 B1 A3 D2 G0 B1'), b('G', 'E3+B0 D0 G0 B0 E3 D0 G0 B3'), b('C', 'A3+e0*8'),
    ],
  }),

  piece({
    ...song, id: 's4-slow-river', title: 'Slow River', level: 1, bpm: 66, grid: 0.5, backing: 'folk', bass: false,
    about: 'Gentle arpeggios with one bass note per bar.',
    bars: [
      b('Em', 'E0*2 G0 B0 e0*2 B0 G0', { section: 'Verse' }), b('C', 'A3*2 G0 B1 e0*2 B1 G0'), b('G', 'E3*2 G0 B0 e3*2 B0 G0'), b('D', 'D0*2 G2 B3 e2*2 B3 G2'),
      b('Em', 'E0*2 G0 B0 e0*2 B0 G0'), b('C', 'A3*2 G0 B1 e0*2 B1 G0'), b('D', 'D0*2 G2 B3 e2*2 B3 G2'), b('Em', 'E0*2 G0 B0 e0*4'),
      b('Am', 'A0*2 G2 B1 e0*2 B1 G2', { section: 'Middle' }), b('Em', 'E0*2 G0 B0 e0*2 B0 G0'), b('Am', 'A0*2 G2 B1 e0*2 e3 e0'), b('D', 'D0*2 G2 B3 e2*4'),
      b('Em', 'E0*2 G0 B0 e0*2 B0 G0', { section: 'Last verse' }), b('C', 'A3*2 G0 B1 e0*2 B1 G0'), b('G', 'E3*2 G0 B0 e3*2 B0 G0'), b('Em', 'E0*8'),
    ],
  }),
  piece({
    ...song, id: 's5-amazing-grace', title: 'Amazing Grace', level: 2, bpm: 80, meter: [3, 4], grid: 0.5, backing: 'waltz', bass: false,
    composer: 'Traditional ("New Britain", printed 1829). Words by John Newton, 1779', rights: 'Public domain tune and words. Own arrangement for FretCoach',
    source: 'Hymn tune "New Britain", public domain',
    bars: [
      { chord: 'C', melody: 'G0*2', meter: [1, 4], section: 'Verse', lyric: 'A-' },
      v('C', 'A3*2 D2*4', 'B1*4 e0 B1', { lyric: 'maz-ing' }), v('C', 'A3*2 D2*4', 'e0*4 B3*2', { lyric: 'grace, how' }), v('F', 'D3*6', 'B1*4 G2*2', { lyric: 'sweet the' }), v('C', 'A3*2 D2*4', 'G0*4 G0*2', { lyric: 'sound, that' }),
      v('C', 'A3*2 D2*4', 'B1*4 e0 B1', { lyric: 'saved a' }), v('C', 'A3*2 D2*4', 'e0*4 B3*2', { lyric: 'wretch like' }), v('G', 'E3*2 D0*4', 'e3*6', { lyric: 'me.' }), v('G', 'E3*2 D0*4', 'e3*4 e0*2', { lyric: 'I' }),
      v('C', 'A3*2 D2*4', 'e3*4 e0 B1', { lyric: 'once was' }), v('C', 'A3*2 D2*4', 'e0*4 B3*2', { lyric: 'lost, but' }), v('F', 'D3*6', 'B1*4 G2*2', { lyric: 'now am' }), v('C', 'A3*2 D2*4', 'G0*4 G0*2', { lyric: 'found, was' }),
      v('C', 'A3*2 D2*4', 'B1*4 e0 B1', { lyric: 'blind, but' }), v('G', 'E3*2 D0*4', 'e0*4 B3*2', { lyric: 'now I' }), v('C', 'A3*2 D2*2 A3*2', 'B1*6', { lyric: 'see.' }), v('C', 'A3*6', 'B1*6'),
    ],
  }),
  piece({
    ...song, id: 's6-greensleeves', title: 'Greensleeves', level: 3, bpm: 84, meter: [6, 8], grid: 0.25, backing: 'folk', bass: false,
    composer: 'Traditional, England, registered 1580', rights: 'Public domain tune and words. Own arrangement for FretCoach',
    source: 'English broadside ballad, public domain',
    bars: [
      { chord: 'Am', melody: 'G2*2', meter: [1, 8], section: 'Verse', lyric: 'A-' },
      v('Am', 'A0*6 D2*6', 'B1*4 B3*2 e0*3 e1 e0*2', { lyric: 'las, my love, you' }), v('G', 'E3*6 D0*6', 'B3*4 B0*2 G0*3 G2 B0*2', { lyric: 'do me wrong to' }),
      v('Am', 'A0*6 D2*6', 'B1*4 G2*2 G2*3 G1 G2*2', { lyric: 'cast me off dis-' }), v('E', 'E0*12', 'B0*4 G1*2 D2*4 G2*2', { lyric: 'court-eous-ly, and' }),
      v('Am', 'A0*6 D2*6', 'B1*4 B3*2 e0*3 e1 e0*2', { lyric: 'I have loved' }), v('G', 'E3*6 D0*6', 'B3*4 B0*2 G0*3 G2 B0*2', { lyric: 'you so long, de-' }),
      v('Am', 'A0*6 E0*6', 'B1*3 B0 G2*2 G1*3 D4 G1*2', { lyric: 'light-ing in your' }), v('Am', 'A0*6 D2*6', 'G2*12', { lyric: 'com-pa-ny.' }),
      v('C', 'A3*6 D2*6', 'e3*6 e3*3 e2 e0*2', { section: 'Chorus', lyric: 'Green-sleeves was' }), v('G', 'E3*6 D0*6', 'B3*4 B0*2 G0*3 G2 B0*2', { lyric: 'all my joy,' }),
      v('Am', 'A0*6 D2*6', 'B1*4 G2*2 G2*3 G1 G2*2', { lyric: 'Green-sleeves was' }), v('E', 'E0*12', 'B0*4 G1*2 D2*6', { lyric: 'my de-light,' }),
      v('C', 'A3*6 D2*6', 'e3*6 e3*3 e2 e0*2', { lyric: 'Green-sleeves was my' }), v('G', 'E3*6 D0*6', 'B3*4 B0*2 G0*3 G2 B0*2', { lyric: 'heart of gold, and' }),
      v('Am', 'A0*6 E0*6', 'B1*3 B0 G2*2 G1*3 D4 G1*2', { lyric: 'who but my la-dy' }), v('Am', 'A0*12', 'G2*12', { lyric: 'Green-sleeves.' }),
    ],
  }),
  piece({
    ...song, id: 's7-paper-lanterns', title: 'Paper Lanterns', level: 4, bpm: 88, grid: 0.5, backing: 'folk', bass: false,
    about: 'Travis picking all the way, with a tune hiding in the top strings.',
    bars: [
      b('C', 'A3+e0*2 D2 B1 A3 G0 D2 B1', { section: 'Theme' }), b('C', 'A3+e3*2 D2 B1 A3 e0 D2 B1'), b('Am', 'A0+e0*2 D2 B1 A0 G2 D2 B1'), b('Am', 'A0+B1*2 D2 e0 A0 B1 D2 G2'),
      b('G', 'E3+B3*2 D0 B0 E3 G0 D0 B0'), b('G', 'E3+e3*2 D0 B0 E3 B3 D0 B0'), b('C', 'A3+e0*2 D2 B1 A3 G0 D2 B1'), b('C', 'A3+B1*2 D2 G0 A3*4'),
      b('Em', 'E0+e0*2 D2 B0 E0 G0 D2 B0', { section: 'Middle' }), b('Em', 'E0+e3*2 D2 B0 E0 e0 D2 B0'), b('C', 'A3+e0*2 D2 B1 A3 G0 D2 B1'), b('G', 'E3+B3*2 D0 B0 E3 G0 D0 B0'),
      b('Em', 'E0+e0*2 D2 B0 E0 G0 D2 B0'), b('Am', 'A0+e0*2 D2 B1 A0 G2 D2 B1'), b('G', 'E3+B3*2 D0 B0 E3 G0 D0 B0'), b('G', 'E3+B0*2 D0 G0 E3*4'),
      b('C', 'A3+e0*2 D2 B1 A3 G0 D2 B1', { section: 'Theme again' }), b('Am', 'A0+e0*2 D2 B1 A0 G2 D2 B1'), b('G', 'E3+B3*2 D0 B0 E3 G0 D0 B0'), b('C', 'A3+e0*8'),
    ],
  }),
];
