/**
 * Expected-chord check: given the chord we asked for, which of its strings can be heard?
 *
 * This is NOT chord recognition. We predict each expected string's partials from the guitar profile,
 * group partials that land on the same frequency, and ask how well the measured levels fit with each
 * string present or absent. Every combination of absent strings is tried and weighed, so a string whose
 * partials are all shared with its neighbours (an octave, say) naturally comes out "uncertain" when
 * the evidence really is thin.
 *
 * Limits worth remembering: one pickup hears pitches, not strings. "dead" means "the note this
 * string should make is missing from the sound", nothing more.
 */
import { bandPower, noteTemplate, type GuitarProfile, type PartialTemplate } from './profile';
import { fretMidi, midiToHz, noteName, type Chord } from './music';
import { fromDb, powerSpectrum, toDb, type Spectrum } from './fft';

export type StringState = 'ringing' | 'weak' | 'dead' | 'uncertain';

export interface StringReading {
  string: number;
  fret: number;
  midi: number;
  state: StringState;
  /** Probability that the note is absent, 0..1. */
  absent: number;
  /** Level relative to the other strings of this strum after allowing for the profile, dB. */
  relativeDb: number;
  /** How far apart the evidence is, 0 (none) .. 1 (clear). */
  confidence: number;
  /** Level compared with the calibration plucks of this string, dB. */
  gainDb: number;
}

export interface ExtraNote {
  midi: number;
  name: string;
  /** Relative to the loudest expected partial, dB. */
  levelDb: number;
}

export interface ChordReading {
  /** 'heard' = judged. 'too-quiet' / 'different' = not enough to judge the strings. */
  status: 'heard' | 'too-quiet' | 'different';
  strings: StringReading[];
  extras: ExtraNote[];
  /** Share of tonal energy that the expected notes don't explain, 0..1. */
  unexplained: number;
  windowSeconds: number;
  levelDb: number;
  /** Share of the expected notes' energy that wasn't ringing before the attack, 0..1. */
  fresh: number;
}

export interface ChordOptions {
  /** Seconds after the first string's attack at which the analysis window starts. */
  startAfterOnset?: number;
  maxSeconds?: number;
  /**
   * Other notes may still be ringing: measure this many seconds of what was there before the attack,
   * and only count what the attack added.
   */
  backgroundSeconds?: number;
  /** Overrides for playing along, where notes of one attack may differ more in loudness than a strum. */
  levelSd?: number;
  priorAbsent?: number;
}

const DEFAULT_START = 0.16;
const DEFAULT_SECONDS = 0.8;
const ABSENT_DB = -32;

/** Decision constants, tuned on development seeds only (see DECISIONS.md). */
export const CHORD_TUNING = {
  /** Chance that any one string is silent before listening. High on purpose: we listen because something may be wrong. */
  priorAbsent: 0.4,
  /** Expected string-to-string loudness spread within a strum, dB. */
  levelSd: 3.5,
  /** Partials of one string err together (pick position), so each counts for less than a full vote. */
  evidence: 0.9,
  /** Below this level relative to the rest of the strum, a string is called weak. */
  weakDb: -10,
  deadAbove: 0.82,
  uncertainAbove: 0.42,
  /** How far a string may have drifted since calibration, and how sharp a fretted note may be, cents. */
  openCentsSd: 5,
  frettedCentsSd: 7,
  /** How far a partial may sit from where the stiff-string formula puts it, cents. */
  partialCentsSd: 2.5,
  /** Partials closer than this many analysis bins share a slice. */
  splitBins: 1.3,
};

/** Above this, low strings have partials we don't model and the evidence stops being trustworthy. */
const MAX_HZ = 2600;
/** Leftovers nobody predicted (string noise, body, far partials) sit about this far below the loudest partial. */
const UNMODELLED = 2e-5;

/** One slice of spectrum. Close partials get a slice each, split halfway between them. */
interface Band {
  lo: number;
  hi: number;
  observed: number;
  noise: number;
  /** Power expected here from notes that were already ringing. */
  before: number;
  members: Member[];
}

interface Member {
  s: number;
  p: PartialTemplate;
  /** Share of this partial's energy that lands in the slice. */
  frac: number;
  /** Error of that share when the partial is slightly off, dB. */
  fracSd: number;
}

