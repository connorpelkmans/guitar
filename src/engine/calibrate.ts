/** Turns calibration recordings into a guitar profile. */
import { OnsetDetector, type Onset } from './onset';
import { RingBuffer } from './ring';
import { STRINGS, centsBetween, midiToHz } from './music';
import { estimatePitch } from './pitch';
import { PROFILE_VERSION, buildStringProfile, measurePluck, type GuitarProfile, type PalmMuteProfile, type PluckMeasurement, type StringProfile } from './profile';
import type { MuteMeasure } from './technique';
import { median, toDb } from './fft';

export function findOnsets(samples: Float32Array, sampleRate: number, noiseFloorDb: number): Onset[] {
  const ring = new RingBuffer(sampleRate * 2);
  const det = new OnsetDetector(sampleRate, { noiseFloorDb });
  const out: Onset[] = [];
  for (let i = 0; i < samples.length; i += 1024) {
    ring.write(samples.subarray(i, i + 1024));
    out.push(...det.process(ring));
  }
  return out;
}

/** RMS of a recording of silence. Uses the median of short blocks so one bump doesn't spoil it. */
export function measureNoiseFloor(samples: Float32Array, sampleRate: number): number {
  const block = Math.round(sampleRate * 0.1);
  const values: number[] = [];
  for (let i = 0; i + block <= samples.length; i += block) {
    let e = 0;
    for (let j = 0; j < block; j++) e += samples[i + j] ** 2;
    values.push(toDb(e / block));
  }
  return values.length ? Math.max(-100, median(values)) : -70;
}

export type PluckProblem = 'wrong-pitch' | 'too-short' | 'too-quiet' | 'clipped';

export interface PluckCheck {
  measurement: PluckMeasurement | null;
  problem: PluckProblem | null;
  hz: number | null;
}

/** Check and measure one open-string pluck. `samples` should start a little before the attack. */
export function checkPluck(samples: Float32Array, onset: number, sampleRate: number, string: number, noiseFloorDb: number): PluckCheck {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  if (peak >= 0.995) return { measurement: null, problem: 'clipped', hz: null };
  const from = onset + Math.round(0.05 * sampleRate);
  const est = estimatePitch(samples, from, Math.min(Math.round(0.12 * sampleRate), samples.length - from), sampleRate);
  const target = midiToHz(STRINGS[string].midi);
  if (!est || est.clarity < 0.7) return { measurement: null, problem: 'too-quiet', hz: est?.hz ?? null };
  if (Math.abs(centsBetween(est.hz, target)) > 70) return { measurement: null, problem: 'wrong-pitch', hz: est.hz };
  const m = measurePluck(samples, onset, sampleRate, est.hz);
  if (!m) return { measurement: null, problem: 'too-short', hz: est.hz };
  if (m.rmsDb < noiseFloorDb + 14) return { measurement: null, problem: 'too-quiet', hz: est.hz };
  return { measurement: m, problem: null, hz: est.hz };
}

export function assembleProfile(
  sampleRate: number,
  noiseFloorDb: number,
  plucks: readonly (readonly PluckMeasurement[])[],
  createdAt: string,
): GuitarProfile {
  const strings: StringProfile[] = plucks.map((p) => buildStringProfile(p));
  return { version: PROFILE_VERSION, source: 'calibrated', createdAt, sampleRate, noiseFloorDb, strings };
}

/** How far below an open pluck a deliberately muted one has fallen 0.3 s later, dB. */
export function measureMute(samples: Float32Array, onset: number, sampleRate: number, openRmsDb: number): number {
  let e = 0;
  const from = onset + Math.round(0.3 * sampleRate);
  const n = Math.round(0.2 * sampleRate);
  for (let i = 0; i < n; i++) e += (samples[from + i] ?? 0) ** 2;
  return toDb(e / n) - openRmsDb;
}

/** A muted pluck should be gone by then; if it isn't, the string wasn't really muted. */
export const MUTE_OK_DB = -18;

/** Turn a few open and a few palm-muted attacks into this player's own reference. Null if the two sounded alike. */
export function buildPalmMute(open: readonly MuteMeasure[], muted: readonly MuteMeasure[]): PalmMuteProfile | null {
  if (open.length === 0 || muted.length === 0) return null;
  const p: PalmMuteProfile = {
    openDecay: Math.max(2, median(open.map((m) => m.decay))),
    mutedDecay: median(muted.map((m) => m.decay)),
    openBrightness: median(open.map((m) => m.brightness)),
    mutedBrightness: median(muted.map((m) => m.brightness)),
  };
  return p.mutedDecay > p.openDecay * 1.6 ? p : null;
}
