/** The three learning paths: what is in them, in which order, and when something counts as passed. */
import type { PathId } from '../engine/chart';
import type { TechniqueName } from '../engine/judge';
import type { Report } from './grade';

export interface PathItem {
  id: string;
  path: PathId;
  kind: 'lesson' | 'song' | 'riff';
  /** A tune most people can hum. Listed on its own. */
  known?: boolean;
  title: string;
  /** What you'll be able to do afterwards. */
  goal: string;
  /** How to go about it, two or three short lines. */
  how: string[];
  /** tuner and chords have their own screens; everything else is a chart with this id. */
  type: 'tuner' | 'chords' | 'chart';
  chords?: string[];
  pass: PassRule;
  /** Percent of the written tempo it starts at. */
  speed: number;
}

export interface PassRule {
  score: number;
  /** Slowest speed that counts, percent. */
  speed: number;
  /** This technique has to come through as well, where it could be judged. */
  technique?: TechniqueName;
}

const LESSON: PassRule = { score: 80, speed: 80 };
const SONG: PassRule = { score: 70, speed: 70 };
const lesson = (path: PathId, id: string, title: string, goal: string, how: string[], more: Partial<PathItem> = {}): PathItem => ({ id, path, kind: 'lesson', title, goal, how, type: 'chart', pass: LESSON, speed: 100, ...more });
const song = (path: PathId, id: string, title: string, goal: string, more: Partial<PathItem> = {}): PathItem => ({ id, path, kind: 'song', title, goal, how: ['Listen once.', 'Slow it down until it feels easy, then speed up.'], type: 'chart', pass: SONG, speed: 80, ...more });
const riff = (id: string, title: string, goal: string): PathItem => ({ id, path: 'riffs', kind: 'riff', title, goal, how: ['The Riff Trainer starts at 60 %.', 'Three clean passes and it speeds up.'], type: 'chart', pass: SONG, speed: 60 });

