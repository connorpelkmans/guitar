/**
 * Simulated electric guitar (SYNTHETIC audio, never a stand-in for a real recording).
 *
 * Modal synthesis: each string is a sum of slightly inharmonic partials. Pluck position and pickup
 * position each comb-filter the partials, higher partials die faster, and every pluck is a bit
 * different. All parameters come from published string dimensions plus random spread, so two
 * seeds sound like two different guitars and two players.
 */
import { Rng } from '../rng';
import { STRINGS, midiToHz } from '../music';

export const SCALE_LENGTH_M = 0.648;
const TWO_PI = Math.PI * 2;
const CONTROL_BLOCK = 64;

export interface SimString {
  /** Inharmonicity coefficient of the open string. */
  inharmonicity: number;
  /** Seconds for the open fundamental to fall 60 dB. */
  t60: number;
  /** Output level relative to the other strings. */
  gainDb: number;
  tuneCents: number;
}

export interface SimGuitar {
  seed: number;
  strings: SimString[];
  /** Pickup distance from the bridge, metres. */
  pickupM: number;
  toneHz: number;
  toneQ: number;
  /** Frequency where decay time has halved. */
  dampingHz: number;
  humHz: 50 | 60;
  humDb: number;
  hissDb: number;
  /** Overall output gain. */
  gainDb: number;
}

export type StringCondition = 'ringing' | 'weak' | 'dead';
export type Articulation = 'pluck' | 'hammer' | 'pull' | 'slide';

export interface SimNote {
  time: number;
  string: number;
  fret: number;
  /** Relative loudness of this pluck in dB, 0 = normal. */
  velocityDb?: number;
  /** Seconds until the string is stopped. Leave out to let it ring. */
  duration?: number;
  condition?: StringCondition;
  attack?: 'pick' | 'finger';
  /** Semitones this string is tuned away from standard. */
  tuned?: number;
  /** Distance from bridge in metres. */
  pluckM?: number;
  detuneCents?: number;
  palmMute?: boolean;
  articulation?: Articulation;
  /** Seconds a slide takes to arrive. */
  slideSeconds?: number;
  bend?: { semitones: number; startSeconds: number; reachSeconds: number; releaseSeconds?: number };
  vibrato?: { cents: number; hz: number; startSeconds: number };
}

/** Inharmonicity of a .010-.046 electric set, from string gauge, tension and steel stiffness. */
const TYPICAL_B = [1.0e-4, 4.4e-5, 3.6e-5, 1.05e-4, 4.0e-5, 1.4e-5];
const TYPICAL_T60 = [9, 8, 7, 5.5, 5, 4.2];

export function makeGuitar(seed: number): SimGuitar {
  const rng = new Rng(seed * 7919 + 17);
  return {
    seed,
    strings: STRINGS.map((_, i) => ({
      inharmonicity: TYPICAL_B[i] * Math.exp(rng.gauss(0, 0.25)),
      t60: TYPICAL_T60[i] * Math.exp(rng.gauss(0, 0.2)),
      gainDb: rng.gauss(0, 2.2),
      tuneCents: rng.gauss(0, 2.5),
    })),
    pickupM: rng.pick([rng.range(0.035, 0.055), rng.range(0.085, 0.11), rng.range(0.14, 0.17)]),
    toneHz: rng.range(2200, 4800),
    toneQ: rng.range(0.6, 1.8),
    dampingHz: rng.range(900, 1800),
    humHz: rng.pick([50, 60]),
    humDb: rng.range(-82, -62),
    hissDb: rng.range(-88, -70),
    gainDb: rng.range(-9, 3),
  };
}

interface Partial {
  re: number;
  im: number;
  /** Amplitude decay per second (nepers). */
  sigma: number;
  /** Ratio to the string's nominal fundamental, inharmonicity included. */
  ratio: number;
  h: number;
  /** Constant frequency offset in Hz (second polarisation). */
  offsetHz: number;
}

