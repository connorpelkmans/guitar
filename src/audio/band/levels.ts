import type { BandSound } from '../../coach/backing';

/** How loud each sound is in the mix, where it isn't 1. Chords have four notes at once. */
const LEVEL: Partial<Record<BandSound, number>> = {
  bass: 0.5, sub: 0.42, 'synth-bass': 0.6, pad: 0.42, keys: 0.44, pluck: 0.7, voice: 0.66, clap: 2.4, snap: 2.6, rim: 1.7, tick: 1.6, 'big-snare': 1.25, crash: 1.2,
};
export const levelOf = (s: BandSound): number => LEVEL[s] ?? 1;