export const ITEMS: PathItem[] = [
  lesson('foundations', 'f1-tuning', 'Get in Tune', 'All six strings in tune.', ['Pick one string and let it ring.', 'Turn the peg slowly. Come up to the note from below.'], { type: 'tuner' }),
  lesson('foundations', 'f2-open-strings', 'Open Strings', 'Find every string without looking.', ['Pick straight down, close to the pickups.', 'Let each string ring until the next one.']),
  lesson('foundations', 'f3-first-frets', 'First Frets', 'Clean notes on frets 1 to 3.', ['Press right behind the fret, not on top of it.', 'One finger per fret: first finger, first fret.']),
  lesson('foundations', 'f4-little-steps', 'A Simple Melody', 'Your first tune, in time.', ['Eight bars, two strings to start with.', 'Say the frets out loud before you play.']),
  lesson('foundations', 'f5-em-am', 'Em and Am', 'Two chords where every string rings.', ['Fingertips straight down on the strings.', 'Strum slowly, so you hear each string.'], { type: 'chords', chords: ['Em', 'Am'] }),
  lesson('foundations', 'f6-c-g-d', 'C, G and D', 'Three more chords, every string ringing.', ['Set the lowest string’s finger down first.', 'D starts on the D string: leave the two thick ones out.'], { type: 'chords', chords: ['C', 'G', 'D'] }),
  lesson('foundations', 'f7-changes', 'Changing Chords', 'Change chords without stopping.', ['Two strums per bar.', 'Leave the last strum early if you need time. Land the next chord on one.']),
  lesson('foundations', 'f8-strumming', 'Strumming in Time', 'Down and up strums that sit on the beat.', ['Keep the hand moving, also when you miss the strings.', 'Down on the beat, up in between.']),
  song('foundations', 's1-first-light', 'First Light', 'A slow tune on the three thinnest strings.'),
  song('foundations', 's2-porch-swing', 'Porch Swing', 'Your five chords, with a short tune between.'),
  song('foundations', 's3-night-bus', 'Night Bus', 'Eighth notes on all six strings.'),
  song('foundations', 'k1-ode-to-joy', 'Ode to Joy', 'Beethoven’s hymn on the thin strings.', { known: true }),
  song('foundations', 'k2-saints', 'When the Saints Go Marching In', 'The tune first, then the chords.', { known: true }),

  lesson('fingerstyle', 'p1-thumb', 'Thumb on the Bass Strings', 'A thumb that walks by itself.', ['Rest the other fingers lightly on the thin strings.', 'The thumb moves from its base, not its tip.']),
  lesson('fingerstyle', 'p2-pima', 'p-i-m-a on Open Strings', 'One finger for each string.', ['p thumb, i index, m middle, a ring finger.', 'i plays the G string, m the B, a the high E.'], { speed: 90 }),
  lesson('fingerstyle', 'p3-arpeggios', 'Arpeggios', 'Em, Am, C and G, one note at a time.', ['Hold the whole chord, all the time.', 'Let every note ring into the next.']),
  lesson('fingerstyle', 'p4-alternating', 'Steady Alternating Bass', 'The engine under every folk tune.', ['Only the thumb. Two strings, back and forth.', 'All notes equally loud.']),
  lesson('fingerstyle', 'p5-pinches', 'Pinches', 'Bass and melody at the same moment.', ['Thumb and finger squeeze towards each other.', 'Listen for one sound, not two.']),
  lesson('fingerstyle', 'p6-travis', 'Travis Picking', 'Fingers dance while the thumb keeps walking.', ['Start with the thumb alone.', 'Then add one finger note at a time.']),
  lesson('fingerstyle', 'p7-melody-over-bass', 'Melody Over Bass', 'A tune that sings above its own bass.', ['Melody louder, bass softer.', 'Keep bass notes down while the melody moves.']),
  lesson('fingerstyle', 'p8-first-walk', 'Full Piece: First Walk', 'Everything so far in one small piece.', ['Hold the chord shapes.', 'Bring out the first note of each bar.']),
  song('fingerstyle', 's4-slow-river', 'Slow River', 'Gentle arpeggios, one bass note per bar.'),
  song('fingerstyle', 's5-amazing-grace', 'Amazing Grace', 'The old hymn, melody over bass.', { known: true }),
  song('fingerstyle', 's6-greensleeves', 'Greensleeves', 'The tune everyone knows, in 6/8.', { known: true }),
  song('fingerstyle', 'k3-silent-night', 'Silent Night', 'A slow waltz with a soft bass.', { known: true }),
  song('fingerstyle', 'k4-fur-elise', 'Für Elise', 'Beethoven, one note at a time.', { known: true, speed: 60 }),
  song('fingerstyle', 's7-paper-lanterns', 'Paper Lanterns', 'Travis picking with a hidden melody.'),

  lesson('riffs', 'r1-one-string', 'A Riff on One String', 'A real riff on the low E string.', ['Stay on your fingertips.', 'All downstrokes.']),
  lesson('riffs', 'r2-alternate', 'Alternate Picking', 'Down, up, down, up, evenly.', ['Down on the beat, up in between.', 'Small movements. Let only the tip of the pick through.']),
  lesson('riffs', 'r3-power-chords', 'Power Chords', 'Two strings, one big sound.', ['Index on the root, ring finger two frets up.', 'Index lies flat enough to quiet the other strings.']),
  lesson('riffs', 'r4-palm-mute', 'Palm Muting', 'Switch between chug and ring.', ['Side of the hand on the strings, right at the bridge.', 'Too far forward kills the note. Too far back lets it ring.'], { pass: { ...LESSON, technique: 'palm-mute' } }),
  lesson('riffs', 'r5-legato', 'Hammer-Ons and Pull-Offs', 'Two notes from one pick stroke.', ['Hammer: drop the finger fast, right behind the fret.', 'Pull: flick the string slightly as you leave.'], { pass: { ...LESSON, technique: 'hammer-on' } }),
  lesson('riffs', 'r6-slides', 'Slides', 'Glide between notes without picking again.', ['Keep pressing while you move.', 'Look at the fret you’re going to.'], { pass: { ...LESSON, technique: 'slide' } }),
  lesson('riffs', 'r7-bends', 'Bends and Vibrato', 'Bends that hit their note.', ['Play the target note first, then bend up to it.', 'Push with two or three fingers together.'], { pass: { ...LESSON, technique: 'bend' } }),
  lesson('riffs', 'r8-full-speed', 'A Full Riff at Speed', 'Mutes, power chords and slurs in one riff.', ['Start slow in the trainer.', 'Speed comes after clean.'], { speed: 60 }),
  riff('g1-neon-sign', 'Neon Sign', 'Rock. One riff, two endings.'),
  riff('g2-back-steps', 'Back Steps', 'Blues shuffle in A.'),
  riff('g5-fire-exit', 'Fire Exit', 'Punk. All downstrokes.'),
  riff('g3-iron-stairs', 'Iron Stairs', 'Metal. Palm-muted gallop.'),
  riff('g4-loose-change', 'Loose Change', 'Funk. Dead notes and gaps.'),
  riff('g6-long-way-round', 'Long Way Round', 'Slow rock lead with bends and slides.'),
  song('riffs', 's8-static', 'Static', 'A whole rock song built from riffs.'),
  song('riffs', 's9-night-shift', 'Night Shift', 'Twelve-bar blues: rhythm, then lead.'),
  song('riffs', 'k5-mountain-king', 'In the Hall of the Mountain King', 'Alternate picking that creeps, then runs.', { known: true }),
  song('riffs', 'k6-fifth-symphony', 'Beethoven’s Fifth', 'Four famous notes as power chords.', { known: true }),
  song('riffs', 'k7-johnny', 'When Johnny Comes Marching Home', 'An 1863 marching song, punk style.', { known: true }),
];

