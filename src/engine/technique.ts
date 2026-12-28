/**
 * Playing techniques, measured on a stretch of audio where we already know which note was asked for.
 * Every check can answer "uncertain"; none of them ever takes away credit for the right note.
 */
import { powerSpectrum, median, quantile, toDb } from './fft';
import { hzToMidi } from './music';
import { estimatePitch } from './pitch';
import type { PalmMuteProfile } from './profile';

export type TechniqueVerdict = 'ok' | 'off' | 'uncertain';

export interface PitchFrame {
  /** Centre of the frame, samples. */
  at: number;
  /** Fractional MIDI note. */
  midi: number;
  clarity: number;
}

/** Pitch over time, restricted to a range so octave slips can't happen. */
export function pitchContour(x: Float32Array, sampleRate: number, from: number, to: number, minMidi: number, maxMidi: number, hopSeconds = 0.008): PitchFrame[] {
  const minHz = 440 * Math.pow(2, (minMidi - 69) / 12);
  const maxHz = 440 * Math.pow(2, (maxMidi - 69) / 12);
  const win = contourWindow(minHz, sampleRate);
  const hop = Math.round(hopSeconds * sampleRate);
  const out: PitchFrame[] = [];
  for (let a = Math.max(0, Math.round(from)); a + win <= Math.min(x.length, to); a += hop) {
    const p = estimatePitch(x, a, win, sampleRate, { minHz, maxHz });
    out.push({ at: a + win / 2, midi: p ? hzToMidi(p.hz) : NaN, clarity: p?.clarity ?? 0 });
  }
  return out;
}

export const contourWindow = (minHz: number, sampleRate: number): number => Math.round(Math.max(0.024, 2.4 / minHz) * sampleRate);

const rmsDb = (x: Float32Array, from: number, to: number): number => {
  let e = 0;
  const a = Math.max(0, Math.round(from));
  const b = Math.min(x.length, Math.round(to));
  for (let i = a; i < b; i++) e += x[i] * x[i];
  return b > a ? toDb(e / (b - a)) : -120;
};

/** Loudest 3 ms of click-like energy between two samples, dB. */
function clickDb(x: Float32Array, sampleRate: number, from: number, to: number): number {
  const n = Math.round(0.003 * sampleRate);
  const a = Math.max(3, Math.round(from));
  const b = Math.min(x.length, Math.round(to));
  let best = 0;
  let sum = 0;
  const q: number[] = [];
  for (let i = a; i < b; i++) {
    // Third difference: almost blind to the string's own low partials.
    const d = x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3];
    q.push(d * d);
    sum += d * d;
    if (q.length > n) sum -= q.shift()!;
    if (q.length === n && sum > best) best = sum;
  }
  return toDb(best / n);
}

export interface LegatoResult {
  /** Did the pitch arrive at the target? */
  arrived: boolean;
  /** Sample at which it changed. */
  at: number | null;
  /** Median pitch after the change, MIDI. */
  midi: number | null;
  verdict: TechniqueVerdict;
  /** What it sounded like instead, when verdict is 'off'. */
  instead?: 'picked' | 'jumped' | 'slid';
  /** For tuning and the debug view. */
  measures: { clickDb: number; jumpDb: number; strengthDb: number; glideSeconds: number };
}

/**
 * Hammer-on, pull-off or slide from one known pitch to another. `x` must hold the source pluck at
 * `pluckAt`; the change is looked for between `from` and `to`.
 */
