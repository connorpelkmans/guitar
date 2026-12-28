/**
 * Everything there is to choose from: amps, cabinets, pedals, their knobs and what they look like. Plain data, shared
 * by the sound code, the Tone screen and the stage.
 *
 * Names of real products only say what inspired a model. They belong to their owners, who have nothing to do with
 * FretCoach. The models follow the published circuits; they were never measured against the real units.
 */
export interface Control {
  id: string;
  name: string;
  /** Where it stands on a new one: 0 to 10, or the number of the option. */
  def: number;
  /** A switch with these positions instead of a knob. */
  options?: readonly string[];
  /** Drawn as a slider: 5 is the middle, nothing added or taken away. */
  slider?: boolean;
}

export type CabId = 'open112' | 'open212' | 'chime212' | 'clean212' | 'green412' | 'scooped412' | 'thick412' | 'vintage412' | 'tight412';

export interface AmpLook {
  type: 'combo' | 'head';
  /** Metres: width, height, depth of the amp itself; heads stand on their cabinet. */
  size: readonly [w: number, h: number, d: number];
  covering: string;
  weave: 'tweed' | 'leather' | 'diamond' | 'smooth';
  grille: string;
  /** Pattern woven into the speaker cloth. */
  cloth: 'plain' | 'stripe' | 'check' | 'diamond' | 'basket';
  panel: string;
  /** Lettering on the panel. */
  ink: string;
  piping: string | null;
  knob: 'chicken' | 'skirt' | 'cap' | 'pointer' | 'chrome';
  lamp: string;
}

export interface CabLook {
  speakers: 1 | 2 | 4;
  /** Metres. Combos have none: their speakers are in the amp. */
  size: readonly [w: number, h: number, d: number];
}

export interface AmpInfo {
  id: string;
  name: string;
  /** "Inspired by the …" */
  inspired: string;
  about: string;
  controls: readonly Control[];
  cab: CabId;
  look: AmpLook;
  /** Decibels that make the amps about equally loud, measured with the test riff. */
  trim: number;
}

export interface CabInfo {
  id: CabId;
  name: string;
  about: string;
  look: CabLook;
}

export interface PedalLook {
  shape: 'box' | 'stomp' | 'round' | 'wide' | 'treadle' | 'unit';
  body: string;
  /** Lettering. */
  ink: string;
  accent: string;
  finish: 'gloss' | 'hammer' | 'sparkle' | 'matte';
  knob: 'black' | 'cream' | 'silver' | 'white' | 'chicken';
  lamp: string;
}

export type PedalGroup = 'Drive' | 'Dynamics' | 'Movement' | 'Echo' | 'Shape';

export interface PedalInfo {
  id: string;
  name: string;
  /** What kind of effect it is. */
  kind: string;
  group: PedalGroup;
  inspired: string;
  about: string;
  controls: readonly Control[];
  look: PedalLook;
  /** Usually stands after the amp's distortion, in its effects loop. */
  loop?: boolean;
}

const k = (id: string, name: string, def = 5): Control => ({ id, name, def });
const s = (id: string, name: string, options: readonly string[], def = 0): Control => ({ id, name, def, options });

