/** What a recording tells about its beats and chords: how strongly something starts, and which notes sound. Pure. */
import { getFft, hann } from '../fft';

export interface Features {
  /** Strength of attacks, about 100 values a second, in standard deviations. */
  onset: Float32Array;
  onsetRate: number;
  /** Twelve pitch classes per frame, from C. */
  chroma: Float32Array[];
  chromaRate: number;
  /** Cents the recording is above A = 440 Hz, -50 to 50. */
  cents: number;
  seconds: number;
}

/** An attack shows up about this much later than it was. Measured on synthetic recordings. */
const REACH = -0.0015;

/** Fewer samples per second, after taking out what those couldn't carry. */
export function decimate(x: Float32Array, by: number): Float32Array {
  if (by <= 1) return x;
  const half = by * 6;
  const taps = new Float32Array(half * 2 + 1);
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const t = (i / by) * 0.92;
    const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1));
    taps[i + half] = (i === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)) * w;
    sum += taps[i + half];
  }
  for (let i = 0; i < taps.length; i++) taps[i] /= sum;
  const out = new Float32Array(Math.floor(x.length / by));
  for (let i = 0; i < out.length; i++) {
    const c = i * by;
    let s = 0;
    for (let k = Math.max(0, half - c), end = Math.min(taps.length, x.length - c + half); k < end; k++) s += x[c - half + k] * taps[k];
    out[i] = s;
  }
  return out;
}

function onsets(x: Float32Array, sr: number): { onset: Float32Array; rate: number } {
  const size = 512;
  const hop = Math.round(sr / 100);
  const fft = getFft(size);
  const win = hann(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const edges = Array.from({ length: 31 }, (_, i) => Math.round(((60 * (4800 / 60) ** (i / 30)) / sr) * size));
  const bands = edges.slice(0, -1).map((a, i): [number, number] => [Math.max(1, a), Math.max(a + 1, edges[i + 1])]);
  const n = Math.floor(x.length / hop);
  let old = new Float64Array(bands.length);
  let older = old;
  const raw = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < size; i++) {
      re[i] = (x[f * hop - size / 2 + i] ?? 0) * win[i];
      im[i] = 0;
    }
    fft.transform(re, im);
    const now = new Float64Array(bands.length);
    let flux = 0;
    bands.forEach(([a, b], k) => {
      let p = 0;
      for (let i = a; i < b; i++) p += re[i] * re[i] + im[i] * im[i];
      now[k] = Math.log1p(40 * Math.sqrt(p / (b - a)));
      flux += Math.max(0, now[k] - older[k]);
    });
    older = old;
    old = now;
    raw[f] = f < 3 ? 0 : flux;
  }
  // Against its surroundings, so a quiet verse counts as much as a loud chorus.
  const onset = new Float32Array(n);
  const reach = 60;
  let sum = 0;
  let squares = 0;
  let from = 0;
  let to = 0;
  for (let f = 0; f < n; f++) {
    while (to < Math.min(n, f + reach)) { sum += raw[to]; squares += raw[to] ** 2; to++; }
    while (from < f - reach) { sum -= raw[from]; squares -= raw[from] ** 2; from++; }
    const mean = sum / (to - from);
    const sd = Math.sqrt(Math.max(0, squares / (to - from) - mean * mean));
    onset[f] = Math.max(-1, (raw[f] - mean) / (sd + 0.35));
  }
  return { onset, rate: sr / hop };
}

function chromas(x: Float32Array, sr: number): { chroma: Float32Array[]; rate: number; cents: number } {
  const size = 4096;
  const hop = Math.round(sr / 20);
  const fft = getFft(size);
  const win = hann(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const n = Math.floor(x.length / hop);
  const lo = Math.ceil((75 / sr) * size);
  const hi = Math.floor((2100 / sr) * size);
  const peaks: { pitch: number; weight: number }[][] = [];
  let c = 0;
  let s = 0;
  const mag = new Float64Array(hi + 2);
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < size; i++) {
      re[i] = (x[f * hop - size / 2 + i] ?? 0) * win[i];
      im[i] = 0;
    }
    fft.transform(re, im);
    let top = 1e-9;
    for (let i = lo - 1; i <= hi + 1; i++) top = Math.max(top, (mag[i] = Math.hypot(re[i], im[i])));
    const list: { pitch: number; weight: number }[] = [];
    for (let i = lo; i <= hi; i++) {
      if (mag[i] <= mag[i - 1] || mag[i] < mag[i + 1] || mag[i] < top * 0.02) continue;
      const [a, b, d] = [Math.log(mag[i - 1] + 1e-12), Math.log(mag[i] + 1e-12), Math.log(mag[i + 1] + 1e-12)];
      const bin = i + (0.5 * (a - d)) / (a - 2 * b + d || 1);
      const pitch = 69 + 12 * Math.log2((bin * sr) / size / 440);
      const weight = Math.sqrt(mag[i] / top);
      list.push({ pitch, weight });
      if (pitch > 48) {
        c += weight * Math.cos(2 * Math.PI * pitch);
        s += weight * Math.sin(2 * Math.PI * pitch);
      }
    }
    peaks.push(list);
  }
  const off = Math.atan2(s, c) / (2 * Math.PI);
  const chroma = peaks.map((list) => {
    const v = new Float32Array(12);
    for (const p of list) {
      const at = p.pitch - off;
      const near = Math.round(at);
      const miss = Math.abs(at - near);
      if (miss < 0.4) v[((near % 12) + 12) % 12] += p.weight * (1 - miss);
    }
    return v;
  });
  return { chroma, rate: sr / hop, cents: off * 100 };
}

export function featuresOf(samples: Float32Array, sampleRate: number): Features {
  const by = Math.max(1, Math.round(sampleRate / 11500));
  const x = decimate(samples, by);
  const sr = sampleRate / by;
  let e = 0;
  for (const v of x) e += v * v;
  const gain = 0.1 / Math.sqrt(e / Math.max(1, x.length) + 1e-12);
  for (let i = 0; i < x.length; i++) x[i] *= gain;
  const o = onsets(x, sr);
  const c = chromas(x, sr);
  return { onset: o.onset, onsetRate: o.rate, chroma: c.chroma, chromaRate: c.rate, cents: c.cents, seconds: samples.length / sampleRate };
}

/** Attack strength at a time in seconds. */
export function onsetAt(f: Features, time: number): number {
  const p = (time - REACH) * f.onsetRate;
  const i = Math.floor(p);
  const a = f.onset[i] ?? 0;
  return a + ((f.onset[i + 1] ?? 0) - a) * (p - i);
}
/** Position in the attack curve to seconds. */
export const onsetTime = (f: Features, position: number): number => position / f.onsetRate + REACH;