function toneGain(g: SimGuitar, f: number): number {
  const x = f / g.toneHz;
  const a = 1 - x * x;
  const b = x / g.toneQ;
  return 1 / Math.sqrt(a * a + b * b);
}

function combGain(h: number, positionM: number, fret: number): number {
  const len = SCALE_LENGTH_M * Math.pow(2, -fret / 12);
  const s = Math.sin((Math.PI * h * positionM) / len);
  // A real pickup and a real pick have width, so nulls are never perfect.
  return Math.sqrt(s * s + 0.008);
}

interface PluckSpec {
  fret: number;
  pluckM: number;
  velocityDb: number;
  /** Cut-off of the excitation: soft fingers are darker than a hard pick. */
  brightHz: number;
}

function partialAmplitude(g: SimGuitar, string: number, h: number, f: number, p: PluckSpec): number {
  const excitation = combGain(h, p.pluckM, p.fret) / h;
  const pickup = combGain(h, g.pickupM, p.fret);
  const bright = 1 / (1 + (f / p.brightHz) * (f / p.brightHz));
  const level = Math.pow(10, (g.strings[string].gainDb + p.velocityDb) / 20);
  // Wound strings have more moving mass near the pickup, plain strings less; the 0.5 power keeps
  // low and high strings about equally loud, as pickup pole pieces are set to do.
  const balance = Math.sqrt(midiToHz(STRINGS[string].midi) / 196) * 0.5 + 0.5;
  return 0.42 * excitation * pickup * toneGain(g, f) * bright * level * balance;
}

function sigmaFor(g: SimGuitar, string: number, fret: number, f: number, note: SimNote, muteT60: number): number {
  if (note.condition === 'dead') return 6.91 / (muteT60 / (1 + f / 900));
  if (note.palmMute) return 6.91 / (muteT60 / (1 + Math.pow(f / 420, 1.1)));
  const s = g.strings[string];
  const t60 = (s.t60 * Math.pow(2, -fret / 24)) / (1 + Math.pow(f / g.dampingHz, 1.4));
  return 6.91 / t60;
}

interface Voice {
  notes: SimNote[];
  endTime: number;
}

function groupVoices(notes: readonly SimNote[], totalSeconds: number): { string: number; voice: Voice }[] {
  const out: { string: number; voice: Voice }[] = [];
  for (let s = 0; s < 6; s++) {
    const own = notes.filter((n) => n.string === s).sort((a, b) => a.time - b.time);
    let current: Voice | null = null;
    for (const n of own) {
      const legato = n.articulation && n.articulation !== 'pluck';
      if (current && legato) {
        current.notes.push(n);
      } else {
        if (current) current.endTime = n.time;
        current = { notes: [n], endTime: totalSeconds };
        out.push({ string: s, voice: current });
      }
    }
  }
  return out;
}

/** Semitones above the open string at time t, following slides, hammer-ons, bends and vibrato. */
function pitchCurve(voice: Voice, detune: number[], t: number): number {
  let i = 0;
  while (i + 1 < voice.notes.length && voice.notes[i + 1].time <= t) i++;
  const n = voice.notes[i];
  const local = t - n.time;
  let semis = n.fret + detune[i] / 100;
  if (i > 0 && n.articulation === 'slide') {
    const from = voice.notes[i - 1].fret;
    const dur = n.slideSeconds ?? 0.12;
    const x = Math.min(1, local / dur);
    // Frets make a slide a staircase; the finger rounds the steps off a little.
    const raw = from + (n.fret - from) * x;
    const stepped = Math.round(raw);
    semis = x >= 1 ? semis : 0.75 * stepped + 0.25 * raw;
  } else if (i > 0) {
    const x = Math.min(1, local / 0.004);
    semis = voice.notes[i - 1].fret + (semis - voice.notes[i - 1].fret) * x;
  }
  if (n.bend) {
    const b = n.bend;
    const up = Math.max(0, Math.min(1, (local - b.startSeconds) / Math.max(b.reachSeconds, 0.01)));
    let amount = 0.5 - 0.5 * Math.cos(Math.PI * up);
    if (b.releaseSeconds !== undefined) {
      const down = Math.max(0, Math.min(1, (local - b.releaseSeconds) / Math.max(b.reachSeconds, 0.01)));
      amount *= 0.5 + 0.5 * Math.cos(Math.PI * down);
    }
    semis += b.semitones * amount;
  }
  if (n.vibrato && local > n.vibrato.startSeconds) {
    const v = n.vibrato;
    const fade = Math.min(1, (local - v.startSeconds) / 0.15);
    // Finger vibrato only ever pushes the pitch up from the fretted note.
    semis += ((v.cents / 100) * fade * (1 - Math.cos(TWO_PI * v.hz * (local - v.startSeconds)))) / 2;
  }
  return semis;
}

