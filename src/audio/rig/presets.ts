/** Sounds to start from. Set by measurements of the models here and by what players of each style commonly use. */
import { ampInfo, defaultsOf, type CabId } from './catalog';
import { newPedal, type OwnPreset, type Tone } from './state';

type P = [id: string, values?: Record<string, number>, on?: boolean];

function tone(amp: [string, Record<string, number>?], front: P[], loop: P[] = [], o: { cab?: CabId; mic?: number; level?: number } = {}): Tone {
  const make = ([id, values, on]: P, i: number): Tone['pedals'][number] => newPedal(id, values, on ?? true, `${id}-${i}`);
  return {
    amp: { id: amp[0], values: { ...defaultsOf(ampInfo(amp[0]).controls), ...amp[1] } },
    cab: o.cab ?? null, mic: o.mic ?? 5, level: o.level ?? 5,
    pedals: [...front, ...loop].map(make),
    front: front.length,
  };
}

export interface Preset extends OwnPreset {
  style: string;
}

export const PRESETS: readonly Preset[] = [
  { id: 'glass', name: 'Glass Clean', style: 'Clean', tone: tone(['twin', { volume: 3, treble: 6, bass: 4, reverb: 3.5 }], [['comp', { sustain: 3, level: 5 }, false]], [['chorus', { rate: 2, depth: 4 }, false], ['mirror', { mix: 3, time: 5 }, false]], { level: 5.6 }) },
  { id: 'jazz', name: 'Late Night Jazz', style: 'Jazz', tone: tone(['crystal', { volume: 4.5, treble: 2.5, mid: 6, bass: 5.5, mode: 0 }], [], [['reverb', { type: 0, mix: 3.5, decay: 5, tone: 3 }]], { mic: 3, level: 6.0 }) },
  { id: 'country', name: 'Country Snap', style: 'Country', tone: tone(['twin', { volume: 3.5, treble: 7, mid: 4, bass: 3.5, reverb: 2.5, bright: 1 }], [['comp', { sustain: 6, attack: 7, level: 5 }]], [['tape', { heads: 0, time: 8.5, repeats: 1.5, mix: 4.5 }]], { level: 3.3 }) },
  { id: 'blues', name: 'Blues on the Edge', style: 'Blues', tone: tone(['tweed', { volume: 4.6, tone: 6 }], [['green', { drive: 2, tone: 5.5, level: 6.5 }, false]], [['reverb', { type: 2, mix: 3, decay: 4 }]], { level: 4.8 }) },
  { id: 'texas', name: 'Singing Blues Lead', style: 'Blues', tone: tone(['twin', { volume: 5.6, treble: 5.5, mid: 7, bass: 4, reverb: 3 }], [['green', { drive: 4.5, tone: 5.5, level: 7 }]], [], { level: 1.8 }) },
  { id: 'chime', name: 'British Chime', style: 'Pop', tone: tone(['chime', { volume: 4.2, treble: 6, bass: 4, cut: 3.5 }], [['comp', { sustain: 3.5, level: 5 }]], [['dark', { repeats: 3.5, mix: 4, time: 6.8 }], ['reverb', { type: 1, mix: 2.5, decay: 4 }]], { level: 4.8 }) },
  { id: 'funk', name: 'Funk Scratch', style: 'Funk', tone: tone(['crystal', { volume: 5, treble: 6, mid: 4.5, bass: 3.5, bright: 1, mode: 0 }], [['comp', { sustain: 6, attack: 4, level: 5.5 }], ['wah', { mode: 0, sense: 6, q: 4 }], ['phaser', { speed: 3 }, false]], [], { level: 4.4 }) },
  { id: 'classic', name: 'Classic Rock', style: 'Rock', tone: tone(['plexi', { bright: 6.5, normal: 3, bass: 3.5, mid: 6.5, treble: 5.5, presence: 4 }], [['green', { drive: 2, tone: 5, level: 6.5 }, false]], [['reverb', { type: 0, mix: 2.5, decay: 4 }]], { level: 5.1 }) },
  { id: 'arena', name: 'Arena Rock', style: 'Rock', tone: tone(['arena', { gain: 6.5, master: 5 }], [['green', { drive: 2, tone: 5.5, level: 6.8 }]], [['mirror', { mix: 3, repeats: 3, time: 6.6, wide: 1 }], ['reverb', { type: 1, mix: 2.5, decay: 4 }]], { level: 5.2 }) },
  { id: 'psychedelic', name: 'Sixties Fuzz', style: 'Psychedelic', tone: tone(['plexi', { bright: 5, normal: 3 }], [['wah', { mode: 1, position: 5 }, false], ['fuzz', { level: 5, fuzz: 7, parts: 0 }]], [['phaser', { speed: 2.5 }], ['tape', { heads: 4, time: 4.5, repeats: 4, mix: 3.5 }]], { level: 5.3 }) },
  { id: 'punk', name: 'Garage Punk', style: 'Punk', tone: tone(['tangerine', { gain: 7, bass: 4.5, treble: 6.5, depth: 2, drive: 5 }], [['rat', { drive: 3.5, filter: 3.5, level: 5.5 }]], [], { level: 4.6 }) },
  { id: 'grunge', name: 'Rainy City Grunge', style: 'Grunge', tone: tone(['twin', { volume: 4, treble: 5, mid: 6, bass: 4.5, reverb: 1.5 }], [['orange', { tone: 4, level: 5, drive: 7 }]], [['chorus', { rate: 3, depth: 5 }]], { level: 4.3 }) },
  { id: 'shoegaze', name: 'Wall of Haze', style: 'Shoegaze', tone: tone(['chime', { volume: 3.5, treble: 5.5, cut: 5 }], [['wool', { level: 4.6, tone: 5.5, sustain: 6 }]], [['flanger', { rate: 1.5, range: 5, color: 3 }, false], ['dark', { repeats: 5, mix: 4.5, time: 7.5, drift: 1 }], ['reverb', { type: 1, mix: 5, decay: 7 }]], { level: 4.9 }) },
  { id: 'lead', name: 'Smooth Solo', style: 'Rock', tone: tone(['solo', { gain: 6, mid: 6.5, master: 4.5 }], [['gate', { threshold: 3 }]], [['mirror', { mix: 3.8, repeats: 3.5, time: 7 }], ['reverb', { type: 1, mix: 3, decay: 5 }]], { level: 5.1 }) },
  { id: 'metal', name: 'Modern Metal', style: 'Metal', tone: tone(['plate', { gain: 6, treble: 5.5, mid: 4.5, bass: 4, presence: 5 }], [['gate', { threshold: 5.5, decay: 1.5 }], ['green', { drive: 0.5, tone: 6, level: 7.2 }]], [], { level: 5.1 }) },
  { id: 'tight', name: 'Fast and Tight', style: 'Metal', tone: tone(['block', { gain: 5.5, bass: 4.5, mid: 4.5, treble: 5.5 }], [['gate', { threshold: 6, decay: 1 }], ['green', { drive: 0, tone: 6, level: 7 }]], [], { level: 5.1 }) },
  { id: 'surf', name: 'Surf Splash', style: 'Surf', tone: tone(['twin', { volume: 3.2, treble: 7, mid: 4, bass: 4, reverb: 6, speed: 6, depth: 4 }], [], [], { level: 5.0 }) },
  { id: 'ambient', name: 'Slow Clouds', style: 'Ambient', tone: tone(['crystal', { volume: 4.5, mode: 1 }], [['comp', { sustain: 5, attack: 3 }]], [['mirror', { mix: 5, repeats: 5.5, time: 7.8, wide: 1 }], ['reverb', { type: 1, mix: 6, decay: 8, tone: 5.5 }]], { level: 5.7 }) },
];

/** What the three settings of the first version sounded like. */
export const OLD_AMPS: Record<string, string> = { clean: 'glass', crunch: 'classic', distortion: 'arena' };
