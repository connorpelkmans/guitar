/**
 * Single-pitch estimation with the McLeod pitch method (normalised square difference function,
 * McLeod & Wyvill 2005), written from the paper.
 */
import { getFft, hann, nextPow2 } from './fft';

export interface PitchEstimate {
  hz: number;
  /** 0..1, how periodic the sound is. Above ~0.9 is a clean note. */
  clarity: number;
}

export interface PitchOptions {
  minHz?: number;
  maxHz?: number;
}

function pickPeak(nsdf: Float64Array, sampleRate: number, minLag: number, maxLag: number, k: number): PitchEstimate | null {
  // Key maxima: the highest point between each pair of positive-going/negative-going zero crossings.
  const peaks: { lag: number; value: number }[] = [];
  let i = 1;
  while (i < maxLag && nsdf[i] > 0) i++;
  let best = 0;
  while (i < maxLag) {
    while (i < maxLag && nsdf[i] <= 0) i++;
    let top = -1;
    let topLag = -1;
    while (i < maxLag && nsdf[i] > 0) {
      if (nsdf[i] > top) {
        top = nsdf[i];
        topLag = i;
      }
      i++;
    }
    if (topLag >= minLag && topLag < maxLag - 1) {
      peaks.push({ lag: topLag, value: top });
      best = Math.max(best, top);
    }
  }
  if (peaks.length === 0) return null;
  // Normalising can push long lags a little above 1; they must not outrank a perfect short lag.
  const chosen = peaks.find((p) => p.value >= k * Math.min(best, 1))!;
  const a = nsdf[chosen.lag - 1];
  const b = nsdf[chosen.lag];
  const c = nsdf[chosen.lag + 1];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? Math.max(-1, Math.min(1, (0.5 * (a - c)) / denom)) : 0;
  return { hz: sampleRate / (chosen.lag + shift), clarity: Math.min(1, b - 0.25 * (a - c) * shift) };
}

/** MPM on samples[start, start + length). Needs about 2.5 periods of the lowest pitch. */
export function estimatePitch(
  samples: ArrayLike<number>,
  start: number,
  length: number,
  sampleRate: number,
  opts: PitchOptions = {},
): PitchEstimate | null {
  const minLag = Math.max(2, Math.floor(sampleRate / (opts.maxHz ?? 1400)));
  const maxLag = Math.min(Math.floor(length * 0.55), Math.ceil(sampleRate / (opts.minHz ?? 70)) + 2);
  if (maxLag <= minLag + 2) return null;
  const size = nextPow2(length + maxLag);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let mean = 0;
  for (let i = 0; i < length; i++) mean += samples[start + i];
  mean /= length;
  for (let i = 0; i < length; i++) re[i] = samples[start + i] - mean;
  const squares = new Float64Array(length + 1);
  for (let i = 0; i < length; i++) squares[i + 1] = squares[i] + re[i] * re[i];
  if (squares[length] < 1e-12) return null;
  const fft = getFft(size);
  fft.transform(re, im);
  for (let i = 0; i < size; i++) {
    re[i] = re[i] * re[i] + im[i] * im[i];
    im[i] = 0;
  }
  fft.transform(re, im);
  const nsdf = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    const m = squares[length - lag] + (squares[length] - squares[lag]);
    nsdf[lag] = m > 0 ? (2 * (re[lag] / size)) / m : 0;
  }
  return pickPeak(nsdf, sampleRate, minLag, maxLag, 0.93);
}

export interface NewEnergyPitch extends PitchEstimate {
  /** Share of the energy after the attack that wasn't there before it. */
  newShare: number;
}

/**
 * Pitch of what was ADDED at an onset. Subtracts the spectrum just before the pluck from the one
 * just after, then finds the period of the remainder. Lets earlier strings keep ringing.
 */
export function estimateNewPitch(
  samples: ArrayLike<number>,
  beforeStart: number,
  afterStart: number,
  length: number,
  sampleRate: number,
  opts: PitchOptions = {},
): NewEnergyPitch | null {
  const size = nextPow2(length * 2);
  const w = hann(length);
  const spec = (start: number): Float64Array => {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < length; i++) re[i] = (samples[start + i] ?? 0) * w[i];
    getFft(size).transform(re, im);
    for (let i = 0; i < size; i++) re[i] = re[i] * re[i] + im[i] * im[i];
    return re;
  };
  const before = spec(beforeStart);
  const after = spec(afterStart);
  const diff = new Float64Array(size);
  const im = new Float64Array(size);
  let total = 0;
  let fresh = 0;
  const half = size / 2;
  const maxBin = Math.min(half, Math.ceil((5000 * size) / sampleRate));
  for (let k = 1; k < maxBin; k++) {
    // A neighbourhood maximum guards against partials wobbling by a fraction of a bin.
    const b = Math.max(before[k - 1], before[k], before[k + 1]);
    const d = Math.max(0, after[k] - 1.3 * b);
    total += after[k];
    fresh += d;
    // Square-root compression evens out the partials so one strong harmonic can't pose as the note.
    diff[k] = Math.pow(d, 0.75);
    diff[size - k] = diff[k];
  }
  if (total <= 0 || fresh <= 0) return null;
  getFft(size).transform(diff, im);
  const minLag = Math.max(2, Math.floor(sampleRate / (opts.maxHz ?? 1400)));
  const maxLag = Math.min(Math.floor(length * 0.55), Math.ceil(sampleRate / (opts.minHz ?? 70)) + 2);
  const win = windowAutocorrelation(length, size);
  const norm = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) norm[lag] = diff[lag] / diff[0] / Math.max(win[lag], 0.12);
  const p = pickPeak(norm, sampleRate, minLag, maxLag, 0.9);
  return p ? { ...p, newShare: fresh / total } : null;
}

const winCache = new Map<string, Float64Array>();
function windowAutocorrelation(length: number, size: number): Float64Array {
  const key = `${length}/${size}`;
  let r = winCache.get(key);
  if (!r) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    const w = hann(length);
    re.set(w);
    getFft(size).transform(re, im);
    for (let i = 0; i < size; i++) {
      re[i] = re[i] * re[i] + im[i] * im[i];
      im[i] = 0;
    }
    getFft(size).transform(re, im);
    const r0 = re[0];
    r = re.map((v) => v / r0);
    if (winCache.size > 32) winCache.clear();
    winCache.set(key, r);
  }
  return r;
}