export function analyzeChord(
  samples: Float32Array,
  onset: number,
  sampleRate: number,
  chord: Pick<Chord, 'frets'>,
  profile: GuitarProfile,
  opts: ChordOptions = {},
): ChordReading {
  const start = opts.startAfterOnset ?? DEFAULT_START;
  const available = (samples.length - onset) / sampleRate - start;
  const seconds = Math.min(opts.maxSeconds ?? DEFAULT_SECONDS, available);
  const played = chord.frets.map((f, s) => ({ s, f })).filter((x): x is { s: number; f: number } => x.f !== null);
  const blank = (status: ChordReading['status'], levelDb = -120): ChordReading => ({
    status,
    strings: played.map(({ s, f }) => ({
      string: s,
      fret: f,
      midi: fretMidi(s, f),
      state: 'uncertain',
      absent: 0.5,
      relativeDb: 0,
      confidence: 0,
      gainDb: 0,
    })),
    extras: [],
    unexplained: 0,
    windowSeconds: Math.max(0, seconds),
    levelDb,
    fresh: 0,
  });
  if (seconds < (opts.backgroundSeconds !== undefined ? 0.06 : 0.2)) return blank('too-quiet');

  const from = onset + Math.round(start * sampleRate);
  const length = Math.round(seconds * sampleRate);
  let e = 0;
  for (let i = 0; i < length; i++) e += samples[from + i] ** 2;
  const levelDb = toDb(e / length);
  if (levelDb < profile.noiseFloorDb + 8) return blank('too-quiet', levelDb);

  const spec = powerSpectrum(samples, from, length, sampleRate, opts.backgroundSeconds !== undefined ? length * 5 : 65536);
  const span = { startAfterOnset: start, seconds };
  const lobe = 2 / seconds;
  const shiftCost: number[] = [];
  const templates = played.map(({ s, f }) => {
    const base = noteTemplate(profile, s, f, span, MAX_HZ);
    const sd = f === 0 ? CHORD_TUNING.openCentsSd : CHORD_TUNING.frettedCentsSd;
    const cents = findOffset(spec, base, lobe, sd);
    shiftCost.push(0.5 * (cents / sd) ** 2);
    const k = Math.pow(2, cents / 1200);
    return base.map((p) => ({ ...p, hz: p.hz * k }));
  });

  const bands = buildBands(spec, templates, lobe);
  if (opts.backgroundSeconds) addBackground(bands, samples, onset, sampleRate, Math.min(opts.backgroundSeconds, seconds), start + seconds / 2);
  const heardPower = bands.reduce((a, b) => a + b.observed, 1e-20);
  const fresh = bands.reduce((a, b) => a + Math.max(0, b.observed - 1.6 * b.before), 0) / heardPower;
  const tune: Tune = { levelSd: opts.levelSd ?? CHORD_TUNING.levelSd, priorAbsent: opts.priorAbsent ?? CHORD_TUNING.priorAbsent };
  const fit = weighHypotheses(bands, templates.length, seconds, shiftCost, tune);
  const { extras, unexplained } = findExtras(spec, templates, lobe, played.map(({ s, f }) => fretMidi(s, f)));

  const strings = played.map(({ s, f }, i): StringReading => {
    const absent = fit.absent[i];
    const relativeDb = fit.relative[i];
    let state: StringState;
    if (absent > CHORD_TUNING.deadAbove) state = 'dead';
    else if (absent > CHORD_TUNING.uncertainAbove) state = 'uncertain';
    else if (relativeDb < CHORD_TUNING.weakDb - 1.5) state = 'weak';
    else if (relativeDb < CHORD_TUNING.weakDb + 1.5) state = fit.sd[i] < 2.5 ? 'weak' : 'uncertain';
    else state = 'ringing';
    return { string: s, fret: f, midi: fretMidi(s, f), state, absent, relativeDb, confidence: Math.abs(absent - 0.5) * 2, gainDb: fit.gain[i] };
  });
  // If most of what we hear isn't this chord, judging its strings would be guesswork.
  const different = unexplained > 0.55 && strings.filter((x) => x.state === 'ringing').length < strings.length / 2;
  if (different) return { ...blank('different', levelDb), extras, unexplained, fresh };
  return { status: 'heard', strings, extras, unexplained, windowSeconds: seconds, levelDb, fresh };
}

