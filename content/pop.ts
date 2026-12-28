/** New songs in today's pop sounds. Tunes, words and arrangements are original. */
import { b, piece, v, type BarSpec } from './lang';

const RIGHTS = 'Original, words and music written for FretCoach';
const strum = (c: string): string => `@${c}*2 @${c} @${c}^*2 @${c}^ @${c} @${c}^`;
const four = (c: string): string => `@${c}*2 @${c}*2 @${c}*2 @${c}*2`;
const eight = (note: string): string => Array(8).fill(note).join(' ');
/** Adds the singer to a bar. */
const with_ = (bar: BarSpec, sing: string, lyric: string, more: Partial<BarSpec> = {}): BarSpec => ({ ...bar, sing, lyric, ...more });

// ----- Paper Phones

const phonesVerse = (words: string[]): BarSpec[] => ['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C'].map((c, i) => with_(b(c, four(c)), [
  'D4 D4 B3 D4*2 .*3', 'A3 B3 A3*4 .*2', 'G4 G4 E4 D4*2 .*3', 'E4 D4 C4 D4*3 .*2', 'D4 D4 B3 D4*2 .*3', 'A3 B3 A3*4 .*2', 'G4 G4 E4 D4*2 .*3', 'E4 D4 C4*4 .*2',
][i], words[i], i ? {} : { section: 'Verse' }));
const phonesChorus = (last: string): BarSpec[] => ['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C'].map((c, i) => with_(b(c, strum(c)), [
  'D5*2 B4*2 D5*2 B4*2', 'A4 A4 B4 A4*2 F#4*3', 'B4*2 G4*2 B4*2 G4*2', 'G4 G4 A4 G4*2 E4*3', 'D5*2 B4*2 D5*2 B4*2', 'A4 A4 B4 A4*2 F#4*3', 'B4*2 G4*2 B4*2 G4*2', 'E4 G4 A4 G4*2 G4*3',
][i], ['hel-lo, hel-lo', 'can you hear me now', 'hel-lo, hel-lo', 'I’m on my way down', 'hel-lo, hel-lo', 'can you hear me now', 'hel-lo, hel-lo', last][i], i ? {} : { section: 'Chorus' }));

// ----- City on Mute

const hook = (sing: string[], words: string[], first: string): BarSpec[] => ['Am', 'F', 'C', 'G'].map((c, i) => with_(b(c, [
  'G5*2 G5 G7*2 B5*3', 'G5*2 G5 G7*2 G5*3', 'B5*2 B5 B8*2 B5*3', 'G7*2 G7 B5*2 G7*3',
][i]), sing[i], words[i], i ? {} : { section: first }));
const mutedVerse = (words: string[]): BarSpec[] => ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'].map((c, i) => with_(b(c, eight({ Am: 'A0m', F: 'E1m', C: 'A3m', G: 'E3m' }[c]!)), [
  'A4 A4 A4 C5*2 A4*3', 'A4 G4 F4 A4*3 .*2', 'G4 G4 G4 C5*2 G4*3', 'D4 E4 G4*4 .*2', 'A4 A4 A4 C5*2 A4*3', 'A4 G4 F4 A4*3 .*2', 'G4 G4 G4 C5*2 E5*3', 'D5 C5 B4*4 .*2',
][i], words[i], i ? {} : { section: 'Verse' }));
const muteBuild = (): BarSpec[] => [
  with_(b('F', 'E1+A3*8'), 'C5*2 A4*2 C5*4', 'turn it down', { section: 'Pre-Chorus' }), with_(b('G', 'E3+A5*8'), 'D5*2 B4*2 D5*4', 'turn it down'),
  with_(b('Am', 'A0+D2*8'), 'E5*2 C5*2 E5*4', 'let the night'), with_(b('G', 'E3+A5*4 E3+A5*2 E3+A5*2'), 'D5*3 B4*5', 'come round'),
];
const muteChorus = (): BarSpec[] => [
  ...hook(['C5*2 C5 D5*2 E5*3', 'C5*2 C5 D5*2 C5*3', 'E5*2 E5 G5*2 E5*3', 'D5*2 D5 E5*2 D5*3'], ['put the ci-ty on', 'put the ci-ty on', 'put the ci-ty on', 'put it all on mute'], 'Chorus'),
  ...hook(['C5*2 C5 D5*2 E5*3', 'C5*2 C5 D5*2 C5*3', 'E5*2 E5 G5*2 E5*3', 'D5*2 B4 A4*5'], ['on-ly you and I', 'un-der all this light', 'put the ci-ty on', 'on mute'], 'Chorus'),
];

