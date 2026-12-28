/**
 * SYNTHETIC test material. Development seeds (guitars 1-99) were used while tuning the detector.
 * Held-out seeds (guitars 1000+) were not, and are the only ones whose numbers get reported.
 */
import { Rng } from '../rng';
import { CHORDS, CHORD_ORDER, chordStrings, fretMidi, midiToHz, type Chord } from '../music';
import { measureMuting, type MuteMeasure } from '../technique';
import { assembleProfile, buildPalmMute, checkPluck } from '../calibrate';
import type { GuitarProfile } from '../profile';
import { makeGuitar, renderGuitar, type SimGuitar, type SimNote } from './guitar';
import { renderWaveguide } from './waveguide';

export type Engine = 'modal' | 'waveguide';
export const HELD_OUT_FIRST_GUITAR = 1000;

export function render(engine: Engine, g: SimGuitar, notes: SimNote[], sampleRate: number, seconds: number, seed: number): Float32Array {
  return (engine === 'modal' ? renderGuitar : renderWaveguide)(g, notes, { sampleRate, seconds, seed });
}

/**
 * Play the calibration routine on a simulated guitar and build its profile, as a user would. If a
 * pluck clips, the app asks for less gain, so the simulated player turns it down and starts again.
 */
export function calibrateSim(engine: Engine, g: SimGuitar, sampleRate: number): GuitarProfile {
  for (let attempt = 0; attempt < 5; attempt++) {
    const profile = calibrateOnce(engine, g, sampleRate);
    if (profile) return profile;
    g.gainDb -= 4;
  }
  throw new Error(`Guitar ${g.seed} still clips after turning the gain down`);
}

function calibrateOnce(engine: Engine, g: SimGuitar, sampleRate: number): GuitarProfile | null {
  const rng = new Rng(g.seed * 77);
  let clipped = false;
  const plucks = [0, 1, 2, 3, 4, 5].map((s) =>
    [0, 1, 2].flatMap((k) => {
      if (clipped) return [];
      const x = render(engine, g, [{ time: 0.05, string: s, fret: 0, velocityDb: rng.range(-4, 2) }], sampleRate, 1.4, g.seed * 100 + s * 10 + k);
      const check = checkPluck(x, Math.round(0.05 * sampleRate), sampleRate, s, -65);
      if (check.problem === 'clipped') {
        clipped = true;
        return [];
      }
      if (!check.measurement) throw new Error(`Simulated pluck rejected: guitar ${g.seed}, string ${s}, ${check.problem}`);
      return [check.measurement];
    }),
  );
  if (clipped) return null;
  const profile = assembleProfile(sampleRate, -65, plucks, new Date(0).toISOString());
  // Same as the palm-mute step in the app: three open and three muted attacks on the low strings.
  const attack = (string: number, palmMute: boolean): MuteMeasure =>
    measureMuting(render(engine, g, [{ time: 0.05, string, fret: 0, palmMute, velocityDb: rng.range(-4, 2) }], sampleRate, 0.4, g.seed * 31 + string + (palmMute ? 7 : 0)), sampleRate, Math.round(0.05 * sampleRate), 0.3, midiToHz(fretMidi(string, 0)))!;
  const palm = buildPalmMute([0, 1, 2].map((s) => attack(s, false)), [0, 1, 2].map((s) => attack(s, true)));
  if (palm) profile.palmMute = palm;
  return profile;
}

export interface StrumSpec {
  chord: Pick<Chord, 'frets'>;
  /** Strings that are muted by a stray finger. */
  dead?: readonly number[];
  /** Strings that ring much too softly. */
  weak?: readonly number[];
  /** Strings that shouldn't sound but do, open. */
  extra?: readonly number[];
}

/** Notes of one strum with human spread: speed, loudness, tuning, direction. */
export function strum(spec: StrumSpec, time: number, rng: Rng, opts: { velocityDb?: number; down?: boolean; tightness?: number } = {}): SimNote[] {
  const strings = [...chordStrings(spec.chord), ...(spec.extra ?? [])].sort((a, b) => a - b);
  const down = opts.down ?? rng.next() < 0.8;
  const gap = rng.range(0.004, 0.018) * (opts.tightness ?? 1);
  const level = opts.velocityDb ?? rng.range(-8, 3);
  return (down ? strings : [...strings].reverse()).map((s, i) => ({
    time: time + i * gap,
    string: s,
    fret: spec.chord.frets[s] ?? 0,
    velocityDb: level + rng.gauss(0, 2) - (spec.weak?.includes(s) ? 17 : 0),
    condition: spec.dead?.includes(s) ? 'dead' : 'ringing',
    detuneCents: rng.gauss(0, 2.5),
  }));
}

export interface ChordTake {
  chordId: string;
  dead: number | null;
  samples: Float32Array;
  onset: number;
  profile: GuitarProfile;
  guitar: number;
}

/** Every chord, clean (`cleanPerGuitar` times) and with each played string muted in turn. */
export function* chordTakes(engine: Engine, firstGuitar: number, guitars: number, sampleRate: number, cleanPerGuitar: number): Generator<ChordTake> {
  for (let g = firstGuitar; g < firstGuitar + guitars; g++) {
    const guitar = makeGuitar(g);
    const profile = calibrateSim(engine, guitar, sampleRate);
    const rng = new Rng(g * 131 + 7);
    for (const id of CHORD_ORDER) {
      const chord = CHORDS[id];
      const cases: (number | null)[] = [...Array<null>(cleanPerGuitar).fill(null), ...chordStrings(chord)];
      for (const dead of cases) {
        const notes = strum({ chord, dead: dead === null ? [] : [dead] }, 0.05, rng);
        const samples = render(engine, guitar, notes, sampleRate, 1.1, Math.floor(rng.next() * 1e6));
        yield { chordId: id, dead, samples, onset: Math.round(0.05 * sampleRate), profile, guitar: g };
      }
    }
  }
}

export interface NoteTake {
  notes: SimNote[];
  samples: Float32Array;
  guitar: number;
}

/** Every string, frets 0-12, shuffled, with varied loudness, attack and tuning. */
export function noteTake(engine: Engine, guitarSeed: number, sampleRate: number, opts: { ring?: boolean; gap?: number } = {}): NoteTake {
  const guitar = makeGuitar(guitarSeed);
  const rng = new Rng(guitarSeed * 977 + 3);
  const all: { s: number; f: number }[] = [];
  for (let s = 0; s < 6; s++) for (let f = 0; f <= 12; f++) all.push({ s, f });
  for (let i = all.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [all[i], all[j]] = [all[j], all[i]];
  }
  const gap = opts.gap ?? (opts.ring ? 0.35 : 0.5);
  const notes: SimNote[] = all.map(({ s, f }, i) => ({
    time: 0.3 + i * gap,
    string: s,
    fret: f,
    velocityDb: rng.range(-10, 3),
    detuneCents: Math.max(-15, Math.min(15, rng.gauss(0, 6))),
    duration: opts.ring ? undefined : gap * 0.8,
    attack: rng.next() < 0.7 ? 'pick' : 'finger',
  }));
  const samples = render(engine, guitar, notes, sampleRate, 0.3 + all.length * gap + 0.4, guitarSeed);
  return { notes, samples, guitar: guitarSeed };
}