/** Small tuning error of one note, found from where its partials actually peak. */
export function findOffset(spec: Spectrum, partials: readonly PartialTemplate[], lobe: number, priorSd: number): number {
  const top = Math.max(...partials.map((p) => p.db));
  const use = partials.filter((p) => p.h <= 10 && p.db > top - 30);
  let best = 0;
  let bestScore = -Infinity;
  for (let c = -36; c <= 36; c += 1) {
    const k = Math.pow(2, c / 1200);
    let score = 0;
    for (const p of use) {
      const f = p.hz * k;
      const here = bandPower(spec, f - lobe * 0.35, f + lobe * 0.35);
      const around = bandPower(spec, f - lobe * 3, f + lobe * 3) + 1e-16;
      score += (here / around) * Math.min(1, Math.sqrt(fromDb(p.db - top)) * 2.5 + 0.2) * Math.min(1.6, 0.6 + p.h * 0.2);
    }
    score -= 0.5 * (c / priorSd) ** 2 * 0.16;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** Cumulative energy of the Hann main lobe, offset measured in units of 1 / window length. */
const LOBE_STEP = 0.02;
const LOBE_REACH = 5;
const lobeCdf = (() => {
  const n = Math.round((2 * LOBE_REACH) / LOBE_STEP) + 1;
  const t = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += lobePower(i * LOBE_STEP - LOBE_REACH);
    t[i] = sum;
  }
  return t.map((v) => v / sum);
})();

function lobePower(x: number): number {
  if (Math.abs(x) < 1e-6) return 1;
  if (Math.abs(Math.abs(x) - 1) < 1e-6) return 0.25;
  const v = Math.sin(Math.PI * x) / (Math.PI * x) / (1 - x * x);
  return v * v;
}

function lobeFraction(from: number, to: number): number {
  const at = (x: number): number => lobeCdf[Math.max(0, Math.min(lobeCdf.length - 1, Math.round((x + LOBE_REACH) / LOBE_STEP)))];
  return at(to) - at(from);
}

function buildBands(spec: Spectrum, templates: PartialTemplate[][], lobe: number): Band[] {
  const all = templates.flatMap((t, s) => t.map((p) => ({ s, p }))).sort((a, b) => a.p.hz - b.p.hz);
  const seconds = spec.seconds;
  const split = CHORD_TUNING.splitBins / seconds;
  const half = (hz: number): number => lobe * 0.8 + hz * 0.0012;
  const bands: Band[] = [];
  let i = 0;
  while (i < all.length) {
    // A cluster: partials whose main lobes touch.
    let j = i + 1;
    while (j < all.length && all[j].p.hz - all[j - 1].p.hz < half(all[j].p.hz) + half(all[j - 1].p.hz)) j++;
    const cluster = all.slice(i, j);
    const edges = [cluster[0].p.hz - half(cluster[0].p.hz)];
    let anchor = cluster[0].p.hz;
    for (let k = 1; k < cluster.length; k++) {
      if (cluster[k].p.hz - cluster[k - 1].p.hz >= split || cluster[k].p.hz - anchor >= split * 1.6) {
        edges.push((cluster[k].p.hz + cluster[k - 1].p.hz) / 2);
        anchor = cluster[k].p.hz;
      }
    }
    const lastHz = cluster[cluster.length - 1].p.hz;
    edges.push(lastHz + half(lastHz));
    for (let e = 0; e + 1 < edges.length; e++) {
      const lo = edges[e];
      const hi = edges[e + 1];
      const members: Member[] = [];
      for (const { s, p } of cluster) {
        const a = (lo - p.hz) * seconds;
        const b = (hi - p.hz) * seconds;
        const frac = lobeFraction(a, b);
        if (frac < 1e-4) continue;
        const cent = p.hz * CHORD_TUNING.partialCentsSd * 5.78e-4 * seconds;
        const slip = (Math.abs(lobePower(b) - lobePower(a)) * cent) / (1.5 * frac);
        members.push({ s, p, frac, fracSd: Math.min(9, 4.34 * slip) });
      }
      bands.push({ lo, hi, observed: 0, noise: 0, before: 0, members });
    }
    i = j;
  }
  let loudest = 0;
  for (const b of bands) {
    b.observed = bandPower(spec, b.lo, b.hi);
    loudest = Math.max(loudest, b.observed);
  }
  const covered = new Uint8Array(spec.power.length);
  for (const b of bands) {
    const k0 = Math.max(0, Math.floor((b.lo - lobe) / spec.binHz));
    const k1 = Math.min(covered.length - 1, Math.ceil((b.hi + lobe) / spec.binHz));
    covered.fill(1, k0, k1 + 1);
  }
  for (const b of bands) {
    const c = (b.lo + b.hi) / 2;
    const reach = Math.max(45, c * 0.09);
    const vals: number[] = [];
    for (let k = Math.max(1, Math.floor((c - reach) / spec.binHz)); k < (c + reach) / spec.binHz && k < covered.length; k++) {
      if (!covered[k]) vals.push(spec.power[k]);
    }
    vals.sort((x, y) => x - y);
    const p30 = vals.length > 8 ? vals[Math.floor(vals.length * 0.3)] / 0.357 : 0;
    const widthPower = (p30 * (b.hi - b.lo) * spec.seconds) / 1.5;
    b.noise = Math.max(widthPower, loudest * UNMODELLED, 1e-14);
  }
  // Drop bands where even a full-strength string would be buried in noise.
  return bands.filter((b) => b.hi < spec.binHz * spec.power.length);
}

/** Ringing notes lose about this much per second on average. */
const RING_LOSS_DB_PER_SECOND = 9;
/** How far off that guess can be: a string may be re-picked, damped, or simply wobble. */
const BACKGROUND_SD = 4.5;

function addBackground(bands: Band[], samples: Float32Array, onset: number, sampleRate: number, seconds: number, centre: number): void {
  const length = Math.round(seconds * sampleRate);
  const end = onset - Math.round(0.004 * sampleRate);
  if (length < 0.05 * sampleRate || end < length * 0.5) return;
  const spec = powerSpectrum(samples, end - length, length, sampleRate, length * 5);
  const loss = fromDb(-RING_LOSS_DB_PER_SECOND * (centre + seconds / 2));
  for (const b of bands) b.before = bandPower(spec, b.lo, b.hi) * loss;
}

interface Tune {
  levelSd: number;
  priorAbsent: number;
}

interface Fit {
  gain: number[];
  absent: number[];
  relative: number[];
  sd: number[];
}

function weighHypotheses(bands: Band[], n: number, seconds: number, shiftCost: readonly number[], tune: Tune): Fit {
  const count = 1 << n;
  const costs = new Float64Array(count);
  const levels: Float64Array[] = [];
  const sds: Float64Array[] = [];
  const mus = new Float64Array(count);
  const obs = bands.map((b) => toDb(b.observed + b.noise * 0.05));
  // Rough starting level: how much louder or softer than the profile this strum is.
  let m0 = 0;
  let w0 = 0;
  bands.forEach((b, i) => {
    const pred = b.members.reduce((a, m) => a + m.frac * fromDb(m.p.db), 0) + 1e-20;
    const fresh = b.observed - b.before;
    if (fresh > b.noise * 10) {
      const w = Math.sqrt(fresh);
      m0 += w * (obs[i] - toDb(pred));
      w0 += w;
    }
  });
  const guess = w0 > 0 ? m0 / w0 : 0;
  for (let mask = 0; mask < count; mask++) {
    const r = fitLevels(bands, obs, n, mask, guess, seconds, tune);
    costs[mask] = r.cost;
    for (let s = 0; s < n; s++) if (!(mask & (1 << s))) costs[mask] += shiftCost[s];
    levels.push(r.x);
    sds.push(r.sd);
    mus[mask] = r.mu;
  }
  let min = Infinity;
  for (const c of costs) min = Math.min(min, c);
  let z = 0;
  const absent = new Array<number>(n).fill(0);
  const relative = new Array<number>(n).fill(0);
  const present = new Array<number>(n).fill(0);
  const sd = new Array<number>(n).fill(0);
  const gain = new Array<number>(n).fill(0);
  for (let mask = 0; mask < count; mask++) {
    const p = Math.exp(-(costs[mask] - min));
    z += p;
    for (let s = 0; s < n; s++) {
      if (mask & (1 << s)) absent[s] += p;
      else {
        present[s] += p;
        relative[s] += p * (levels[mask][s] - mus[mask]);
        gain[s] += p * levels[mask][s];
        sd[s] += p * sds[mask][s];
      }
    }
  }
  for (let s = 0; s < n; s++) {
    absent[s] /= z;
    relative[s] = present[s] > 1e-9 ? relative[s] / present[s] : ABSENT_DB;
    sd[s] = present[s] > 1e-9 ? sd[s] / present[s] : 99;
    gain[s] = present[s] > 1e-9 ? gain[s] / present[s] : ABSENT_DB;
  }
  return { absent, relative, sd, gain };
}

/** Best string levels for one combination of absent strings (iteratively reweighted least squares, dB). */
function fitLevels(
  bands: Band[],
  obs: number[],
  n: number,
  absentMask: number,
  guess: number,
  seconds: number,
  tune: Tune,
): { cost: number; x: Float64Array; mu: number; sd: Float64Array } {
  const x = new Float64Array(n).fill(guess);
  let mu = guess;
  const alive: number[] = [];
  for (let s = 0; s < n; s++) if (!(absentMask & (1 << s))) alive.push(s);
  const share = new Float64Array(n);
  const NU = 5;
  let cost = 0;
  const A = new Float64Array(n * n);
  const g = new Float64Array(n);
  const sd = new Float64Array(n).fill(99);
  const iterations = 9;
  for (let it = 0; it <= iterations; it++) {
    for (let s = 0; s < n; s++) if (absentMask & (1 << s)) x[s] = mu + ABSENT_DB;
    A.fill(0);
    g.fill(0);
    cost = 0;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      const base = b.noise + b.before;
      let pred = base;
      share.fill(0);
      let varSum = b.noise * b.noise * 9 + b.before * b.before * BACKGROUND_SD * BACKGROUND_SD;
      let sumSq = 0;
      for (const m of b.members) {
        const v = m.frac * fromDb(m.p.db + x[m.s]);
        pred += v;
        share[m.s] += v;
        varSum += v * v * (m.p.sd * m.p.sd + m.fracSd * m.fracSd);
        sumSq += v * v;
      }
      const tone = pred - base;
      // Two strings on one frequency add with unknown phase, unless they beat fast enough to average out.
      const spread = b.members.length > 1 ? b.members[b.members.length - 1].p.hz - b.members[0].p.hz : 0;
      const average = 1 / (1 + (spread * seconds) ** 2);
      const cross = (b.members.length > 1 ? 2 * Math.max(0, tone * tone - sumSq) * average * 0.5 : 0) + b.before * tone * 0.5;
      const sigma2 = (varSum + 18.9 * cross) / (pred * pred) + 1;
      const r = obs[i] - toDb(pred);
      const q = (r * r) / sigma2;
      cost += CHORD_TUNING.evidence * (0.5 * (NU + 1) * Math.log(1 + q / NU) + 0.5 * Math.log(sigma2));
      const w = (CHORD_TUNING.evidence * (NU + 1)) / (NU + q) / sigma2;
      for (const s of alive) {
        const ds = share[s] / pred;
        if (ds < 1e-4) continue;
        g[s] += w * ds * r;
        for (const t of alive) A[s * n + t] += w * ds * (share[t] / pred);
      }
    }
    // Prior: strings of one strum are roughly equally loud; the common level is free.
    if (alive.length > 0) {
      mu = alive.reduce((a, s) => a + x[s], 0) / alive.length;
      for (const s of alive) {
        const d = x[s] - mu;
        cost += (0.5 * d * d) / (tune.levelSd * tune.levelSd) + (d < -14 ? 0.05 * (d + 14) ** 2 : 0);
        A[s * n + s] += 1 / (tune.levelSd * tune.levelSd) + 1e-6;
        g[s] -= d / (tune.levelSd * tune.levelSd);
      }
    }
    const absentCount = n - alive.length;
    cost += absentCount * -Math.log(tune.priorAbsent) + alive.length * -Math.log(1 - tune.priorAbsent);
    if (it === iterations) {
      for (const s of alive) sd[s] = 1 / Math.sqrt(A[s * n + s]);
      // Laplace evidence: a present string brings a free level, and must earn it. Without this term
      // the richer explanation (everything rings) always wins ties.
      cost += alive.length * Math.log(tune.levelSd) + 0.5 * logDet(A, n, alive);
      break;
    }
    solveInto(A, g, n, alive);
    for (const s of alive) x[s] += Math.max(-8, Math.min(8, g[s]));
  }
  return { cost, x, mu, sd };
}

