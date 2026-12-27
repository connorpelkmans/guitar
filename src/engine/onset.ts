/**
 * Streaming onset detector. Two views run side by side:
 *  - attack: short frames, wide bands. Hears the click of a pick within a few milliseconds.
 *  - tonal: longer frames, narrow bands. Hears a soft finger pluck as partials that weren't there
 *    before, even while other strings ring.
 * Both use log-compressed spectral flux with a neighbour-maximum filter, so the slow "breathing" of
 * ringing strings doesn't count as a new note. Works at any sample rate.
 */
import { getFft, hann, nextPow2 } from './fft';
import type { RingBuffer } from './ring';

export interface Onset {
  /** Absolute sample of the attack, refined to about a millisecond. */
  sample: number;
  /** Absolute sample at which the detector knew. */
  detectedAt: number;
  /** Flux relative to the threshold, 1 = only just. */
  strength: number;
  /** True when a pick-like click was heard, false for a soft start. */
  sharp: boolean;
  /** RMS level just after the attack, dBFS. */
  levelDb: number;
}

export interface OnsetOptions {
  /** RMS of the background noise, dBFS. */
  noiseFloorDb?: number;
  /** Above 1 = less sensitive. */
  thresholdScale?: number;
  minGapSeconds?: number;
}

interface FluxConfig {
  frameSeconds: number;
  bands: number;
  lowHz: number;
  topHz: number;
  /** Compare with the frame this many hops earlier. */
  lag: number;
  /** Quietest level worth noticing, relative to the recent peak. */
  floorRatio: number;
  threshold: number;
}

const ATTACK: FluxConfig = { frameSeconds: 0.018, bands: 32, lowHz: 90, topHz: 10000, lag: 2, floorRatio: 0.0015, threshold: 0.045 };
const TONAL: FluxConfig = { frameSeconds: 0.036, bands: 130, lowHz: 75, topHz: 4200, lag: 4, floorRatio: 0.012, threshold: 0.037 };

class FluxStream {
  readonly frame: number;
  private readonly edges: number[] = [];
  private readonly history: Float64Array[] = [];
  private readonly flux: number[] = [];
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private noiseMag = 0;
  private peakMag = 0;

  constructor(
    sampleRate: number,
    noiseFloorDb: number,
    private readonly cfg: FluxConfig,
  ) {
    this.frame = nextPow2(Math.round(sampleRate * cfg.frameSeconds));
    this.re = new Float64Array(this.frame);
    this.im = new Float64Array(this.frame);
    const binHz = sampleRate / this.frame;
    const top = Math.min(cfg.topHz, sampleRate * 0.45);
    let last = 0;
    for (let b = 0; b <= cfg.bands; b++) {
      const bin = Math.max(last + 1, Math.round((cfg.lowHz * Math.pow(top / cfg.lowHz, b / cfg.bands)) / binHz));
      if (bin * binHz > top) break;
      this.edges.push(bin);
      last = bin;
    }
    this.setNoiseFloor(noiseFloorDb);
  }

  setNoiseFloor(db: number): void {
    // Noise of RMS r spreads evenly: typical bin magnitude is r * sqrt(sum w^2).
    this.noiseMag = Math.pow(10, db / 20) * Math.sqrt(this.frame * 0.375);
  }

  /** Returns the flux if the PREVIOUS hop was a peak worth calling an onset, else 0. */
  push(ring: RingBuffer, end: number, thresholdScale: number): number {
    const { frame, re, im, cfg } = this;
    const x = ring.read(end - frame, frame);
    const w = hann(frame);
    for (let i = 0; i < frame; i++) {
      re[i] = x[i] * w[i];
      im[i] = 0;
    }
    getFft(frame).transform(re, im);
    const count = this.edges.length - 1;
    const mags = new Float64Array(count);
    let top = 0;
    for (let b = 0; b < count; b++) {
      let sum = 0;
      for (let k = this.edges[b]; k < this.edges[b + 1]; k++) sum += re[k] * re[k] + im[k] * im[k];
      mags[b] = Math.sqrt(sum / (this.edges[b + 1] - this.edges[b]));
      if (mags[b] > top) top = mags[b];
    }
    this.peakMag = Math.max(top, this.peakMag * 0.9975);
    const ref = Math.max(this.noiseMag * 3, this.peakMag * cfg.floorRatio);
    const cur = mags.map((m) => Math.log10(1 + m / ref));
    const prev = this.history[this.history.length - cfg.lag];
    let f = 0;
    if (prev) {
      for (let b = 0; b < count; b++) {
        const p = Math.max(prev[b], prev[Math.max(0, b - 1)], prev[Math.min(count - 1, b + 1)]);
        if (cur[b] > p) f += cur[b] - p;
      }
      f /= count;
    }
    this.history.push(cur);
    if (this.history.length > cfg.lag + 1) this.history.shift();
    this.flux.push(f);
    if (this.flux.length > 28) this.flux.shift();

    const n = this.flux.length;
    if (n < 4) return 0;
    const peak = this.flux[n - 2];
    if (!(peak >= this.flux[n - 1] && peak > this.flux[n - 3])) return 0;
    const older = this.flux.slice(0, n - 2 - cfg.lag);
    const mean = older.reduce((a, v) => a + v, 0) / Math.max(1, older.length);
    const med = [...older].sort((a, b) => a - b)[older.length >> 1] ?? 0;
    const threshold = cfg.threshold * thresholdScale + 1.2 * med + 0.35 * mean;
    return peak >= threshold ? peak / threshold : 0;
  }
}