export const AMPS: readonly AmpInfo[] = [
  {
    id: 'tweed', name: 'Honey Tweed 15', inspired: 'the Fender Tweed Deluxe (5E3)',
    about: 'Small, warm and quick to break up. It sags when you dig in and cleans up when you play softly.',
    controls: [k('volume', 'Volume', 4), k('tone', 'Tone', 6)],
    cab: 'open112', trim: -12.0,
    look: { type: 'combo', size: [0.51, 0.42, 0.24], covering: '#c79a55', weave: 'tweed', grille: '#6b4a2c', cloth: 'stripe', panel: '#c9ccd0', ink: '#2a1a0c', piping: null, knob: 'chicken', lamp: '#ff5a3c' },
  },
  {
    id: 'twin', name: 'Black Panel 85', inspired: 'the Fender Twin Reverb',
    about: 'Loud, clean and glassy, with spring reverb and tremolo built in.',
    controls: [k('volume', 'Volume', 3.5), k('treble', 'Treble', 6), k('mid', 'Middle', 5), k('bass', 'Bass', 4), k('reverb', 'Reverb', 3), k('speed', 'Speed', 5), k('depth', 'Intensity', 0), s('bright', 'Bright', ['Off', 'On'])],
    cab: 'open212', trim: -3.5,
    look: { type: 'combo', size: [0.67, 0.51, 0.27], covering: '#17181a', weave: 'leather', grille: '#a9adae', cloth: 'basket', panel: '#101113', ink: '#e9ecec', piping: null, knob: 'skirt', lamp: '#ff4a3d' },
  },
  {
    id: 'chime', name: 'Chime 30', inspired: 'the Vox AC30 Top Boost',
    about: 'Bright and singing, with a soft edge that comes in early.',
    controls: [k('volume', 'Volume', 4), k('treble', 'Treble', 5.5), k('bass', 'Bass', 4), k('cut', 'Tone Cut', 4), k('speed', 'Speed', 4), k('depth', 'Tremolo', 0)],
    cab: 'chime212', trim: -15.2,
    look: { type: 'combo', size: [0.7, 0.55, 0.27], covering: '#141313', weave: 'leather', grille: '#5e3a2a', cloth: 'diamond', panel: '#5a1f1d', ink: '#f4e7c4', piping: '#d8b765', knob: 'chicken', lamp: '#ff5040' },
  },
  {
    id: 'crystal', name: 'Crystal 120', inspired: 'the Roland JC-120 Jazz Chorus',
    about: 'Transistors instead of tubes: it stays clean at any volume. Its chorus fills both speakers.',
    controls: [k('volume', 'Volume', 5), k('treble', 'Treble', 5), k('mid', 'Middle', 5), k('bass', 'Bass', 5), s('bright', 'Bright', ['Off', 'On']), s('mode', 'Chorus', ['Off', 'Chorus', 'Vibrato'], 1), k('speed', 'Speed', 4), k('depth', 'Depth', 5)],
    cab: 'clean212', trim: 13.5,
    look: { type: 'combo', size: [0.76, 0.62, 0.28], covering: '#1b1c1e', weave: 'leather', grille: '#8e9294', cloth: 'plain', panel: '#26282b', ink: '#f1f3f4', piping: null, knob: 'cap', lamp: '#ff3b30' },
  },
  {
    id: 'plexi', name: 'Gold Panel 100', inspired: 'the Marshall Super Lead “Plexi” (1959)',
    about: 'Classic rock with nothing in the way. Turn it up: the power tubes do the work.',
    controls: [k('bright', 'Loudness 1', 6), k('normal', 'Loudness 2', 3), k('bass', 'Bass', 3.5), k('mid', 'Middle', 6.5), k('treble', 'Treble', 5.5), k('presence', 'Presence', 4)],
    cab: 'green412', trim: -20.9,
    look: { type: 'head', size: [0.74, 0.31, 0.21], covering: '#121212', weave: 'leather', grille: '#8a7a54', cloth: 'basket', panel: '#c9a24b', ink: '#1a1408', piping: '#e8e2d0', knob: 'cap', lamp: '#ff3f2e' },
  },
  {
    id: 'arena', name: 'Arena 800', inspired: 'the Marshall JCM800 (2203)',
    about: 'The sound of eighties stages: tight, middle-heavy crunch with a master volume.',
    controls: [k('gain', 'Preamp', 6), k('bass', 'Bass', 4.5), k('mid', 'Middle', 6), k('treble', 'Treble', 5.5), k('presence', 'Presence', 4), k('master', 'Master', 5)],
    cab: 'scooped412', trim: -21.1,
    look: { type: 'head', size: [0.74, 0.31, 0.21], covering: '#101010', weave: 'leather', grille: '#1b1b1c', cloth: 'check', panel: '#b9903a', ink: '#171107', piping: '#efeade', knob: 'cap', lamp: '#ff3426' },
  },
  {
    id: 'tangerine', name: 'Tangerine 120', inspired: 'the Orange OR120',
    about: 'Thick and woolly. The six-way switch decides how much low end drives the amp.',
    controls: [k('gain', 'Gain', 6), k('bass', 'Bass', 5), k('treble', 'Treble', 5.5), s('depth', 'Depth', ['1', '2', '3', '4', '5', '6'], 2), k('drive', 'HF Drive', 4)],
    cab: 'thick412', trim: -18.1,
    look: { type: 'head', size: [0.72, 0.29, 0.26], covering: '#e2701f', weave: 'smooth', grille: '#6d5a3b', cloth: 'basket', panel: '#f2eee2', ink: '#33261a', piping: '#f6f0df', knob: 'pointer', lamp: '#ffb03a' },
  },
  {
    id: 'solo', name: 'Solo Lead 100', inspired: 'the Soldano SLO-100',
    about: 'Smooth, singing gain that keeps every note of a solo apart.',
    controls: [k('gain', 'Overdrive', 5.5), k('bass', 'Bass', 5), k('mid', 'Middle', 5.5), k('treble', 'Treble', 5.5), k('presence', 'Presence', 4.5), k('master', 'Master', 4.5)],
    cab: 'vintage412', trim: -20.6,
    look: { type: 'head', size: [0.71, 0.28, 0.25], covering: '#1a1a1c', weave: 'leather', grille: '#29292b', cloth: 'plain', panel: '#d9dcdf', ink: '#14161a', piping: null, knob: 'chrome', lamp: '#ff3c30' },
  },
  {
    id: 'plate', name: 'Diamond Plate 100', inspired: 'the Mesa/Boogie Dual Rectifier',
    about: 'Huge, dark and saturated. The rectifier switch makes it firm or lets it give under your hand.',
    controls: [k('gain', 'Gain', 6), k('treble', 'Treble', 5.5), k('mid', 'Middle', 4), k('bass', 'Bass', 4.5), k('presence', 'Presence', 4.5), k('master', 'Master', 4), s('rectifier', 'Rectifier', ['Diode', 'Tube'])],
    cab: 'vintage412', trim: -20.6,
    look: { type: 'head', size: [0.71, 0.27, 0.27], covering: '#131314', weave: 'leather', grille: '#1a1a1b', cloth: 'plain', panel: '#a7abb0', ink: '#111214', piping: null, knob: 'skirt', lamp: '#ff3b30' },
  },
  {
    id: 'block', name: 'Block Letter 120', inspired: 'the Peavey 5150',
    about: 'Five gain stages for modern metal: percussive, fierce and very tight.',
    controls: [k('gain', 'Pre', 5), k('bass', 'Low', 5), k('mid', 'Mid', 4), k('treble', 'High', 5.5), k('resonance', 'Resonance', 5), k('presence', 'Presence', 5), k('master', 'Post', 4)],
    cab: 'tight412', trim: -20.4,
    look: { type: 'head', size: [0.67, 0.27, 0.27], covering: '#0f0f10', weave: 'leather', grille: '#202123', cloth: 'plain', panel: '#17181a', ink: '#eef0f1', piping: null, knob: 'skirt', lamp: '#ff3226' },
  },
];