function logDet(A: Float64Array, n: number, idx: number[]): number {
  const m = idx.length;
  const M = idx.map((i) => idx.map((j) => A[i * n + j]));
  let sum = 0;
  for (let c = 0; c < m; c++) {
    const d = Math.max(M[c][c], 1e-9);
    sum += Math.log(d);
    for (let r = c + 1; r < m; r++) {
      const k = M[r][c] / d;
      for (let j = c; j < m; j++) M[r][j] -= k * M[c][j];
    }
  }
  return sum;
}

/** Solve A d = g on the given indices, leaving the answer in g. Plain Gaussian elimination. */
function solveInto(A: Float64Array, g: Float64Array, n: number, idx: number[]): void {
  const m = idx.length;
  const M = idx.map((i) => idx.map((j) => A[i * n + j]));
  const v = idx.map((i) => g[i]);
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    [v[c], v[p]] = [v[p], v[c]];
    const d = M[c][c] || 1e-9;
    for (let r = c + 1; r < m; r++) {
      const k = M[r][c] / d;
      if (k === 0) continue;
      for (let j = c; j < m; j++) M[r][j] -= k * M[c][j];
      v[r] -= k * v[c];
    }
  }
  for (let c = m - 1; c >= 0; c--) {
    let sum = v[c];
    for (let j = c + 1; j < m; j++) sum -= M[c][j] * v[j];
    v[c] = sum / (M[c][c] || 1e-9);
  }
  idx.forEach((i, k) => (g[i] = v[k]));
}