export class OnsetDetector {
  private readonly hop: number;
  private readonly attack: FluxStream;
  private readonly tonal: FluxStream;
  private noiseFloorDb: number;
  private nextFrameEnd: number;
  private lastOnset = -Infinity;

  constructor(
    private readonly sampleRate: number,
    private readonly opts: OnsetOptions = {},
  ) {
    this.noiseFloorDb = opts.noiseFloorDb ?? -70;
    this.hop = Math.round(sampleRate * 0.005);
    this.attack = new FluxStream(sampleRate, this.noiseFloorDb, ATTACK);
    this.tonal = new FluxStream(sampleRate, this.noiseFloorDb, TONAL);
    this.nextFrameEnd = this.hop;
  }

  setNoiseFloor(db: number): void {
    this.noiseFloorDb = db;
    this.attack.setNoiseFloor(db);
    this.tonal.setNoiseFloor(db);
  }

  /** Analyse everything newly available in the ring. */
  process(ring: RingBuffer): Onset[] {
    const found: Onset[] = [];
    while (this.nextFrameEnd <= ring.end) {
      const o = this.step(ring, this.nextFrameEnd);
      if (o) found.push(o);
      this.nextFrameEnd += this.hop;
    }
    return found;
  }

  private step(ring: RingBuffer, end: number): Onset | null {
    const scale = this.opts.thresholdScale ?? 1;
    const a = this.attack.push(ring, end, scale);
    const t = this.tonal.push(ring, end, scale);
    if (a === 0 && t === 0) return null;
    // The tonal view peaks later because its frame is longer.
    const lookBack = a > 0 ? this.hop : this.hop + (this.tonal.frame - this.attack.frame) * 0.45;
    const refined = this.refine(ring, Math.round(end - lookBack), a > 0);
    if (refined - this.lastOnset < (this.opts.minGapSeconds ?? 0.05) * this.sampleRate) return null;
    const after = ring.read(refined, Math.max(16, Math.min(end - refined, Math.round(this.sampleRate * 0.02))));
    let e = 0;
    for (const v of after) e += v * v;
    const levelDb = 10 * Math.log10(e / after.length + 1e-20);
    if (levelDb < this.noiseFloorDb + 8) return null;
    this.lastOnset = refined;
    return { sample: refined, detectedAt: end, strength: Math.max(a, t), sharp: a > 0, levelDb };
  }

  /** Find the steepest energy rise near the flux peak, in a brightness-weighted signal. */
  private refine(ring: RingBuffer, near: number, sharp: boolean): number {
    const ms = this.sampleRate / 1000;
    const from = Math.round(near - (sharp ? 22 : 30) * ms);
    const len = Math.round((sharp ? 32 : 40) * ms);
    const x = ring.read(from - 2, len + 2);
    const cum = new Float64Array(len + 1);
    for (let i = 0; i < len; i++) {
      // Second difference: ringing strings are mostly low partials, a fresh attack is not.
      const d = x[i + 2] - 1.85 * x[i + 1] + 0.87 * x[i];
      cum[i + 1] = cum[i] + d * d;
    }
    const pre = Math.round(6 * ms);
    const post = Math.round(3 * ms);
    const floor = Math.pow(10, this.noiseFloorDb / 10) * 0.05;
    let best = -Infinity;
    let bestAt = pre;
    for (let i = pre; i + post < len; i += 4) {
      const before = (cum[i] - cum[i - pre]) / pre + floor;
      const after = (cum[i + post] - cum[i]) / post;
      const score = Math.log(after / before + 1e-9) + 0.2 * Math.log(after + 1e-14);
      if (score > best) {
        best = score;
        bestAt = i;
      }
    }
    return from + bestAt;
  }
}