const COMBO: readonly [number, number, number] = [0, 0, 0];
const BIG: readonly [number, number, number] = [0.76, 0.76, 0.36];
export const CABS: readonly CabInfo[] = [
  { id: 'open112', name: 'Open 1×12', about: 'One speaker, open back: small and warm.', look: { speakers: 1, size: COMBO } },
  { id: 'open212', name: 'Open 2×12', about: 'Clear and wide, with sparkling treble.', look: { speakers: 2, size: COMBO } },
  { id: 'chime212', name: 'Blue 2×12', about: 'Two alnico speakers: bright, with a bell-like ring.', look: { speakers: 2, size: COMBO } },
  { id: 'clean212', name: 'Flat 2×12', about: 'The most even of all, for clean sounds.', look: { speakers: 2, size: COMBO } },
  { id: 'green412', name: 'Green 4×12', about: 'Low-power speakers from the sixties: soft top, woody middle.', look: { speakers: 4, size: BIG } },
  { id: 'scooped412', name: 'Scooped 4×12', about: 'Less middle, more bite and thump.', look: { speakers: 4, size: BIG } },
  { id: 'thick412', name: 'Thick 4×12', about: 'Full low middle and a rounded top.', look: { speakers: 4, size: BIG } },
  { id: 'vintage412', name: 'Vintage 4×12', about: 'Strong upper middle that cuts through a band.', look: { speakers: 4, size: BIG } },
  { id: 'tight412', name: 'Tight 4×12', about: 'Short, firm low end for fast palm mutes.', look: { speakers: 4, size: BIG } },
];