/** Loud pitches the chord doesn't contain, e.g. an open string that should have been skipped. */
function findExtras(
  spec: Spectrum,
  templates: PartialTemplate[][],
  lobe: number,
  expected: number[],
): { extras: ExtraNote[]; unexplained: number } {
  const maxBin = Math.min(spec.power.length - 2, Math.floor(1600 / spec.binHz));
  const minBin = Math.ceil(72 / spec.binHz);
  const known = templates.flat().map((p) => p.hz);
  const peaks: { hz: number; power: number; explained: boolean }[] = [];
  const reach = Math.max(1, Math.round((lobe * 0.9) / spec.binHz));
  for (let k = minBin; k < maxBin; k++) {
    const v = spec.power[k];
    let isPeak = v > 1e-13;
    for (let d = 1; d <= reach && isPeak; d++) if (spec.power[k - d] > v || spec.power[k + d] >= v) isPeak = false;
    if (!isPeak) continue;
    const hz = k * spec.binHz;
    const explained = known.some((f) => Math.abs(f - hz) < lobe * 1.3 + f * 0.009);
    peaks.push({ hz, power: v, explained });
  }
  if (peaks.length === 0) return { extras: [], unexplained: 0 };
  const loudest = Math.max(...peaks.map((p) => p.power));
  const strong = peaks.filter((p) => p.power > loudest * 1e-3);
  const total = strong.reduce((a, p) => a + p.power, 0);
  let rest = strong.filter((p) => !p.explained);
  const unexplained = rest.reduce((a, p) => a + p.power, 0) / total;
  const extras: ExtraNote[] = [];
  for (let round = 0; round < 2 && rest.length > 0; round++) {
    let best = { midi: 0, score: 0, own: [] as typeof rest };
    for (let midi = 40; midi <= 76; midi++) {
      if (expected.includes(midi)) continue;
      const f0 = midiToHz(midi);
      const own = rest.filter((p) => {
        const h = Math.round(p.hz / f0);
        return h >= 1 && h <= 6 && Math.abs(1200 * Math.log2(p.hz / (h * f0))) < 28 + 1200 * Math.log2(1 + (lobe * 0.5) / p.hz);
      });
      const hasRoot = own.some((p) => Math.round(p.hz / f0) <= 2);
      if (!hasRoot) continue;
      const score = own.reduce((a, p) => a + Math.sqrt(p.power) / Math.sqrt(Math.round(p.hz / f0)), 0);
      if (score > best.score * 1.02) best = { midi, score, own };
    }
    if (best.score === 0) break;
    const level = toDb(Math.max(...best.own.map((p) => p.power)) / loudest);
    if (level > -16) extras.push({ midi: best.midi, name: noteName(best.midi), levelDb: level });
    rest = rest.filter((p) => !best.own.includes(p));
  }
  return { extras, unexplained };
}