function isStatic(voice: Voice): boolean {
  return voice.notes.length === 1 && !voice.notes[0].bend && !voice.notes[0].vibrato;
}

/** Decaying band-limited noise: the click of a pick, or the thump of a muted string. */
function addNoiseBurst(
  out: Float32Array,
  sampleRate: number,
  time: number,
  amp: number,
  decaySeconds: number,
  centreHz: number,
  rng: Rng,
): void {
  const start = Math.round(time * sampleRate);
  const n = Math.min(out.length - start, Math.round(decaySeconds * 7 * sampleRate));
  const k = Math.min(0.95, (TWO_PI * centreHz) / sampleRate);
  let lp = 0;
  let lp2 = 0;
  const d = Math.exp(-1 / (decaySeconds * sampleRate));
  let env = amp;
  for (let i = 0; i < n; i++) {
    const w = rng.next() * 2 - 1;
    lp += k * (w - lp);
    lp2 += k * 0.25 * (lp - lp2);
    const rise = Math.min(1, i / (0.0008 * sampleRate));
    if (start + i >= 0) out[start + i] += (lp - lp2) * env * rise;
    env *= d;
  }
}

function renderVoice(
  out: Float32Array,
  sampleRate: number,
  g: SimGuitar,
  string: number,
  voice: Voice,
  rng: Rng,
): void {
  const s = g.strings[string];
  const first = voice.notes[0];
  const openHz = midiToHz(STRINGS[string].midi + (first.tuned ?? 0)) * Math.pow(2, s.tuneCents / 1200);
  const finger = first.attack === 'finger';
  // Pressing a string on a fret pulls it a touch sharp, more for some presses than others.
  const detune = voice.notes.map((n) => (n.detuneCents ?? 0) + (n.fret > 0 ? rng.gauss(1.5, 2) : rng.gauss(0, 0.5)));

  const condition = first.condition ?? 'ringing';
  const basePluck = first.pluckM ?? (finger ? 0.17 : 0.12);
  const spec: PluckSpec = {
    fret: first.fret,
    pluckM: Math.max(0.03, basePluck + rng.gauss(0, 0.012)),
    velocityDb: (first.velocityDb ?? 0) + (condition === 'dead' ? rng.range(-9, -3) : 0) - (first.palmMute ? 2 : 0),
    brightHz: (finger ? 1700 : 4200) * Math.exp(rng.gauss(0, 0.15)) * Math.pow(10, (first.velocityDb ?? 0) / 60),
  };
  const muteT60 = condition === 'dead' ? rng.range(0.035, 0.11) : rng.range(0.22, 0.5);
  if (first.palmMute) spec.brightHz *= 0.45;

  const maxF = Math.min(sampleRate * 0.45, 7500);
  const partials: Partial[] = [];
  let top = 0;
  const b0 = s.inharmonicity;
  for (let h = 1; h <= 60; h++) {
    const bf = b0 * Math.pow(2, first.fret / 6);
    const ratio = h * Math.sqrt(1 + bf * h * h);
    const f = openHz * Math.pow(2, first.fret / 12) * ratio;
    if (f > maxF) break;
    const a = partialAmplitude(g, string, h, f, spec) * Math.exp(rng.gauss(0, 0.09));
    top = Math.max(top, a);
    if (a < top * 2e-4) continue;
    // The string starts displaced and at rest: every partial begins as a sine or its inverse.
    const phase = (rng.next() < 0.5 ? 0 : Math.PI) + rng.gauss(0, 0.35);
    const sigma = sigmaFor(g, string, first.fret, f, first, muteT60);
    partials.push({ re: a * Math.cos(phase), im: a * Math.sin(phase), sigma, ratio, h, offsetHz: 0 });
    if (h <= 8 && condition !== 'dead') {
      // Second polarisation: slightly different pitch and decay, which makes real notes "breathe".
      const a2 = a * rng.range(0.08, 0.35);
      const p2 = rng.range(0, TWO_PI);
      partials.push({
        re: a2 * Math.cos(p2),
        im: a2 * Math.sin(p2),
        sigma: sigma * rng.range(0.6, 1.6),
        ratio,
        h,
        offsetHz: rng.gauss(0, 0.25),
      });
    }
  }

  const startSample = Math.round(first.time * sampleRate);
  const endSample = Math.min(out.length, Math.round(voice.endTime * sampleRate) + Math.round(0.004 * sampleRate));
  const attackSamples = (finger ? 0.0035 : 0.0012) * sampleRate;
  const isSimple = isStatic(voice);

  let noteIdx = 0;
  let note = first;
  let stopAt = first.duration !== undefined ? first.time + first.duration : Infinity;
  if (first.duration !== undefined && voice.notes.length > 1) stopAt = Math.max(stopAt, voice.notes[1].time);

  for (let blockStart = startSample; blockStart < endSample; blockStart += CONTROL_BLOCK) {
    const t = blockStart / sampleRate;
    while (noteIdx + 1 < voice.notes.length && voice.notes[noteIdx + 1].time <= t) {
      noteIdx++;
      const prev = note;
      note = voice.notes[noteIdx];
      stopAt = note.duration !== undefined ? note.time + note.duration : Infinity;
      if (noteIdx + 1 < voice.notes.length) stopAt = Math.max(stopAt, voice.notes[noteIdx + 1].time);
      reExcite(partials, g, string, prev, note, openHz, rng);
      if (note.articulation === 'hammer') {
        addNoiseBurst(out, sampleRate, t, 0.018 * Math.pow(10, (note.velocityDb ?? 0) / 20), 0.004, 900, rng);
      } else if (note.articulation === 'pull') {
        addNoiseBurst(out, sampleRate, t, 0.012 * Math.pow(10, (note.velocityDb ?? 0) / 20), 0.003, 1500, rng);
      }
    }
    const f0 = openHz * Math.pow(2, (isSimple ? first.fret + detune[0] / 100 : pitchCurve(voice, detune, t)) / 12);
    const stopping = t >= stopAt;
    // Stopping releases or touches the string; the last few ms are cut by the next pluck.
    const isLastBlocks = voice.endTime < out.length / sampleRate && t > voice.endTime - 0.004;
    const extra = stopping ? 6.91 / 0.07 : 0;
    const cut = isLastBlocks ? 6.91 / 0.006 : 0;
    const n = Math.min(CONTROL_BLOCK, endSample - blockStart);
    let energy = 0;
    for (const p of partials) {
      const w = (TWO_PI * (f0 * p.ratio + p.offsetHz)) / sampleRate;
      const d = Math.exp(-(p.sigma + extra + cut) / sampleRate);
      const c = Math.cos(w) * d;
      const sn = Math.sin(w) * d;
      let { re, im } = p;
      for (let i = 0; i < n; i++) {
        const age = blockStart + i - startSample;
        const ramp = age < attackSamples ? age / attackSamples : 1;
        const o = blockStart + i;
        if (o >= 0) out[o] += im * ramp;
        const nr = re * c - im * sn;
        im = re * sn + im * c;
        re = nr;
      }
      p.re = re;
      p.im = im;
      energy += re * re + im * im;
    }
    if (energy < 1e-13 && noteIdx === voice.notes.length - 1) break;
  }

  const level = Math.pow(10, (s.gainDb + spec.velocityDb) / 20);
  if (condition === 'dead') {
    addNoiseBurst(out, sampleRate, first.time, 0.16 * level, 0.012, rng.range(250, 600), rng);
  }
  addNoiseBurst(
    out,
    sampleRate,
    first.time,
    (finger ? 0.02 : 0.07) * level,
    finger ? 0.004 : 0.0025,
    finger ? 1200 : 4000,
    rng,
  );
}

