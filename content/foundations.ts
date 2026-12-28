import { b, piece } from './lang';

export const foundations = [
  piece({
    id: 'f2-open-strings', title: 'Open Strings', path: 'foundations', kind: 'lesson', level: 1, bpm: 70, grid: 1, backing: 'none',
    bars: [
      b('Em', 'E0 E0 A0 A0'), b('Em', 'D0 D0 G0 G0'), b('Em', 'B0 B0 e0 e0'),
      b('Em', 'e0 B0 G0 D0'), b('Em', 'A0 E0 D0 B0'), b('Em', 'E0 G0 A0 e0'),
    ],
  }),
  piece({
    id: 'f3-first-frets', title: 'First Frets', path: 'foundations', kind: 'lesson', level: 1, bpm: 70, grid: 1, backing: 'none',
    bars: [
      b('C', 'e0 e1 e3 e1'), b('G', 'B0 B1 B3 B1'), b('Am', 'G0 G2 G0 G2'),
      b('C', 'e3 e1 e0 B3'), b('G', 'B1 B0 G2 G0'), b('C', 'B1 e0 B3 B1'),
    ],
  }),
  piece({
    id: 'f4-little-steps', title: 'Little Steps', path: 'foundations', kind: 'lesson', level: 1, bpm: 72, grid: 1, backing: 'folk',
    bars: [
      b('C', 'e0 B3 B1 B3'), b('C', 'e0 e0 e0*2'), b('G', 'B3 B3 B3*2'), b('C', 'e0 e3 e3*2'),
      b('C', 'e0 B3 B1 B3'), b('Am', 'e0 e1 e0 B3'), b('G', 'B3 B1 B0 B3'), b('C', 'B1*4'),
    ],
  }),
  piece({
    id: 'f7-changes', title: 'Changing Chords', path: 'foundations', kind: 'lesson', level: 2, bpm: 60, grid: 2, backing: 'click',
    bars: [
      b('Em', '@Em @Em'), b('Am', '@Am @Am'), b('Em', '@Em @Em'), b('Am', '@Am @Am'),
      b('C', '@C @C'), b('G', '@G @G'), b('D', '@D @D'), b('G', '@G @G'),
      b('Em', '@Em @Am'), b('C', '@C @G'), b('D', '@D @D'), b('G', '@G*2'),
    ].map((x, i) => (i === 11 ? { ...x, play: '@G*2' } : x)),
  }),
  piece({
    id: 'f8-strumming', title: 'Strumming in Time', path: 'foundations', kind: 'lesson', level: 2, bpm: 76, grid: 0.5, backing: 'pop',
    bars: [
      b('Em', '@Em*2 @Em*2 @Em*2 @Em*2'), b('Em', '@Em*2 @Em*2 @Em*2 @Em*2'),
      b('G', '@G*2 @G*2 @G*2 @G*2'), b('G', '@G*2 @G*2 @G*2 @G*2'),
      b('Em', '@Em*2 @Em @Em^ @Em*2 @Em @Em^'), b('C', '@C*2 @C @C^ @C*2 @C @C^'),
      b('G', '@G*2 @G @G^ @G*2 @G @G^'), b('D', '@D*2 @D @D^ @D*2 @D*2'), b('G', '@G*8'),
    ],
  }),

  piece({
    id: 's1-first-light', title: 'First Light', path: 'foundations', kind: 'song', level: 1, bpm: 84, grid: 1, backing: 'folk',
    about: 'A slow tune on the three thinnest strings.',
    bars: [
      b('G', 'B3*2 B0 G0', { section: 'Verse' }), b('C', 'B1*2 G0 B1'), b('G', 'B3 B0 G0 B0'), b('D', 'G2*4'),
      b('G', 'B3*2 B0 G0'), b('C', 'B1 B3 e0*2'), b('D', 'B3 B1 G2 B1'), b('G', 'B0*4'),
      b('C', 'e0*2 e3 e0', { section: 'Chorus' }), b('G', 'B3 e0 B3 B0'), b('C', 'e0 e3 e0 B3'), b('D', 'G2 B0 B1*2'),
      b('Em', 'B0*2 e0 B0'), b('C', 'B1 G0 B1*2'), b('D', 'G2 B1 B0 G2'), b('G', 'G0*4'),
      b('G', 'B3*2 B0 G0', { section: 'Ending' }), b('C', 'B1*2 G0*2'), b('D', 'G2 B0 B1 G2'), b('G', 'G0*4'),
    ],
  }),
  piece({
    id: 's2-porch-swing', title: 'Porch Swing', path: 'foundations', kind: 'song', level: 2, bpm: 88, grid: 0.5, backing: 'pop',
    about: 'Your five chords, with a short tune between the verses.',
    bars: [
      b('G', '@G*2 @G*2 @G*2 @G*2', { section: 'Verse' }), b('G', '@G*2 @G*2 @G*2 @G*2'), b('C', '@C*2 @C*2 @C*2 @C*2'), b('G', '@G*2 @G*2 @G*4'),
      b('Em', '@Em*2 @Em*2 @Em*2 @Em*2'), b('Am', '@Am*2 @Am*2 @Am*2 @Am*2'), b('D', '@D*2 @D*2 @D*2 @D*2'), b('D', '@D*4 .*4'),
      b('G', 'G0*2 B0*2 B3*2 B0*2', { section: 'Tune' }), b('C', 'B1*2 B0 B1 B3*4'), b('Am', 'B1*2 B0*2 G2*4'), b('D', 'G2*2 B0*2 B1*4'),
      b('G', '@G*2 @G*2 @G*2 @G*2', { section: 'Chorus' }), b('C', '@C*2 @C*2 @C*2 @C*2'), b('Em', '@Em*2 @Em*2 @Em*2 @Em*2'), b('D', '@D*2 @D*2 @D*4'),
      b('G', '@G*2 @G*2 @G*2 @G*2'), b('C', '@C*2 @C*2 @C*2 @C*2'), b('D', '@D*2 @D*2 @D*2 @D*2'), b('G', '@G*8'),
    ],
  }),
  piece({
    id: 's3-night-bus', title: 'Night Bus', path: 'foundations', kind: 'song', level: 3, bpm: 108, grid: 0.5, backing: 'rock', alternate: true,
    about: 'Eighth notes on all six strings. The first one that wants alternate picking.',
    bars: [
      b('Em', 'E0*2 E0 E3 A0*2 A2*2', { section: 'Intro' }), b('Em', 'E0*2 E0 E3 A2 A0 E3*2'), b('Em', 'E0*2 E0 E3 A0*2 A2*2'), b('D', 'D0*2 A2 A0 E3*4'),
      b('Em', 'G0 G2 B0*2 G2 G0 D2*2', { section: 'Verse' }), b('C', 'G0*2 G0 G2 B1*4'), b('G', 'B0*2 B0 B3 B0 G2 G0*2'), b('D', 'G2*2 G0 D2 D0*4'),
      b('Em', 'G0 G2 B0*2 G2 G0 D2*2'), b('C', 'G0*2 G0 G2 B1*2 B3*2'), b('D', 'B3*2 B1 B0 G2*2 G0*2'), b('Em', 'D2*8'),
      b('C', 'e0*2 e0 B3 B1*2 B3*2', { section: 'Chorus' }), b('G', 'B3*2 B0 G0 B0*4'), b('D', 'G2 B0 B1 B3 G2*2 B1*2'), b('Em', 'B0*2 G0*2 D2*4'),
      b('C', 'e0*2 e0 B3 B1*2 B3*2'), b('G', 'B3 e0 e3*2 B3 B0 G0*2'), b('D', 'G2*2 B0 B1 G2 G0 D2*2'), b('Em', 'D2*8'),
      b('Em', 'E0*2 E0 E3 A0*2 A2*2', { section: 'Ending' }), b('Em', 'E0*2 E0 E3 A2 A0 E3*2'), b('D', 'D0*2 A2 A0 E3*2 A0*2'), b('Em', 'E0*8'),
    ],
  }),
];