export function measureLegato(
  x: Float32Array,
  sampleRate: number,
  kind: 'hammer' | 'pull' | 'slide',
  pluckAt: number,
  from: number,
  to: number,
  fromMidi: number,
  toMidi: number,
): LegatoResult {
  const lo = Math.min(fromMidi, toMidi) - 1.6;
  const hi = Math.max(fromMidi, toMidi) + 1.6;
  const start = Math.max(pluckAt + 0.012 * sampleRate, from);
  const frames = pitchContour(x, sampleRate, start, to, lo, hi, 0.006);
  const good = frames.filter((f) => f.clarity > 0.6 && Number.isFinite(f.midi));
  const none: LegatoResult = { arrived: false, at: null, midi: null, verdict: 'uncertain', measures: { clickDb: 0, jumpDb: 0, strengthDb: 0, glideSeconds: 0 } };
  if (good.length < 4) return none;
  const near = (f: PitchFrame, m: number): boolean => Math.abs(f.midi - m) < 0.45;
  // First moment from which the pitch stays on the target for a few frames.
  let k = -1;
  for (let i = 0; i + 2 < good.length; i++) {
    if (near(good[i], toMidi) && near(good[i + 1], toMidi) && near(good[i + 2], toMidi)) {
      k = i;
      break;
    }
  }
  if (k < 0) return { ...none, midi: median(good.slice(-4).map((f) => f.midi)) };
  const after = good.slice(k, k + 12).filter((f) => near(f, toMidi));
  let j = k - 1;
  while (j >= 0 && !near(good[j], fromMidi)) j--;
  const glide = j >= 0 ? (good[k].at - good[j].at) / sampleRate : (good[k].at - good[0].at) / sampleRate;
  // The analysis window blurs an instant change over most of its own length.
  const half = (from2: number, to2: number): number => (from2 + to2) / 2;
  const at = j >= 0 ? half(good[j].at, good[k].at) : good[k].at;
  const ms = sampleRate / 1000;
  const reach = Math.max(18 * ms, ((good[k].at - (j >= 0 ? good[j].at : good[k].at)) / 2) * 1.1);
  const click = clickDb(x, sampleRate, at - reach, at + reach) - clickDb(x, sampleRate, pluckAt - 6 * ms, pluckAt + 10 * ms);
  const jump = rmsDb(x, at + reach, at + reach + 35 * ms) - rmsDb(x, at - reach - 35 * ms, at - reach);
  // The first note may have faded for a second or more, so the level just before the change says little.
  // Compared with the pluck it grew out of, a slurred note is softer; a picked one is about as loud.
  const strength = rmsDb(x, at + 18 * ms, at + 53 * ms) - rmsDb(x, pluckAt + 18 * ms, pluckAt + 53 * ms);
  const measures = { clickDb: click, jumpDb: jump, strengthDb: strength, glideSeconds: glide };
  const result: LegatoResult = { arrived: true, at, midi: median(after.map((f) => f.midi)), verdict: 'uncertain', measures };
  if (j < 0 && k > 0) return result;
  const between = good.slice(Math.max(0, j + 1), k).filter((f) => {
    const p = (f.midi - fromMidi) / (toMidi - fromMidi);
    return p > 0.12 && p < 0.88 && f.clarity > 0.75;
  }).length;
  if (kind === 'slide') {
    // Picking again brings the level back up; the click only helps, because a soft finger pluck has none.
    const picked = jump + Math.max(-2.5, Math.min(1, 0.25 * (click + 6))) > 1.6;
    // One-fret slides are over too quickly to see the way there.
    const far = Math.abs(toMidi - fromMidi) >= 2;
    if (picked && glide < 0.05) return { ...result, verdict: 'off', instead: 'picked' };
    if (glide > 0.055 || between >= 3) return { ...result, verdict: 'ok' };
    if (far && glide < 0.04 && between === 0) return { ...result, verdict: 'off', instead: 'jumped' };
    return result;
  }
  const clip = (v: number, limit: number): number => Math.max(-limit, Math.min(limit, v));
  // Pull-offs flick the string, so they come out a little louder than hammer-ons.
  const [again, soft, loud] = kind === 'hammer' ? [strength + 0.5 * clip(jump, 3), -3.5, -2.9] : [strength + 0.3 * clip(jump, 6), -2.6, -2];
  if (again > loud) return { ...result, verdict: 'off', instead: 'picked' };
  if (glide > 0.075 && between >= 4) return { ...result, verdict: 'off', instead: 'slid' };
  if (again < soft) return { ...result, verdict: 'ok' };
  return result;
}

export interface BendResult {
  verdict: TechniqueVerdict;
  /** Highest pitch that was held, semitones above the fretted note. */
  reached: number | null;
  /** Distance from the target, cents. Negative = flat. */
  errorCents: number | null;
}

export const BEND_OK_CENTS = 30;

export function measureBend(x: Float32Array, sampleRate: number, from: number, to: number, fretMidi: number, target: number): BendResult {
  const frames = pitchContour(x, sampleRate, from, to, fretMidi - 1.2, fretMidi + Math.max(target, 1) + 1.6, 0.01).filter((f) => f.clarity > 0.8 && Number.isFinite(f.midi));
  if (frames.length < 8) return { verdict: 'uncertain', reached: null, errorCents: null };
  // The top of the bend: the highest region that lasts, so one stray frame doesn't count.
  const smooth = frames.map((_, i) => median(frames.slice(Math.max(0, i - 2), i + 3).map((f) => f.midi)));
  const top = quantile(smooth, 0.92);
  const plateau = smooth.filter((m) => m > top - 0.35);
  if (plateau.length < 4) return { verdict: 'uncertain', reached: null, errorCents: null };
  const reached = median(plateau) - fretMidi;
  const errorCents = (reached - target) * 100;
  const verdict = Math.abs(errorCents) <= BEND_OK_CENTS ? 'ok' : 'off';
  return { verdict, reached, errorCents };
}