// ----- Half Past Summer

const TRIADS: Record<string, [string, string]> = { F: ['G5+B6+e5', 'Gx+Bx+ex'], G: ['G7+B8+e7', 'Gx+Bx+ex'], Em: ['G9+B8+e7', 'Gx+Bx+ex'], Am: ['G5+B5+e5', 'Gx+Bx+ex'] };
const funky = (c: string): string => { const [y, x] = TRIADS[c]; return `${y}*2 ${x} ${x} ${y} ${x} ${y}*2 ${x} ${y} .*2 ${y} ${x} ${y}*2`; };
const sparse = (c: string): string => { const [y, x] = TRIADS[c]; return `${y}*2 ${x} ${x} .*4 ${y}*2 ${x} ${x} .*4`; };
const summer = (play: (c: string) => string, sing: string[], words: string[], section: string): BarSpec[] => sing.map((s, i) => {
  const c = ['F', 'G', 'Em', 'Am'][i % 4];
  return with_(b(c, play(c)), s, words[i], { singGrid: 0.5, ...(i ? {} : { section }) });
});

// ----- Low Battery

const PICK: Record<string, [string, string]> = {
  Em: ['E0*4 D2*4', '. G0 B0 e0 . G0 B0 G0'], C: ['A3*4 D2*4', '. G0 B1 e0 . G0 B1 G0'], G: ['E3*4 D0*4', '. G0 B0 e3 . G0 B0 G0'], D: ['D0*4 D0*4', '. G2 B3 e2 . G2 B3 G2'],
};
const picked = (c: string): BarSpec => v(c, ...PICK[c]);
const pinched = (c: string): BarSpec => v(c, PICK[c][0], { Em: 'B0 G0 B0 e0 B0 G0 B0 G0', C: 'B1 G0 B1 e0 B1 G0 B1 G0', G: 'B0 G0 B0 e3 B0 G0 B0 G0', D: 'B3 G2 B3 e2 B3 G2 B3 G2' }[c]!);
const low = (make: (c: string) => BarSpec, sing: string[], words: string[], section: string): BarSpec[] => sing.map((s, i) => with_(make(['Em', 'C', 'G', 'D'][i % 4]), s, words[i], i ? {} : { section }));

// ----- Glass Elevator

const POWER: Record<string, string> = { C: 'A3+D5', G: 'E3+A5', Am: 'A0+D2', F: 'E1+A3' };
const LOW: Record<string, string> = { C: 'A3m', G: 'E3m', Am: 'A0m', F: 'E1m' };
const lift = (play: (c: string) => string, sing: string[], words: string[], section: string): BarSpec[] => sing.map((s, i) => {
  const c = ['C', 'G', 'Am', 'F'][i % 4];
  return with_(b(`${c.replace('m', '')}5`, play(c)), s, words[i], i ? {} : { section });
});
const drive = (c: string): string => `${POWER[c]}*2 ${Array(6).fill(POWER[c]).join(' ')}`;

