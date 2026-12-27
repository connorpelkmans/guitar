/** In-place radix-2 complex FFT with precomputed twiddles. */
export class Fft {
  readonly size: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) throw new Error(`FFT size must be a power of two, got ${size}`);
    this.size = size;
    this.cos = new Float64Array(size / 2);
    this.sin = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size);
      this.sin[i] = Math.sin((2 * Math.PI * i) / size);
    }
    const bits = Math.round(Math.log2(size));
    this.rev = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.rev[i] = r >>> 0;
    }
  }

  transform(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    const { cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j;
          const b = a + half;
          const wr = cos[k];
          const wi = -sin[k];
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
  }
}

const fftCache = new Map<number, Fft>();
export function getFft(size: number): Fft {
  let f = fftCache.get(size);
  if (!f) {
    f = new Fft(size);
    fftCache.set(size, f);
  }
  return f;
}

export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

const hannCache = new Map<number, Float64Array>();
export function hann(size: number): Float64Array {
  let w = hannCache.get(size);
  if (!w) {
    w = new Float64Array(size);
    for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    if (hannCache.size > 64) hannCache.clear();
    hannCache.set(size, w);
  }
  return w;
}

export interface Spectrum {
  /** |X|^2 scaled so a sine of amplitude A peaks at A^2/4 regardless of window length. */
  power: Float64Array;
  binHz: number;
  /** Seconds of audio actually windowed. */
  seconds: number;
}

/** Hann-windowed power spectrum of samples[start, start + length), zero-padded. */
export function powerSpectrum(
  samples: ArrayLike<number>,
  start: number,
  length: number,
  sampleRate: number,
  minSize = 0,
): Spectrum {
  const size = nextPow2(Math.max(length, minSize));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const w = hann(length);
  for (let i = 0; i < length; i++) {
    const idx = start + i;
    if (idx >= 0 && idx < samples.length) re[i] = samples[idx] * w[i];
  }
  getFft(size).transform(re, im);
  const half = size / 2 + 1;
  const power = new Float64Array(half);
  // Hann coherent gain is 0.5, so a unit sine peaks at length/4.
  const norm = 1 / ((length / 2) * (length / 2));
  for (let k = 0; k < half; k++) power[k] = (re[k] * re[k] + im[k] * im[k]) * norm;
  return { power, binHz: sampleRate / size, seconds: length / sampleRate };
}

export const toDb = (power: number): number => 10 * Math.log10(Math.max(power, 1e-20));
export const fromDb = (db: number): number => Math.pow(10, db / 10);

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}