export const PEDALS: readonly PedalInfo[] = [
  {
    id: 'comp', name: 'Even Keel', kind: 'Compressor', group: 'Dynamics', inspired: 'the MXR Dyna Comp',
    about: 'Evens out loud and soft notes and lets them ring longer. Good for clean picking and funk.',
    controls: [k('sustain', 'Sustain', 5), k('attack', 'Attack', 5), k('level', 'Output', 5)],
    look: { shape: 'box', body: '#b3202b', ink: '#fff4ee', accent: '#7c121a', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'wah', name: 'Street Wah', kind: 'Wah', group: 'Shape', inspired: 'the Dunlop Cry Baby',
    about: 'A vowel that opens and closes. Auto follows how hard you pick; Fixed stays where you set it.',
    controls: [s('mode', 'Mode', ['Auto', 'Fixed']), k('position', 'Position', 4), k('sense', 'Sense', 6), k('q', 'Vowel', 5)],
    look: { shape: 'treadle', body: '#1b1c1e', ink: '#f2f2f0', accent: '#3a3c40', finish: 'hammer', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'octave', name: 'Low Tide', kind: 'Octave', group: 'Shape', inspired: 'the Boss OC-2 Octave',
    about: 'Adds notes one and two octaves below yours. One note at a time.',
    controls: [k('one', 'Octave 1', 6), k('two', 'Octave 2', 2), k('direct', 'Direct', 7)],
    look: { shape: 'stomp', body: '#6b4a2f', ink: '#fbeed9', accent: '#4a3220', finish: 'matte', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'green', name: 'Jade Drive', kind: 'Overdrive', group: 'Drive', inspired: 'the Ibanez TS808 Tube Screamer',
    about: 'Smooth, middle-heavy push. Loved for making an amp that is already on the edge sing.',
    controls: [k('drive', 'Drive', 4), k('tone', 'Tone', 5), k('level', 'Level', 6)],
    look: { shape: 'box', body: '#3f9b63', ink: '#f3fff4', accent: '#2a6e45', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'gold', name: 'Golden Mane', kind: 'Overdrive', group: 'Drive', inspired: 'the Klon Centaur',
    about: 'Mixes your clean sound with a touch of grit, so it stays open and clear.',
    controls: [k('gain', 'Gain', 4), k('treble', 'Treble', 5), k('level', 'Output', 6)],
    look: { shape: 'wide', body: '#c9a14a', ink: '#3b2608', accent: '#8e6a22', finish: 'sparkle', knob: 'cream', lamp: '#ff5a3c' },
  },
  {
    id: 'blues', name: 'Delta Blue', kind: 'Overdrive', group: 'Drive', inspired: 'the Boss BD-2 Blues Driver',
    about: 'Bright, open breakup that answers to your picking hand.',
    controls: [k('gain', 'Gain', 4), k('tone', 'Tone', 5), k('level', 'Level', 6)],
    look: { shape: 'stomp', body: '#2f6fc0', ink: '#ffffff', accent: '#1f4d8a', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'orange', name: 'Amber Distortion', kind: 'Distortion', group: 'Drive', inspired: 'the Boss DS-1 Distortion',
    about: 'Hard-edged and fizzy, with scooped middle. The sound of many nineties records.',
    controls: [k('tone', 'Tone', 4.5), k('level', 'Level', 5), k('drive', 'Dist', 6)],
    look: { shape: 'stomp', body: '#e98222', ink: '#1d1206', accent: '#b55f12', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'rat', name: 'Alley Cat', kind: 'Distortion', group: 'Drive', inspired: 'the ProCo RAT',
    about: 'From gritty overdrive to a snarl that is nearly a fuzz. The filter turns treble down.',
    controls: [k('drive', 'Distortion', 5), k('filter', 'Filter', 4), k('level', 'Volume', 5)],
    look: { shape: 'box', body: '#1c1d1f', ink: '#f4f4f2', accent: '#4a4c50', finish: 'matte', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'fuzz', name: 'Saturn Fuzz', kind: 'Fuzz', group: 'Drive', inspired: 'the Dallas Arbiter Fuzz Face',
    about: 'Two transistors and very little else. Woolly and wild, softer when you play softly.',
    controls: [k('level', 'Volume', 5), k('fuzz', 'Fuzz', 7), s('parts', 'Transistors', ['Germanium', 'Silicon'])],
    look: { shape: 'round', body: '#c63a2c', ink: '#fff3e6', accent: '#8a2016', finish: 'hammer', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'wool', name: 'Big Wool', kind: 'Fuzz', group: 'Drive', inspired: 'the Electro-Harmonix Big Muff Pi',
    about: 'A wall of sustain with a hollow middle. Notes hang on for ages.',
    controls: [k('level', 'Volume', 5), k('tone', 'Tone', 5), k('sustain', 'Sustain', 6)],
    look: { shape: 'wide', body: '#c8ccd0', ink: '#15171a', accent: '#b0202a', finish: 'matte', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'gate', name: 'Hush Gate', kind: 'Noise Gate', group: 'Dynamics', inspired: 'the Boss NS-2 Noise Suppressor',
    about: 'Closes when you stop, so hum and hiss don’t fill the gaps.',
    controls: [k('threshold', 'Threshold', 4), k('decay', 'Decay', 3)],
    look: { shape: 'stomp', body: '#e4e6e8', ink: '#1a1c20', accent: '#9ba0a6', finish: 'matte', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'eq', name: 'Seven Sliders', kind: 'Equalizer', group: 'Shape', inspired: 'the Boss GE-7 Equalizer',
    about: 'Turns seven bands from low to high up or down. The middle is neutral.',
    controls: (['100', '200', '400', '800', '1.6k', '3.2k', '6.4k'] as const).map((n, i): Control => ({ id: `b${i}`, name: n, def: 5, slider: true })).concat({ id: 'level', name: 'Level', def: 5, slider: true }),
    look: { shape: 'stomp', body: '#d9d4c4', ink: '#22201a', accent: '#a59d85', finish: 'matte', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'phaser', name: 'Orbit Phaser', kind: 'Phaser', group: 'Movement', inspired: 'the MXR Phase 90',
    about: 'A slow swirl from one knob. Turned up, it warbles.',
    controls: [k('speed', 'Speed', 3), s('voice', 'Voice', ['Soft', 'Deep'])],
    look: { shape: 'box', body: '#ef8a1d', ink: '#23140a', accent: '#c06a0e', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'chorus', name: 'Lagoon Chorus', kind: 'Chorus', group: 'Movement', inspired: 'the Boss CE-2 Chorus', loop: true,
    about: 'Doubles your guitar with a second one that drifts slightly in pitch.',
    controls: [k('rate', 'Rate', 3), k('depth', 'Depth', 5)],
    look: { shape: 'stomp', body: '#4fb7d6', ink: '#06232c', accent: '#2f88a4', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'flanger', name: 'Jet Stream', kind: 'Flanger', group: 'Movement', inspired: 'the Electro-Harmonix Electric Mistress', loop: true,
    about: 'A sweeping comb, from a shimmer to an aeroplane passing over.',
    controls: [k('rate', 'Rate', 2), k('range', 'Range', 6), k('color', 'Color', 5)],
    look: { shape: 'wide', body: '#5a4b9c', ink: '#f4efff', accent: '#d8c95a', finish: 'matte', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'tremolo', name: 'Pulse Tremolo', kind: 'Tremolo', group: 'Movement', inspired: 'the Boss TR-2 Tremolo', loop: true,
    about: 'Turns the volume up and down in a steady pulse.',
    controls: [k('rate', 'Rate', 5), k('depth', 'Depth', 6), k('wave', 'Wave', 3)],
    look: { shape: 'stomp', body: '#3d8f86', ink: '#f1fffb', accent: '#28655e', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'dark', name: 'Midnight Echo', kind: 'Analog Delay', group: 'Echo', inspired: 'the MXR Carbon Copy', loop: true,
    about: 'Repeats that get darker and softer each time, and stay out of your way.',
    controls: [k('repeats', 'Regen', 4), k('mix', 'Mix', 4), k('time', 'Delay', 5), s('drift', 'Mod', ['Off', 'On'])],
    look: { shape: 'box', body: '#14593f', ink: '#eafff3', accent: '#0d3d2b', finish: 'sparkle', knob: 'black', lamp: '#4a90ff' },
  },
  {
    id: 'mirror', name: 'Mirror Delay', kind: 'Digital Delay', group: 'Echo', inspired: 'the Boss DD-3 Digital Delay', loop: true,
    about: 'Exact copies, up to one second apart. Wide throws them from left to right.',
    controls: [k('mix', 'Level', 4), k('repeats', 'Feedback', 4), k('time', 'Time', 5), s('wide', 'Spread', ['Middle', 'Wide'])],
    look: { shape: 'stomp', body: '#eef0ee', ink: '#1c2230', accent: '#5a7fd0', finish: 'gloss', knob: 'black', lamp: '#ff4a40' },
  },
  {
    id: 'tape', name: 'Tape Station', kind: 'Tape Echo', group: 'Echo', inspired: 'the Roland RE-201 Space Echo', loop: true,
    about: 'A loop of tape with three playback heads. It wavers a little and thickens as it repeats.',
    controls: [s('heads', 'Heads', ['1', '2', '3', '1 + 2', '2 + 3', 'All']), k('time', 'Repeat Rate', 5), k('repeats', 'Intensity', 4), k('mix', 'Echo', 4), k('age', 'Tape Age', 4)],
    look: { shape: 'unit', body: '#2c4a38', ink: '#e8f2e6', accent: '#151a17', finish: 'hammer', knob: 'silver', lamp: '#6be08a' },
  },
  {
    id: 'reverb', name: 'Open Air', kind: 'Reverb', group: 'Echo', inspired: 'the Boss RV-6 Reverb', loop: true,
    about: 'Puts your guitar in a room, a hall, or a tank with springs.',
    controls: [s('type', 'Space', ['Room', 'Hall', 'Spring'], 1), k('mix', 'Mix', 3.5), k('decay', 'Decay', 5), k('tone', 'Tone', 5)],
    look: { shape: 'stomp', body: '#7d8a96', ink: '#ffffff', accent: '#56616b', finish: 'sparkle', knob: 'black', lamp: '#ff4a40' },
  },
];

export const ampInfo = (id: string): AmpInfo => AMPS.find((a) => a.id === id) ?? AMPS[0];
export const pedalInfo = (id: string): PedalInfo | undefined => PEDALS.find((p) => p.id === id);
export const cabInfo = (id: string): CabInfo => CABS.find((c) => c.id === id) ?? CABS[0];
export const defaultsOf = (controls: readonly Control[]): Record<string, number> => Object.fromEntries(controls.map((c) => [c.id, c.def]));