export interface VibratoResult {
  verdict: TechniqueVerdict;
  /** Peak to peak, cents. */
  depthCents: number | null;
  rateHz: number | null;
}

export function measureVibrato(x: Float32Array, sampleRate: number, from: number, to: number, midi: number, above = 1): VibratoResult {
  const none: VibratoResult = { verdict: 'uncertain', depthCents: null, rateHz: null };
  const frames = pitchContour(x, sampleRate, from, to, midi - 1.2, midi + above + 1, 0.01);
  const good = frames.filter((f) => f.clarity > 0.8 && Number.isFinite(f.midi));
  if (good.length < 30 || good.length < frames.length * 0.7) return none;
  const y = good.map((f) => f.midi * 100);
  // Take out slow drift so only the wobble is left.
  const half = 12;
  const flat = y.map((v, i) => {
    const part = y.slice(Math.max(0, i - half), i + half + 1);
    return v - part.reduce((a, b) => a + b, 0) / part.length;
  });
  const core = flat.slice(4, -4);
  const depth = quantile(core, 0.92) - quantile(core, 0.08);
  let crossings = 0;
  for (let i = 1; i < core.length; i++) if (core[i - 1] < 0 !== core[i] < 0) crossings++;
  const rate = crossings / 2 / (core.length * 0.01);
  const result = { depthCents: depth, rateHz: rate };
  if (depth > 11 && rate > 2 && rate < 11) return { verdict: 'ok', ...result };
  if (depth < 6) return { verdict: 'off', ...result };
  return { verdict: 'uncertain', ...result };
}

export interface MuteMeasure {
  /** Fall over the first quarter second, dB per second. */
  decay: number;
  /** Where the sound's weight sits, as a multiple of the fundamental. */
  brightness: number;
}

/** Decay and brightness of one attack: what palm muting changes. */
export function measureMuting(x: Float32Array, sampleRate: number, onset: number, seconds: number, hz: number): MuteMeasure | null {
  const usable = Math.min(seconds, 0.26, (x.length - onset) / sampleRate);
  if (usable < 0.09) return null;
  const step = 0.02;
  const pts: { t: number; db: number }[] = [];
  for (let t = 0.012; t + step <= usable; t += step) pts.push({ t, db: rmsDb(x, onset + t * sampleRate, onset + (t + step) * sampleRate) });
  const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length;
  const md = pts.reduce((a, p) => a + p.db, 0) / pts.length;
  const den = pts.reduce((a, p) => a + (p.t - mt) ** 2, 0);
  const slope = pts.reduce((a, p) => a + (p.t - mt) * (p.db - md), 0) / Math.max(den, 1e-9);
  const spec = powerSpectrum(x, onset + Math.round(0.006 * sampleRate), Math.round(Math.min(usable - 0.006, 0.12) * sampleRate), sampleRate, 8192);
  let num = 0;
  let sum = 0;
  for (let k = Math.ceil(60 / spec.binHz); k * spec.binHz < 5000 && k < spec.power.length; k++) {
    const a = Math.sqrt(spec.power[k]);
    num += a * k * spec.binHz;
    sum += a;
  }
  return { decay: Math.max(0, -slope), brightness: sum > 0 ? num / sum / hz : 0 };
}

/** Used before the palm-mute calibration step; wide on purpose, so more notes come out "uncertain". */
export const GENERIC_PALM: PalmMuteProfile = { openDecay: 28, mutedDecay: 130, openBrightness: 7, mutedBrightness: 3.6 };

/** 0 = rings like your open notes, 1 = as short and dark as your muted ones. */
export function muteAmount(m: MuteMeasure, p: PalmMuteProfile): number {
  const place = (v: number, open: number, muted: number): number => {
    const a = Math.log(Math.max(open, 1e-3));
    const b = Math.log(Math.max(muted, 1e-3));
    if (Math.abs(b - a) < 0.15) return NaN;
    return Math.max(-0.5, Math.min(1.5, (Math.log(Math.max(v, 1e-3)) - a) / (b - a)));
  };
  const d = place(m.decay, p.openDecay, p.mutedDecay);
  const b = place(m.brightness, p.openBrightness, p.mutedBrightness);
  // Decay tells more than brightness, which also changes with where you pick.
  if (Number.isNaN(b)) return d;
  if (Number.isNaN(d)) return b;
  return 0.7 * d + 0.3 * b;
}

export function palmMuteVerdict(amount: number, wanted: boolean, calibrated: boolean): TechniqueVerdict {
  if (Number.isNaN(amount)) return 'uncertain';
  const grey = calibrated ? 0.08 : 0.15;
  const muted = amount > 0.5 + grey ? true : amount < 0.5 - grey ? false : null;
  return muted === null ? 'uncertain' : muted === wanted ? 'ok' : 'off';
}
