/**
 * The chords behind big hits, as loops to strum. Only the order of the chords comes from the song, which nobody
 * owns; the strumming, the tempo feel and the backing are FretCoach's. No tune, words, riff or recording is used.
 * Each order was checked against the source named with it.
 */
import type { PopStyle } from '../src/engine/chart';
import { b, piece, type BarSpec } from './lang';

/** One bar of strumming on a chord, in eighth notes. */
const STRUMS = {
  half: (c: string) => `@${c}*4 @${c}*4`,
  four: (c: string) => `@${c}*2 @${c}*2 @${c}*2 @${c}*2`,
  /** Down, down-up, up-down-up: fits half of all pop songs. */
  island: (c: string) => `@${c}*2 @${c} @${c}^*2 @${c}^ @${c} @${c}^`,
  steady: (c: string) => `@${c}*2 @${c} @${c}^ @${c}*2 @${c} @${c}^`,
  push: (c: string) => `@${c}*3 @${c}^ @${c}*2 @${c} @${c}^`,
  /** Slow six: one, two, three, four, five, six. */
  six: (c: string) => `@${c}*2 @${c} @${c}*2 @${c}^`,
  sixHalf: (c: string) => `@${c}*3 @${c}*3`,
} as const;

interface Hit { id: string; song: string; artist: string; chords: string[]; bpm: number; style: PopStyle; strum: keyof typeof STRUMS; level: number; source: string; /** Fret of the capo that makes it sound in the record's key. */ capo?: number; bars?: number; six?: boolean }

const loop = (h: Hit) => {
  const cycle = h.chords.flatMap((c) => Array<string>(h.bars ?? 1).fill(c));
  const two = cycle.length < 8 ? [...cycle, ...cycle] : cycle;
  const pass = (how: keyof typeof STRUMS, section: string): BarSpec[] => two.map((c, i) => b(c, STRUMS[how](c), i ? {} : { section }));
  const whole = h.six ? 6 : 8;
  return piece({
    id: h.id, title: `Chords of “${h.song}”`, path: 'foundations', kind: 'song', level: h.level, bpm: h.bpm, meter: h.six ? [6, 8] : [4, 4], grid: 0.5, backing: h.style,
    composer: 'Chord loop with FretCoach’s own backing', rights: 'The order of the chords only, which is free for everyone. Tune, words and recording belong to their owners and are not used',
    source: h.source,
    about: `The chords behind “${h.song}” by ${h.artist}: ${h.chords.join(', ')}. ${h.capo ? `Put a capo on fret ${h.capo} to play along with the record.` : 'No capo needed to play along with the record.'}`,
    bars: [
      ...cycle.map((c, i) => b(c, `@${c}*${whole}`, i ? {} : { section: 'Whole Strums' })),
      ...pass(h.six ? 'sixHalf' : 'half', 'Two in a Bar'), ...pass(h.strum, 'Full Pattern'), b(h.chords[0], `@${h.chords[0]}*${whole}`),
    ],
  });
};

export const HITS: Hit[] = [
  { id: 'h1-flowers', song: 'Flowers', artist: 'Miley Cyrus', chords: ['Am', 'Dm', 'G', 'C'], bpm: 116, style: 'disco', strum: 'steady', level: 2, source: 'robinfrederick.com, Hit Song Guide: "Flowers"' },
  { id: 'h2-birds', song: 'Birds of a Feather', artist: 'Billie Eilish', chords: ['D', 'Bm', 'Em', 'A'], bpm: 104, style: 'synthwave', strum: 'island', level: 3, source: 'MusicRadar, Finneas on how the song was written' },
  { id: 'h3-riptide', song: 'Riptide', artist: 'Vance Joy', chords: ['Am', 'G', 'C', 'C'], bpm: 102, style: 'indie', strum: 'island', level: 1, capo: 1, source: 'ukutabs.com and ukulelego.com lessons' },
  { id: 'h4-counting', song: 'Counting Stars', artist: 'OneRepublic', chords: ['Am', 'C', 'G', 'F'], bpm: 122, style: 'dance', strum: 'steady', level: 2, capo: 4, source: 'Wikipedia, "Counting Stars"' },
  { id: 'h5-shape', song: 'Shape of You', artist: 'Ed Sheeran', chords: ['Am', 'Dm', 'F', 'G'], bpm: 96, style: 'tropical', strum: 'push', level: 2, capo: 4, source: 'Wikipedia, "Shape of You", and songnotes.net' },
  { id: 'h6-perfect', song: 'Perfect', artist: 'Ed Sheeran', chords: ['G', 'Em', 'C', 'D'], bpm: 96, style: 'ballad', strum: 'six', level: 1, capo: 1, six: true, source: 'nationalguitaracademy.com, lesson on "Perfect" (verse)' },
  { id: 'h7-lights', song: 'Blinding Lights', artist: 'The Weeknd', chords: ['Dm', 'Am', 'C', 'G'], bpm: 170, style: 'synthwave', strum: 'four', level: 3, capo: 3, bars: 2, source: 'notetracks.com and flypaper.soundfly.com breakdowns' },
  { id: 'h8-aswas', song: 'As It Was', artist: 'Harry Styles', chords: ['Am', 'D', 'G', 'C'], bpm: 172, style: 'indie', strum: 'four', level: 3, capo: 2, bars: 2, source: 'MusicRadar and andyguitar.co.uk, lesson on "As It Was"' },
  { id: 'h9-despacito', song: 'Despacito', artist: 'Luis Fonsi', chords: ['Am', 'F', 'C', 'G'], bpm: 89, style: 'tropical', strum: 'push', level: 2, capo: 2, source: 'Wikipedia, "Despacito"' },
  { id: 'h10-someone', song: 'Someone Like You', artist: 'Adele', chords: ['G', 'D', 'Em', 'C'], bpm: 68, style: 'ballad', strum: 'island', level: 1, capo: 2, source: 'Published chord charts (chorus)' },
  { id: 'h11-stay', song: 'Stay With Me', artist: 'Sam Smith', chords: ['Am7', 'F', 'C', 'C'], bpm: 84, style: 'ballad', strum: 'four', level: 2, source: 'Wikipedia, "Stay with Me"' },
  { id: 'h12-cruel', song: 'Cruel Summer', artist: 'Taylor Swift', chords: ['G', 'Bm', 'Em', 'C'], bpm: 170, style: 'synthwave', strum: 'four', level: 3, capo: 2, bars: 2, source: 'Wikipedia, "Cruel Summer"' },
];

export const hits = HITS.map(loop);