/** Move a sounding string to its next fret: keep some of the old energy, add a soft new excitation. */
function reExcite(
  partials: Partial[],
  g: SimGuitar,
  string: number,
  prev: SimNote,
  note: SimNote,
  openHz: number,
  rng: Rng,
): void {
  const kind = note.articulation;
  const keep = kind === 'slide' ? rng.range(0.75, 0.92) : rng.range(0.5, 0.75);
  const addDb = (kind === 'hammer' ? rng.range(-13, -8) : kind === 'pull' ? rng.range(-11, -6) : -60) + (note.velocityDb ?? 0);
  const spec: PluckSpec = {
    fret: note.fret,
    pluckM: kind === 'hammer' ? 0.3 : 0.25,
    velocityDb: addDb,
    brightHz: kind === 'hammer' ? 900 : 1500,
  };
  for (const p of partials) {
    const f = openHz * Math.pow(2, note.fret / 12) * p.ratio;
    p.sigma = sigmaFor(g, string, note.fret, f, note, 0.35);
    const pickupShift = combGain(p.h, g.pickupM, note.fret) / combGain(p.h, g.pickupM, prev.fret);
    const k = keep * Math.min(1.6, Math.max(0.6, pickupShift));
    p.re *= k;
    p.im *= k;
    if (p.offsetHz === 0 && addDb > -50) {
      const a = partialAmplitude(g, string, p.h, f, spec);
      const phase = rng.range(0, TWO_PI);
      p.re += a * Math.cos(phase);
      p.im += a * Math.sin(phase);
    }
  }
}

