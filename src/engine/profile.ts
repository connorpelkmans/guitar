/**
 * Guitar profile: what each open string of THIS guitar sounds like, learned in calibration.
 *
 * For every partial we keep level, decay and how much it varied between plucks. To predict a fretted
 * note we use a useful fact: the pickup's comb filter depends only on absolute frequency for a given
 * string, so an open string's spectrum, read as a curve over frequency, also describes its frets.
 */
import { STRINGS, midiToHz } from './music';
import { median, powerSpectrum, toDb, type Spectrum } from './fft';

export const PROFILE_VERSION = 1;
export const MAX_PARTIALS = 34;
/** Reference time after the attack for stored levels. */
const REF_TIME = 0.1;

export interface StringProfile {
  /** Measured open-string pitch. */
  hz: number;
  inharmonicity: number;
  /** Level of each partial 0.1 s after the attack, dB. */
  levelDb: number[];
  /** How fast each partial falls, dB per second (positive). */
  decayDbPerSecond: number[];
  /** Pluck-to-pluck variation of each partial, dB. */
  spreadDb: number[];
  /** RMS level of an average pluck, dBFS. */
  rmsDb: number;
  plucks: number;
}

export interface MuteProfile {
  /** RMS left 0.35 s after a deliberately muted pluck, relative to an open one, dB. */
  residualDb: number;
}

export interface PalmMuteProfile {
  /** Typical fall over the first 250 ms, dB per second. */
  openDecay: number;
  mutedDecay: number;
  /** Spectral centroid divided by the fundamental. */
  openBrightness: number;
  mutedBrightness: number;
}

export interface GuitarProfile {
  version: number;
  source: 'calibrated' | 'generic';
  createdAt: string;
  sampleRate: number;
  noiseFloorDb: number;
  strings: StringProfile[];
  mute?: MuteProfile;
  palmMute?: PalmMuteProfile;
}

/** Power of one partial: energy in the main lobe, scaled so a steady sine of amplitude A gives A^2/4. */
export function bandPower(spec: Spectrum, lowHz: number, highHz: number): number {
  const k0 = Math.max(1, Math.round(lowHz / spec.binHz));
  const k1 = Math.min(spec.power.length - 1, Math.round(highHz / spec.binHz));
  let sum = 0;
  for (let k = k0; k <= k1; k++) sum += spec.power[k];
  return sum * spec.binHz * spec.seconds / 1.5;
}

/** Average level, relative to REF_TIME, of a partial falling at `decay` dB/s across a Hann window. */
export function windowDecayDb(decay: number, startAfterOnset: number, seconds: number): number {
  let num = 0;
  let den = 0;
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const x = (i + 0.5) / steps;
    const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * x);
    const t = startAfterOnset + x * seconds - REF_TIME;
    num += w * w * Math.pow(10, (-decay * t) / 10);
    den += w * w;
  }
  return toDb(num / den);
}

export interface PartialTemplate {
  h: number;
  hz: number;
  /** Expected level in the given window, dB. */
  db: number;
  /** Expected standard deviation, dB. */
  sd: number;
}

function interpolate(xs: number[], ys: number[], x: number): { y: number; slope: number } {
  if (x <= xs[0]) return { y: ys[0], slope: 0 };
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return { y: ys[i - 1] + (ys[i] - ys[i - 1]) * t, slope: Math.abs(ys[i] - ys[i - 1]) * Math.min(t, 1 - t) };
    }
  }
  const n = xs.length - 1;
  const perHz = n > 0 ? (ys[n] - ys[Math.max(0, n - 4)]) / (xs[n] - xs[Math.max(0, n - 4)] || 1) : 0;
  return { y: ys[n] + Math.min(0, perHz) * (x - xs[n]), slope: 6 };
}

/** What a string at a fret should look like in an analysis window. */
export function noteTemplate(
  profile: GuitarProfile,
  string: number,
  fret: number,
  span: { startAfterOnset: number; seconds: number },
  maxHz = 5000,
): PartialTemplate[] {
  const s = profile.strings[string];
  const f0 = s.hz * Math.pow(2, fret / 12);
  const b = s.inharmonicity * Math.pow(2, fret / 6);
  const xs = s.levelDb.map((_, i) => s.hz * (i + 1));
  // Undo the 1/h roll-off before reading the curve at a new frequency, then put it back.
  const flat = s.levelDb.map((v, i) => v + 20 * Math.log10(i + 1));
  const out: PartialTemplate[] = [];
  for (let h = 1; h <= MAX_PARTIALS; h++) {
    const hz = h * f0 * Math.sqrt(1 + b * h * h);
    if (hz > maxHz) break;
    const nominal = h * f0;
    const level = interpolate(xs, flat, nominal);
    const decay = interpolate(xs, s.decayDbPerSecond, nominal).y * (1 + fret / 40);
    const spread = interpolate(xs, s.spreadDb, nominal).y;
    const db = level.y - 20 * Math.log10(h) + windowDecayDb(decay, span.startAfterOnset, span.seconds);
    // Low partials barely change from pluck to pluck; higher ones swing with pick position, and a
    // fretted note adds interpolation error, worst where the curve is steep.
    const base = h <= 3 ? 1.2 : Math.min(4.2, 1.2 + 0.75 * (h - 3));
    const sd = Math.sqrt(spread * spread + base * base + (fret > 0 ? 0.6 + 0.3 * level.slope * level.slope : 0));
    out.push({ h, hz, db, sd: Math.min(sd, 12) });
  }
  return out;
}