export const pop = [
  piece({
    id: 'q1-paper-phones', title: 'Paper Phones', path: 'foundations', kind: 'song', level: 2, bpm: 104, grid: 0.5, backing: 'indie', composer: 'FretCoach', rights: RIGHTS,
    about: 'Bright strummed pop with four open chords and a chorus that sticks.',
    bars: [
      ...['G', 'D', 'Em', 'C'].map((c, i) => b(c, `@${c}*8`, i ? {} : { section: 'Intro' })),
      ...phonesVerse(['two pa-per cups', 'and a string', 'you on the roof', 'me on the stairs', 'I heard you laugh', 'down the line', 'like you were right', 'o-ver there']),
      with_(b('Am', '@Am*4 @Am*4'), 'C5 B4 A4 G4*2 .*3', 'no-bo-dy calls', { section: 'Pre-Chorus' }), with_(b('C', '@C*4 @C*4'), 'G4 A4 G4 E4*2 .*3', 'no-bo-dy knows'),
      with_(b('D', '@D*2 @D*2 @D*2 @D*2'), 'A4 A4 A4 B4*2 .*3', 'pull the string tight'), with_(b('D', '@D*2 @D*2 @D @D^ @D @D^'), 'A4 B4 C5 D5*3 .*2', 'and here it goes'),
      ...phonesChorus('talk to me now'),
      ...phonesVerse(['ten years a-go', 'and a mile', 'I kept my cup', 'up on the shelf', 'some-times I still', 'say good night', 'as if you were', 'some-where else']),
      ...phonesChorus('talk to me now'), b('G', '@G*8'),
    ],
  }),
  piece({
    id: 'q2-city-on-mute', title: 'City on Mute', path: 'riffs', kind: 'song', level: 3, bpm: 152, grid: 0.5, backing: 'synthwave', composer: 'FretCoach', rights: RIGHTS,
    about: 'Night-drive synth pop: palm-muted verses and a guitar hook you share with the singer.',
    bars: [
      ...hook(['.*8', '.*8', '.*8', '.*8'], ['', '', '', ''], 'Intro'),
      ...mutedVerse(['e-very win-dow glows', 'no one is home', 'e-very sig-nal slows', 'wait-ing a-lone', 'I can hear your shoes', 'cross-ing the street', 'I can hear the blue', 'un-der your feet']),
      ...muteBuild(), ...muteChorus(),
      ...mutedVerse(['tra-ffic like a sea', 'pull-ing a-way', 'no-thing left to be', 'no-thing to say', 'I can hear your coat', 'brush-ing the wall', 'I can hear the hope', 'un-der it all']),
      ...muteBuild(), ...muteChorus(), b('Am', 'A0+D2*8'),
    ],
  }),
  piece({
    id: 'q3-half-past-summer', title: 'Half Past Summer', path: 'riffs', kind: 'song', level: 4, bpm: 108, grid: 0.25, backing: 'disco', composer: 'FretCoach', rights: RIGHTS,
    about: 'Disco pop. Three-string chords, and dead notes that make people dance.',
    bars: [
      ...summer(sparse, ['.*8', '.*8', '.*8', '.*8'], ['', '', '', ''], 'Intro'),
      ...summer(sparse, ['A4 A4 G4 A4*2 C5*3', 'B4 A4 G4*4 .*2', 'G4 G4 E4 G4*2 B4*3', 'A4 G4 E4*4 .*2', 'A4 A4 G4 A4*2 C5*3', 'B4 A4 G4*4 .*2', 'G4 G4 E4 G4*2 B4*3', 'A4 B4 C5*4 .*2'],
        ['sun-burn on my shoul-ders', 'sand in my bed', 'you said it gets ol-der', 'not what you said', 'pic-nic in the car park', 'mu-sic too loud', 'leave it on till way dark', 'don’t turn it down'], 'Verse'),
      ...summer(funky, ['C5*2 C5*2 A4*2 C5*2', 'D5*3 B4*5', 'B4*2 B4*2 G4*2 B4*2', 'C5*3 A4*5', 'C5*2 C5*2 A4*2 C5*2', 'D5*3 B4*5', 'B4*2 B4*2 G4*2 B4*2', 'A4*8'],
        ['it’s half past sum-', 'mer now', 'and I’m not go-ing', 'home now', 'it’s half past sum-', 'mer now', 'and I’m not go-ing', 'home'], 'Chorus'),
      ...summer(sparse, ['A4 A4 G4 A4*2 C5*3', 'B4 A4 G4*4 .*2', 'G4 G4 E4 G4*2 B4*3', 'A4 B4 C5*4 .*2'], ['Sep-tem-ber is knock-ing', 'don’t let it in', 'we’re still on-ly walk-ing', 'where we’ve just been'], 'Verse'),
      ...summer(funky, ['C5*2 C5*2 A4*2 C5*2', 'D5*3 B4*5', 'B4*2 B4*2 G4*2 B4*2', 'C5*3 A4*5', 'C5*2 C5*2 A4*2 C5*2', 'D5*3 B4*5', 'B4*2 B4*2 G4*2 B4*2', 'A4*8'],
        ['it’s half past sum-', 'mer now', 'and I’m not go-ing', 'home now', 'it’s half past sum-', 'mer now', 'and I’m not go-ing', 'home'], 'Chorus'),
      b('F', 'G5+B6+e5*16'),
    ],
  }),
  piece({
    id: 'q4-low-battery', title: 'Low Battery', path: 'fingerstyle', kind: 'song', level: 3, bpm: 76, grid: 0.5, ring: true, fingers: true, backing: 'trap', bass: true, composer: 'FretCoach', rights: RIGHTS,
    about: 'A slow, dark pop ballad: rolling arpeggios over a deep bass.',
    bars: [
      ...['Em', 'C', 'G', 'D'].map((c, i) => ({ ...picked(c), ...(i ? {} : { section: 'Intro' }) })),
      ...low(picked, ['B4 B4 A4 G4*2 E4*3', 'G4 G4 A4 G4*3 .*2', 'B4 B4 A4 G4*2 D4*3', 'F#4 G4 A4*4 .*2', 'B4 B4 A4 G4*2 E4*3', 'G4 G4 A4 G4*3 .*2', 'B4 B4 A4 G4*2 D4*3', 'F#4 E4 D4*4 .*2'],
        ['one per-cent and fall-ing', 'don’t hang up yet', 'lit-tle red light call-ing', 'and I for-get', 'all the things I meant to', 'say in the light', 'type it out and send you', 'on-ly good night'], 'Verse'),
      ...low(pinched, ['E5*3 D5 B4*4', 'C5*2 B4*2 G4*4', 'D5*3 B4 G4*4', 'A4*2 B4*2 A4*4', 'E5*3 D5 B4*4', 'C5*2 B4*2 G4*4', 'D5*3 B4 G4*4', 'A4*2 F#4*2 E4*4'],
        ['low, low bat-', 'tery on love', 'low, low bat-', 'not e-nough', 'low, low bat-', 'tery on love', 'low, low bat-', 'not e-nough'], 'Chorus'),
      ...low(picked, ['.*8', '.*8', '.*8', '.*8'], ['', '', '', ''], 'Bridge'),
      ...low(pinched, ['E5*3 D5 B4*4', 'C5*2 B4*2 G4*4', 'D5*3 B4 G4*4', 'A4*2 F#4*2 E4*4'], ['low, low bat-', 'tery on love', 'low, low bat-', 'not e-nough'], 'Chorus'),
      { chord: 'Em', play: 'E0+G0+B0+e0*8' },
    ],
  }),
  piece({
    id: 'q5-glass-elevator', title: 'Glass Elevator', path: 'riffs', kind: 'song', level: 3, bpm: 164, grid: 0.5, backing: 'punk', composer: 'FretCoach', rights: RIGHTS,
    about: 'Pop punk the way it came back: muted verses, power chords, one big chorus.',
    bars: [
      ...lift(drive, ['.*8', '.*8', '.*8', '.*8'], ['', '', '', ''], 'Intro'),
      ...lift((c) => eight(LOW[c]), ['E4 E4 G4 E4*2 G4*3', 'D4 D4 G4*4 .*2', 'C4 C4 E4 A4*2 G4*3', 'F4 E4 C4*4 .*2', 'E4 E4 G4 E4*2 G4*3', 'D4 D4 G4*4 .*2', 'C5 C5 B4 A4*2 G4*3', 'A4 G4 A4*4 .*2'],
        ['press the but-ton twice now', 'thir-ty floors', 'all the lit-tle lights now', 'all those doors', 'e-very-bo-dy’s star-ing', 'at their shoes', 'I’m the on-ly one here', 'wav-ing at you'], 'Verse'),
      ...lift(drive, ['G4*2 C5*2 C5*2 E5*2', 'D5*3 B4*5', 'C5*2 C5*2 B4*2 A4*2', 'A4*3 C5*5', 'G4*2 C5*2 C5*2 E5*2', 'D5*3 B4*5', 'C5*2 C5*2 B4*2 A4*2', 'G4*8'],
        ['we’re go-ing up', 'and up', 'and no-thing here', 'can stop', 'a glass e-le-', 'va-tor', 'and I don’t want', 'to stop'], 'Chorus'),
      ...lift((c) => `${POWER[c]}*8`, ['.*8', '.*8', '.*8', '.*8'], ['', '', '', ''], 'Bridge'),
      ...lift(drive, ['G4*2 C5*2 C5*2 E5*2', 'D5*3 B4*5', 'C5*2 C5*2 B4*2 A4*2', 'A4*3 C5*5', 'G4*2 C5*2 C5*2 E5*2', 'D5*3 B4*5', 'C5*2 C5*2 B4*2 A4*2', 'G4*8'],
        ['we’re go-ing up', 'and up', 'and no-thing here', 'can stop', 'a glass e-le-', 'va-tor', 'and I don’t want', 'to stop'], 'Chorus'),
      b('C5', 'A3+D5*8'),
    ],
  }),
];