export interface RenderOptions {
  sampleRate: number;
  seconds: number;
  seed: number;
  /** Add hiss and mains hum. Default true. */
  noise?: boolean;
}

export function renderGuitar(guitar: SimGuitar, notes: readonly SimNote[], opts: RenderOptions): Float32Array {
  const out = new Float32Array(Math.ceil(opts.seconds * opts.sampleRate));
  const rng = new Rng(opts.seed * 104729 + guitar.seed);
  for (const { string, voice } of groupVoices(notes, opts.seconds)) {
    renderVoice(out, opts.sampleRate, guitar, string, voice, rng.fork(string));
  }
  const gain = Math.pow(10, guitar.gainDb / 20);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  if (opts.noise !== false) addNoiseBed(out, guitar, opts.sampleRate, rng);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

export function addNoiseBed(out: Float32Array, guitar: SimGuitar, sampleRate: number, rng: Rng): void {
  const hiss = Math.pow(10, guitar.hissDb / 20) * Math.sqrt(3);
  const hum = Math.pow(10, guitar.humDb / 20) * Math.SQRT2;
  const phases = [1, 2, 3, 4, 5, 6].map(() => rng.range(0, TWO_PI));
  const weights = [1, 0.5, 0.6, 0.2, 0.3, 0.1];
  for (let i = 0; i < out.length; i++) {
    let v = (rng.next() * 2 - 1) * hiss;
    const t = (TWO_PI * guitar.humHz * i) / sampleRate;
    for (let k = 0; k < 6; k++) v += hum * weights[k] * Math.sin((k + 1) * t + phases[k]);
    out[i] += v;
  }
}