export interface PluckMeasurement {
  hz: number;
  inharmonicity: number;
  levelDb: number[];
  decayDbPerSecond: number[];
  rmsDb: number;
}

function peakNear(spec: Spectrum, hz: number, halfWidth: number): { hz: number; power: number } {
  const k0 = Math.max(1, Math.floor((hz - halfWidth) / spec.binHz));
  const k1 = Math.min(spec.power.length - 2, Math.ceil((hz + halfWidth) / spec.binHz));
  let best = k0;
  for (let k = k0; k <= k1; k++) if (spec.power[k] > spec.power[best]) best = k;
  const a = Math.log(spec.power[best - 1] + 1e-30);
  const b = Math.log(spec.power[best] + 1e-30);
  const c = Math.log(spec.power[best + 1] + 1e-30);
  const den = a - 2 * b + c;
  const shift = den < 0 ? (0.5 * (a - c)) / den : 0;
  return { hz: (best + Math.max(-0.5, Math.min(0.5, shift))) * spec.binHz, power: spec.power[best] };
}

/** Measure one clean pluck of a known string. `onset` is a sample index into `samples`. */
export function measurePluck(
  samples: Float32Array,
  onset: number,
  sampleRate: number,
  expectedHz: number,
): PluckMeasurement | null {
  const available = (samples.length - onset) / sampleRate;
  if (available < 0.6) return null;
  const mainSeconds = Math.min(0.9, available - 0.12);
  const main = powerSpectrum(samples, onset + Math.round(0.1 * sampleRate), Math.round(mainSeconds * sampleRate), sampleRate, 65536);
  // Fundamental and stretch from the strongest low partials.
  let f0 = peakNear(main, expectedHz, expectedHz * 0.045).hz;
  let b = 0;
  const pts: { h: number; y: number; w: number }[] = [];
  let strongest = 0;
  for (let h = 1; h <= 10; h++) {
    const p = peakNear(main, h * f0 * Math.sqrt(1 + b * h * h), Math.max(3, h * f0 * 0.008));
    strongest = Math.max(strongest, p.power);
    if (p.power > strongest * 1e-4) pts.push({ h, y: (p.hz / h) ** 2, w: Math.sqrt(p.power) * h });
    if (pts.length >= 3) {
      // (f_h / h)^2 = f0^2 (1 + B h^2): a straight line in h^2.
      const sw = pts.reduce((a, q) => a + q.w, 0);
      const mx = pts.reduce((a, q) => a + q.w * q.h * q.h, 0) / sw;
      const my = pts.reduce((a, q) => a + q.w * q.y, 0) / sw;
      const sxy = pts.reduce((a, q) => a + q.w * (q.h * q.h - mx) * (q.y - my), 0);
      const sxx = pts.reduce((a, q) => a + q.w * (q.h * q.h - mx) ** 2, 0);
      const slope = sxy / sxx;
      const icpt = my - slope * mx;
      if (icpt > 0) {
        f0 = Math.sqrt(icpt);
        b = Math.max(0, Math.min(6e-4, slope / icpt));
      }
    }
  }
  const segs = [0.1, 0.35, 0.6, 0.85]
    .filter((t) => t + 0.3 <= available)
    .map((t) => ({
      t,
      spec: powerSpectrum(samples, onset + Math.round(t * sampleRate), Math.round(0.3 * sampleRate), sampleRate, 32768),
    }));
  if (segs.length < 2) return null;
  const levelDb: number[] = [];
  const decay: number[] = [];
  const top = Math.min(sampleRate * 0.45, 6000);
  for (let h = 1; h <= MAX_PARTIALS; h++) {
    const f = h * f0 * Math.sqrt(1 + b * h * h);
    if (f > top) break;
    const half = Math.min(f0 * 0.3, 7.5);
    const ys = segs.map((s) => ({ t: s.t + 0.15, db: toDb(bandPower(s.spec, f - half, f + half)) }));
    // Fit a straight line in dB, ignoring segments that have reached the noise floor.
    const floor = toDb(noiseNear(segs[0].spec, f, f0)) + 6;
    const use = ys.filter((y, i) => i < 2 || y.db > floor);
    const mt = use.reduce((a, y) => a + y.t, 0) / use.length;
    const md = use.reduce((a, y) => a + y.db, 0) / use.length;
    const den = use.reduce((a, y) => a + (y.t - mt) ** 2, 0);
    let rate = den > 0 ? -use.reduce((a, y) => a + (y.t - mt) * (y.db - md), 0) / den : 10;
    rate = Math.max(3, Math.min(110, rate));
    levelDb.push(md + rate * (mt - REF_TIME));
    decay.push(rate);
  }
  let e = 0;
  const n = Math.round(0.3 * sampleRate);
  for (let i = 0; i < n; i++) {
    const v = samples[onset + Math.round(0.05 * sampleRate) + i] ?? 0;
    e += v * v;
  }
  return { hz: f0, inharmonicity: b, levelDb, decayDbPerSecond: decay, rmsDb: toDb(e / n) };
}