export const PATHS: { id: PathId; title: string; about: string }[] = [
  { id: 'foundations', title: 'Foundations', about: 'From the first note to strumming songs.' },
  { id: 'fingerstyle', title: 'Fingerstyle', about: 'Bass and melody with one hand.' },
  { id: 'riffs', title: 'Riffs', about: 'Power chords, mutes, bends and speed.' },
];

export const itemById = (id: string): PathItem | undefined => ITEMS.find((i) => i.id === id);
export const itemsOf = (path: PathId): PathItem[] => ITEMS.filter((i) => i.path === path);

type Done = Record<string, { passedAt?: string } | undefined>;

/** First thing in the path that isn't passed yet: lessons first, but a song after every few lessons keeps it fun. */
export function nextStep(path: PathId, done: Done): PathItem | null {
  const items = itemsOf(path);
  const lessons = items.filter((i) => i.kind === 'lesson');
  const pieces = items.filter((i) => i.kind !== 'lesson');
  const passedLessons = lessons.filter((i) => done[i.id]?.passedAt).length;
  const passedPieces = pieces.filter((i) => done[i.id]?.passedAt).length;
  const openLesson = lessons.find((i) => !done[i.id]?.passedAt);
  const openPiece = pieces.find((i) => !done[i.id]?.passedAt);
  if (openPiece && passedLessons >= 4 && passedPieces < Math.floor((passedLessons - 1) / 3)) return openPiece;
  return openLesson ?? openPiece ?? null;
}

export interface PassResult {
  passed: boolean;
  /** What is still missing. */
  reason: string;
}

export function checkPass(rule: PassRule, report: Report, speed: number): PassResult {
  if (speed < rule.speed) return { passed: false, reason: `Play it at ${rule.speed} % speed or faster to pass.` };
  if (report.score < rule.score) return { passed: false, reason: `You need ${rule.score} points out of 100 to pass.` };
  const t = rule.technique && report.techniques[rule.technique];
  if (t && t.ok + t.off >= 3 && t.ok / (t.ok + t.off) < 0.6) return { passed: false, reason: 'The notes count. Now the technique has to come through too.' };
  return { passed: true, reason: '' };
}

export const ruleText = (r: PassRule): string => `Pass: ${r.score} of 100 points at ${r.speed} % speed or faster${r.technique ? `, with most ${r.technique.replace('-', ' ')}s coming through` : ''}.`;
