import { b, piece } from './lang';

const lesson = { path: 'riffs', kind: 'lesson' } as const;
const riff = { path: 'riffs', kind: 'riff' } as const;

export const riffs = [
  piece({
    ...lesson, id: 'r1-one-string', title: 'A riff on one string', level: 1, bpm: 84, grid: 0.5, backing: 'rock',
    bars: [b('E5', 'E0*2 E0*2 E3*2 E0*2'), b('E5', 'E5*2 E3*2 E0*4'), b('E5', 'E0*2 E0*2 E3*2 E0*2'), b('E5', 'E5 E3 E2 E3 E0*4'), b('E5', 'E0*2 E0*2 E3*2 E0*2'), b('E5', 'E5*2 E3*2 E0*4'), b('E5', 'E0 E0 E3*2 E5 E5 E3*2'), b('E5', 'E0*8')],
  }),
  piece({
    ...lesson, id: 'r2-alternate', title: 'Alternate picking', level: 2, bpm: 84, grid: 0.5, backing: 'rock', alternate: true,
    bars: [
      b('Am', 'A0 A0 A0 A0 A0 A0 A0 A0'), b('Am', 'A0 A0 A3 A3 A2 A2 A0 A0'), b('Am', 'A0 A2 A3 A2 A0 A2 A3 A2'), b('Am', 'A0 A3 D0 A3 A2 A3 A0*2'),
      b('Am', 'A0 A0 D2 D2 A3 A3 A0 A0'), b('Am', 'A0 A2 A3 D0 D2 D0 A3 A2'), b('Am', 'A0 A2 A3 D0 D2 D3 D2 D0'), b('Am', 'A0*8'),
    ],
  }),
  piece({
    ...lesson, id: 'r3-power-chords', title: 'Power chords', level: 2, bpm: 88, grid: 1, backing: 'rock',
    bars: [
      b('E5', 'E0+A2 E0+A2 E0+A2*2'), b('G5', 'E3+A5 E3+A5 E3+A5*2'), b('A5', 'E5+A7 E5+A7 E5+A7*2'), b('E5', 'E0+A2 E0+A2 E0+A2*2'),
      b('C5', 'A3+D5 A3+D5 A3+D5*2'), b('D5', 'A5+D7 A5+D7 A5+D7*2'), b('G5', 'E3+A5*2 E5+A7*2', { chord: 'G5' }), b('E5', 'E0+A2*4'),
    ],
  }),
  piece({
    ...lesson, id: 'r4-palm-mute', title: 'Palm muting', level: 2, bpm: 92, grid: 0.5, backing: 'metal',
    bars: [
      b('E5', 'E0m*2 E0m*2 E0m*2 E0m*2'), b('E5', 'E0*2 E0*2 E0*2 E0*2'), b('E5', 'E0m E0m E0m E0m E0m E0m E0m E0m'), b('E5', 'E0m E0m E0m E0m E3*4'),
      b('E5', 'E0m E0m E0m E0m E5*2 E3*2'), b('A5', 'A0m A0m A0m A0m A3*4'), b('A5', 'A0m A0m A0m A0m A2*2 A0*2'), b('E5', 'E0*8'),
    ],
  }),
  piece({
    ...lesson, id: 'r5-legato', title: 'Hammer-ons and pull-offs', level: 3, bpm: 76, grid: 0.5, backing: 'rock',
    bars: [
      b('Am', 'A0*2 A2h*2 A0*2 A3h*2'), b('Am', 'D0*2 D2h*2 D0*2 D2h*2'), b('Am', 'A3*2 A0p*2 A2*2 A0p*2'), b('Am', 'D2*2 D0p*2 A3*4'),
      b('Am', 'G5 G7h*3 G7 G5p*3'), b('Am', 'B5 B8h*3 B8 B5p*3'), b('Am', 'G5 G7h G5p*2 D7*4'), b('Am', 'A0*8'),
    ],
  }),
  piece({
    ...lesson, id: 'r6-slides', title: 'Slides', level: 3, bpm: 76, grid: 0.5, backing: 'rock',
    bars: [
      b('Am', 'A3*2 A5s*6'), b('Am', 'A5*2 A3s*6'), b('Am', 'D5*2 D7s*6'), b('Am', 'D7*2 D5s*6'),
      b('Am', 'G5*2 G7s*2 G7*2 G5s*2'), b('Am', 'A5*2 A7s*2 D5*2 D7s*2'), b('Am', 'G7*2 G9s*2 G9*2 G7s*2'), b('Am', 'G5*2 D7*2 A7*4'),
    ],
  }),
  piece({
    ...lesson, id: 'r7-bends', title: 'Bends and vibrato', level: 4, bpm: 72, grid: 0.5, backing: 'blues',
    bars: [
      b('A5', 'G7*4 G9*4'), b('A5', 'G7b2*8'), b('A5', 'B8*4 B10*4'), b('A5', 'B8b2*8'),
      b('A5', 'G7b1*4 G5*4'), b('A5', 'G7v*8'), b('A5', 'B8b2*4 B5v*4'), b('A5', 'G7b2*4 D7v*4'),
    ],
  }),
  piece({
    ...lesson, id: 'r8-full-speed', title: 'A full riff at speed', level: 4, bpm: 116, grid: 0.5, backing: 'rock',
    bars: [
      b('A5', 'A0m A0m D7*2 A0m A0m D5*2'), b('A5', 'A0m A0m D7 D5p A7*4'), b('G5', 'E3+A5*2 E0m E0m E3+A5*2 E5*2'), b('A5', 'A0m A0m A3 A5s*3 A3*2'),
      b('A5', 'A0m A0m D7*2 A0m A0m D5*2'), b('A5', 'A0m A0m D7 D5p A7*4'), b('D5', 'A5+D7*2 A0m A0m A5+D7*2 A3+D5*2'), b('A5', 'G7b2*4 D7v*4'),
    ],
  }),

  piece({
    ...riff, id: 'g1-neon-sign', title: 'Neon Sign', level: 2, bpm: 112, grid: 0.5, backing: 'rock', about: 'Rock. One riff, two endings.',
    bars: [
      b('E5', 'E0*2 G0 E0 A2*2 A0 E3', { section: 'Riff' }), b('E5', 'E0*2 E3 E5 E3*2 E0*2'), b('E5', 'E0*2 G0 E0 A2*2 A0 E3'), b('G5', 'E3+A5*3 E5+A7*5'),
      b('E5', 'E0*2 G0 E0 A2*2 A0 E3'), b('E5', 'E0*2 E3 E5 E3*2 E0*2'), b('A5', 'A0*2 A0 A3 D2*2 D0 A3'), b('E5', 'E0+A2*8'),
    ],
  }),
  piece({
    ...riff, id: 'g2-back-steps', title: 'Back Steps', level: 3, bpm: 88, grid: 1 / 3, backing: 'blues', about: 'Blues shuffle in A: long-short, long-short.',
    bars: [
      b('A5', 'A0+D2*2 A0+D2 A0+D4*2 A0+D4 A0+D2*2 A0+D2 A0+D4*2 A0+D4', { section: 'A' }), b('A5', 'A0+D2*2 A0+D2 A0+D4*2 A0+D4 A0+D2*3 G0 G2h*2'),
      b('D5', 'D0+G2*2 D0+G2 D0+G4*2 D0+G4 D0+G2*2 D0+G2 D0+G4*2 D0+G4', { section: 'D' }), b('A5', 'A0+D2*2 A0+D2 A0+D4*2 A0+D4 A0+D2*3 G0 G2h*2'),
      b('E5', 'E0+A2*2 E0+A2 E0+A4*2 E0+A4 E0+A2*2 E0+A2 E0+A4*2 E0+A4', { section: 'Turnaround' }), b('A5', 'A3 A4h D2*4 A0*3 E3*3'), b('A5', 'A0*12'),
    ],
  }),
  piece({
    ...riff, id: 'g3-iron-stairs', title: 'Iron Stairs', level: 4, bpm: 126, grid: 0.25, backing: 'metal', about: 'Metal. Palm-muted gallop with open accents.',
    bars: [
      b('E5', 'E0m*2 E0m E0m E0m*2 E0m E0m E3+A5*4 E2+A4*4', { section: 'Gallop' }), b('E5', 'E0m*2 E0m E0m E0m*2 E0m E0m E5+A7*4 E3+A5*4'),
      b('E5', 'E0m*2 E0m E0m E0m*2 E0m E0m E3+A5*4 E2+A4*4'), b('G5', 'E0m*2 E0m E0m E1+A3*4 E0+A2*8'),
      b('A5', 'A0m*2 A0m A0m A0m*2 A0m A0m A3+D5*4 A2+D4*4'), b('E5', 'E0m*2 E0m E0m E0m*2 E0m E0m E3+A5*4 E2+A4*4'), b('C5', 'A3+D5*8 A2+D4*8'), b('E5', 'E0+A2*16'),
    ],
  }),
  piece({
    ...riff, id: 'g4-loose-change', title: 'Loose Change', level: 4, bpm: 92, grid: 0.25, backing: 'funk', about: 'Funk. The gaps and the dead notes matter as much as the notes.',
    bars: [
      b('Em', 'A7*2 Ax Ax D5 D7*2 Ax A7*2 .*2 D7 D5 A7*2', { section: 'Groove' }), b('Em', 'A7*2 Ax Ax D5 D7*2 Ax G7*2 G5 D7 D5*2 .*2'),
      b('Em', 'A7*2 Ax Ax D5 D7*2 Ax A7*2 .*2 D7 D5 A7*2'), b('A5', 'A5*2 A7*2 Ax Ax A5*2 E7*4 .*4'),
      b('Em', 'A7*2 Ax Ax D5 D7*2 Ax A7*2 .*2 D7 D5 A7*2'), b('Em', 'A7*2 Ax Ax D5 D7*2 Ax G7*2 G5 D7 D5*2 .*2'), b('A5', 'A5*2 A7*2 Ax Ax A5*2 E7*2 E5*2 E7*4'), b('Em', 'A7*8 .*8'),
    ],
  }),
  piece({
    ...riff, id: 'g5-fire-exit', title: 'Fire Exit', level: 3, bpm: 160, grid: 0.5, backing: 'punk', about: 'Punk. All downstrokes, no mercy.',
    bars: [
      b('A5', 'E5+A7 E5+A7 E5+A7 E5+A7 E5+A7 E5+A7 E5+A7 E5+A7', { section: 'Main' }), b('D5', 'A5+D7 A5+D7 A5+D7 A5+D7 A5+D7 A5+D7 A5+D7 A5+D7'),
      b('F5', 'E1+A3 E1+A3 E1+A3 E1+A3 E1+A3 E1+A3 E1+A3 E1+A3'), b('G5', 'E3+A5 E3+A5 E3+A5 E3+A5 E3+A5 E3+A5 E3+A5*2'),
      b('A5', 'E5+A7 E5+A7 E5+A7 E5+A7 E5+A7 E5+A7 E5+A7 E5+A7'), b('D5', 'A5+D7 A5+D7 A5+D7 A5+D7 A5+D7 A5+D7 A5+D7 A5+D7'), b('G5', 'E3+A5*4 E3+A5*4'), b('A5', 'E5+A7*8'),
    ],
  }),
  piece({
    ...riff, id: 'g6-long-way-round', title: 'Long Way Round', level: 4, bpm: 84, grid: 0.5, backing: 'rock', about: 'Slow rock lead: bends, slides and vibrato that have room to sing.',
    bars: [
      b('A5', 'G7b2*3 G5 D7*4', { section: 'Lead' }), b('G5', 'D5*2 D7s*2 D7v*4'), b('F5', 'G7b2*3 G5 D7*2 D5*2'), b('G5', 'D5*2 A7*2 D5v*4'),
      b('A5', 'G5 G7h*3 B5*4'), b('G5', 'B8b2*4 B5*2 G7*2'), b('F5', 'G7*2 G5p*2 D7*4'), b('A5', 'D7v*8'),
    ],
  }),
  piece({
    path: 'riffs', kind: 'song', id: 's8-static', title: 'Static', level: 3, bpm: 118, grid: 0.5, backing: 'rock', about: 'A whole rock song built from riffs: muted verse, big chorus, short solo.',
    bars: [
      b('E5', 'E0*2 G0 E0 A2*2 A0 E3', { section: 'Intro' }), b('E5', 'E0*2 E3 E5 E3*2 E0*2'), b('E5', 'E0*2 G0 E0 A2*2 A0 E3'), b('G5', 'E3+A5*4 E5+A7*4'),
      b('E5', 'E0m E0m E0m E0m E3*2 E0m E0m', { section: 'Verse' }), b('E5', 'E0m E0m E0m E0m A2*2 A0*2'), b('G5', 'E3m E3m E3m E3m E5*2 E3m E3m'), b('A5', 'A0m A0m A0m A0m A3*2 A2*2'),
      b('E5', 'E0m E0m E0m E0m E3*2 E0m E0m'), b('E5', 'E0m E0m E0m E0m A2*2 A0*2'), b('C5', 'A3m A3m A3m A3m A3m A3m A3m A3m'), b('D5', 'A5m A5m A5m A5m A5+D7*4'),
      b('E5', 'E0+A2*2 E0+A2 E0+A2 E0+A2*4', { section: 'Chorus' }), b('C5', 'A3+D5*2 A3+D5 A3+D5 A3+D5*4'), b('G5', 'E3+A5*2 E3+A5 E3+A5 E3+A5*4'), b('D5', 'A5+D7*2 A5+D7 A5+D7 A5+D7*4'),
      b('E5', 'E0+A2*2 E0+A2 E0+A2 E0+A2*4'), b('C5', 'A3+D5*2 A3+D5 A3+D5 A3+D5*4'), b('G5', 'E3+A5*4 A5+D7*4'), b('E5', 'E0+A2*8'),
      b('E5', 'G9b2*4 G7*2 D9*2', { section: 'Solo' }), b('C5', 'D9*2 G7*2 G9v*4'), b('G5', 'B8 B10h*3 B8*2 G9*2'), b('D5', 'G7*2 G9s*2 G9v*4'),
      b('E5', 'E0*2 G0 E0 A2*2 A0 E3', { section: 'Ending' }), b('E5', 'E0*2 E3 E5 E3*2 E0*2'), b('G5', 'E3+A5*4 E5+A7*4'), b('E5', 'E0+A2*8'),
    ],
  }),
  piece({
    path: 'riffs', kind: 'song', id: 's9-night-shift', title: 'Night Shift', level: 4, bpm: 96, grid: 1 / 3, backing: 'blues', about: 'A twelve-bar blues in A, once as rhythm and once as lead.',
    bars: [
      ...['A', 'A', 'A', 'A', 'D', 'D', 'A', 'A', 'E', 'D', 'A', 'E'].map((c, i) => {
        const [lo, hi] = c === 'A' ? ['A0', 'D'] : c === 'D' ? ['D0', 'G'] : ['E0', 'A'];
        const shuffle = `${lo}+${hi}2*2 ${lo}+${hi}2 ${lo}+${hi}4*2 ${lo}+${hi}4`;
        return b(`${c}5`, `${shuffle} ${shuffle}`, i === 0 ? { section: 'Rhythm' } : {});
      }),
      b('A5', 'G5*2 G7h G7*3 B5*2 G7 G5*3', { section: 'Lead' }), b('A5', 'D7v*9 .*3'), b('A5', 'G5*2 G7h G7*3 B5*2 B8 B5*3'), b('A5', 'G7b2*6 G5*3 D7*3'),
      b('D5', 'B8b2*6 B5*3 G7*3'), b('D5', 'G5*3 G7*3 G7v*6'), b('A5', 'G5*2 G7h G7*3 B5*2 G7 G5*3'), b('A5', 'D7*3 D5p*3 A7*6'),
      b('E5', 'A7*3 A7*2 A5p D5*3 D7*3'), b('D5', 'D7*3 G5*3 G7b2*6'), b('A5', 'G5*3 D7*3 D5*3 A7*3'), b('A5', 'A7v*12'),
    ],
  }),
];