/** Noise power per partial-sized band between two harmonics. */
function noiseNear(spec: Spectrum, hz: number, f0: number): number {
  return bandPower(spec, hz + f0 * 0.42, hz + f0 * 0.42 + 12);
}

/** Combine several plucks of one string. */
export function buildStringProfile(plucks: readonly PluckMeasurement[]): StringProfile {
  const count = Math.min(...plucks.map((p) => p.levelDb.length));
  const levelDb: number[] = [];
  const decay: number[] = [];
  const spread: number[] = [];
  // Overall loudness differs per pluck; compare shapes, not loudness, when judging variation.
  const loud = plucks.map((p) => p.rmsDb);
  const meanLoud = loud.reduce((a, v) => a + v, 0) / loud.length;
  for (let i = 0; i < count; i++) {
    const vals = plucks.map((p, j) => p.levelDb[i] - (loud[j] - meanLoud));
    const m = vals.reduce((a, v) => a + v, 0) / vals.length;
    const variance = vals.reduce((a, v) => a + (v - m) ** 2, 0) / Math.max(1, vals.length - 1);
    levelDb.push(m);
    decay.push(median(plucks.map((p) => p.decayDbPerSecond[i])));
    // Three plucks say little about spread on their own; lean on a prior of 1.5 dB (low) to 3.5 dB (high).
    const prior = i < 3 ? 1.5 : 3.5;
    spread.push(Math.sqrt((variance * (vals.length - 1) + prior * prior * 3) / (vals.length - 1 + 3)));
  }
  return {
    hz: median(plucks.map((p) => p.hz)),
    inharmonicity: median(plucks.map((p) => p.inharmonicity)),
    levelDb,
    decayDbPerSecond: decay,
    spreadDb: spread,
    rmsDb: meanLoud,
    plucks: plucks.length,
  };
}

/** Used until the player calibrates: an average guitar with wide error bars. */
export function genericProfile(sampleRate = 48000, noiseFloorDb = -66): GuitarProfile {
  const b = [1.0e-4, 4.4e-5, 3.6e-5, 1.05e-4, 4.0e-5, 1.4e-5];
  return {
    version: PROFILE_VERSION,
    source: 'generic',
    createdAt: new Date(0).toISOString(),
    sampleRate,
    noiseFloorDb,
    strings: STRINGS.map((s, i) => {
      const hz = midiToHz(s.midi);
      const count = Math.min(MAX_PARTIALS, Math.floor(6000 / hz));
      const idx = Array.from({ length: count }, (_, k) => k + 1);
      return {
        hz,
        inharmonicity: b[i],
        levelDb: idx.map((h) => {
          const f = h * hz;
          const pluck = 20 * Math.log10(Math.min(1, 0.25 + h * 0.3) / h);
          return -28 + pluck - 20 * Math.log10(1 + (f / 3000) ** 2) - (h > 3 ? 3 : 0);
        }),
        decayDbPerSecond: idx.map((h) => 9 + 9 * Math.pow((h * hz) / 1200, 1.3)),
        spreadDb: idx.map((h) => (h === 1 ? 4 : 6)),
        rmsDb: -22,
        plucks: 0,
      };
    }),
  };
}

export function isProfile(value: unknown): value is GuitarProfile {
  const p = value as GuitarProfile | null;
  return !!p && p.version === PROFILE_VERSION && Array.isArray(p.strings) && p.strings.length === 6;
}
