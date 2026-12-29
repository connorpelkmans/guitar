/**
 * Follows a player through notes we expect. For each one it answers: was it there, when, and how was
 * it played?
 *
 * Earlier notes may still ring, so a note only counts when the attack ADDED energy at its pitch. The
 * judge never says which string or finger made a sound; it says whether the expected pitch arrived.
 */
import { analyzeChord } from './chord';
import { median, powerSpectrum, toDb } from './fft';
import { fretMidi, hzToMidi, midiToHz } from './music';
import type { NoteEvent } from './notes';
import { bandPower, genericProfile, noteTemplate, type GuitarProfile } from './profile';
import type { RingBuffer } from './ring';
import {
  GENERIC_PALM, measureBend, measureLegato, measureMuting, measureVibrato, muteAmount, palmMuteVerdict, type TechniqueVerdict,
} from './technique';

export interface ExpectedNote {
  id: number;
  /** Seconds on the audio clock at which the note should reach the input, timing offset included. */
  time: number;
  duration: number;
  /** 0 = low E. */
  string: number;
  fret: number;
  how: 'pluck' | 'hammer' | 'pull' | 'slide';
  fromFret: number | null;
  palmMute: boolean;
  dead: boolean;
  bend: number | null;
  vibrato: boolean;
}

export type NoteVerdict = 'hit' | 'early' | 'late' | 'wrong' | 'miss' | 'uncertain';

export interface JudgedNote {
  id: number;
  verdict: NoteVerdict;
  /** Seconds after (+) or before (-) the expected moment. Null when nothing was heard or nobody asked. */
  offset: number | null;
  /** What was heard instead, or the pitch itself. */
  midi: number | null;
  /** Loudness against the calibration plucks, dB. */
  gainDb: number | null;
}

export type TechniqueName = 'palm-mute' | 'dead-note' | 'hammer-on' | 'pull-off' | 'slide' | 'bend' | 'vibrato';

export interface TechniqueReading {
  name: TechniqueName;
  verdict: TechniqueVerdict;
  /** Bend: cents from the target. Vibrato: depth in cents. Palm mute: 0 open .. 1 muted. */
  value: number | null;
  instead?: 'picked' | 'jumped' | 'slid';
}

export interface NoteDetail {
  id: number;
  techniques: TechniqueReading[];
  /** Share of its length the note kept ringing, 0..1. Null when it can't be told. */
  held: number | null;
}

export type JudgeEvent =
  | { type: 'judged'; run: number; note: JudgedNote }
  | { type: 'detail'; run: number; detail: NoteDetail }
  /** Something was played that nobody asked for. */
  | { type: 'extra'; run: number; time: number; midi: number | null };

export interface JudgeOptions {
  /** Within this many seconds counts as on time. */
  hitWindow: number;
  /** Beyond this an attack belongs to no note. */
  reach: number;
  /** Wait mode: notes have no time; the group armed last takes the next attack. */
  wait: boolean;
}

export const JUDGE_DEFAULTS: JudgeOptions = { hitWindow: 0.075, reach: 0.24, wait: false };

interface Group {
  time: number;
  notes: ExpectedNote[];
  plucked: ExpectedNote[];
  legato: ExpectedNote[];
  early: number;
  late: number;
  /** Seconds until the next group starts. */
  gap: number;
  /** Seconds since the previous group started. */
  before: number;
  state: 'waiting' | 'heard' | 'done';
  onset: number | null;
  heard: NoteEvent | null;
  /** Ring sample at which there is enough sound to decide. */
  decideAt: number;
}

interface DetailJob {
  note: ExpectedNote;
  onset: number;
  dueAt: number;
  /** Ringing notes were struck along with it. */
  mixed?: boolean;
}

const SIMULTANEOUS = 0.012;
/** A strum takes time to cross the strings; attacks this soon after its first belong to it. */
const STRUM_SPREAD = 0.11;
const PRESENT_BELOW = 0.35;
const ABSENT_ABOVE = 0.68;
/** This far below a normal pluck it was only ringing strings stirring, not a new attack. */
const MURMUR_DB = -18;
/** An attack this far from every other expected one says for certain how late or early the player is. */
const ROOM_TO_TELL = 0.2;
/** A steady lag at least this big moves the place where attacks are looked for, seconds. */
const LAG_FROM = 0.04;
const LAG_MAX = 0.13;
/** Seconds for which a finished note may still be what the tracker hears. */
const LINGERS = 3;

export class PerformanceJudge {
  private groups: Group[] = [];
  private details: DetailJob[] = [];
  private profile: GuitarProfile;
  private opts: JudgeOptions = JUDGE_DEFAULTS;
  private run = 0;
  private active = false;
  private onsets: number[] = [];
  /** Legato changes are measured from the pluck they grew out of. */
  private lastPluckOn: (number | null)[] = [null, null, null, null, null, null];
  private ringing: { midi: number; at: number }[] = [];
  private out: JudgeEvent[] = [];
  private clockBase = 0;
  /** Offsets of the last attacks that could only have meant one note. */
  private clear: number[] = [];
  /**
   * Someone who steadily drags in a fast groove lands closer to the next note than to their own. Once the lag is
   * known, attacks are matched as if it weren't there. The verdict still says late.
   */
  private lag = 0;

  constructor(private readonly sampleRate: number) {
    this.profile = genericProfile(sampleRate);
  }

  setProfile(p: GuitarProfile): void {
    this.profile = p;
  }

  start(run: number, opts: Partial<JudgeOptions>): void {
    this.stop();
    this.run = run;
    this.opts = { ...JUDGE_DEFAULTS, ...opts };
    this.active = true;
  }

  stop(): void {
    this.active = false;
    this.groups = [];
    this.details = [];
    this.lastPluckOn.fill(null);
    this.ringing = [];
    this.clear = [];
    this.lag = 0;
  }

  /** Add notes in time order. In wait mode, adding a group arms it. */
  add(notes: readonly ExpectedNote[]): void {
    if (this.opts.wait) this.groups = this.groups.filter((g) => g.state === 'heard');
    const sorted = [...notes].sort((a, b) => a.time - b.time);
    for (const n of sorted) {
      const last = this.groups[this.groups.length - 1];
      if (last && last.state === 'waiting' && Math.abs(last.time - n.time) < SIMULTANEOUS) last.notes.push(n);
      else this.groups.push({ time: n.time, notes: [n], plucked: [], legato: [], early: 0, late: 0, gap: Infinity, before: Infinity, state: 'waiting', onset: null, heard: null, decideAt: 0 });
    }
    this.groups.forEach((g, i) => {
      g.plucked = g.notes.filter((n) => n.how === 'pluck');
      g.legato = g.notes.filter((n) => n.how !== 'pluck');
      const before = i > 0 ? g.time - this.groups[i - 1].time : Infinity;
      const after = i + 1 < this.groups.length ? this.groups[i + 1].time - g.time : Infinity;
      g.gap = after;
      g.before = before;
      g.early = this.opts.wait ? Infinity : Math.max(0.06, Math.min(this.opts.reach, before * 0.62));
      g.late = this.opts.wait ? Infinity : Math.max(0.06, Math.min(this.opts.reach, after * 0.62));
    });
  }

  /**
   * Call after every block. `clock` turns a ring sample into audio-clock seconds. `onsets` and `events`
   * are this block's output of the shared onset detector and note tracker (event times on the audio clock).
   */
  process(ring: RingBuffer, clockBase: number, onsets: readonly { sample: number }[], events: readonly NoteEvent[]): JudgeEvent[] {
    this.out = [];
    if (!this.active) return this.out;
    this.clockBase = clockBase;
    for (const o of onsets) {
      // A new attack ends the listening time of the group before it, unless it's part of the same strum.
      for (const g of this.groups) {
        if (g.state === 'heard' && g.onset !== null && o.sample - g.onset > (g.plucked.length > 1 ? STRUM_SPREAD : 0.045) * this.sampleRate) g.decideAt = Math.min(g.decideAt, o.sample);
      }
      this.onsets.push(o.sample);
      if (this.onsets.length > 64) this.onsets.shift();
    }
    for (const e of events) this.take(e);
    for (const g of this.groups) {
      if (g.state === 'heard' && ring.end >= g.decideAt) this.decide(ring, g);
      else if (g.state === 'waiting' && !this.opts.wait) this.checkOverdue(ring, g);
    }
    this.groups = this.groups.filter((g) => g.state !== 'done');
    this.details = this.details.filter((d) => {
      if (ring.end < d.dueAt) return true;
      this.measureDetail(ring, d);
      return false;
    });
    return this.out;
  }

  private clock(sample: number): number {
    return (this.clockBase + sample) / this.sampleRate;
  }

  private sample(time: number): number {
    return Math.round(time * this.sampleRate) - this.clockBase;
  }

  /** Give one heard attack to the group it fits best. */
  private take(e: NoteEvent): void {
    const at = this.sample(e.time);
    const partOf = this.groups.find((g) => g.state === 'heard' && g.plucked.length > 1 && at > g.onset! && at - g.onset! < STRUM_SPREAD * this.sampleRate);
    if (partOf) return;
    let best: Group | null = null;
    let bestCost = Infinity;
    for (const g of this.groups) {
      if (g.state !== 'waiting') continue;
      const d = this.opts.wait ? 0 : e.time - g.time - this.lag;
      if (d < -g.early || d > g.late) continue;
      const fits = g.notes.some((n) => this.fits(n, e));
      const cost = Math.abs(d) / this.opts.reach + (fits ? 0 : 0.7) + (g.plucked.length === 0 ? 0.1 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = g;
      }
    }
    if (!best) {
      this.out.push({ type: 'extra', run: this.run, time: e.time, midi: e.kind === 'note' ? e.midi : null });
      return;
    }
    best.onset = at;
    best.heard = e;
    if (!this.opts.wait) this.learnLag(best, e.time - best.time);
    if (best.plucked.length === 0) {
      // Slurred notes are judged by their pitch change; the attack is only evidence that they were picked.
      return;
    }
    best.state = 'heard';
    const sr = this.sampleRate;
    const roomy = Math.max(0.12, best.gap - 0.03);
    // The asked-for pitch is quick to confirm; anything else deserves a longer listen.
    const alone = best.plucked.length === 1;
    const need = alone && this.fits(best.plucked[0], e) ? e.analysisDelay : Math.min(roomy, alone ? 0.2 : best.plucked.length > 3 ? 0.55 : 0.3);
    best.decideAt = at + Math.round(need * sr);
  }

  private learnLag(g: Group, offset: number): void {
    if (g.plucked.length === 0 || g.gap < ROOM_TO_TELL || g.before < ROOM_TO_TELL) return;
    this.clear.push(offset);
    if (this.clear.length > 9) this.clear.shift();
    if (this.clear.length < 5) return;
    const middle = median(this.clear);
    const steady = median(this.clear.map((o) => Math.abs(o - middle))) < 0.02;
    this.lag = steady && Math.abs(middle) >= LAG_FROM ? Math.max(-LAG_MAX, Math.min(LAG_MAX, middle)) : 0;
  }

  private fits(n: ExpectedNote, e: NoteEvent): boolean {
    if (n.dead) return true;
    if (e.kind !== 'note') return false;
    const m = fretMidi(n.string, n.fret);
    if (n.bend) return e.midi >= m && e.midi <= m + Math.ceil(n.bend);
    return e.midi === m;
  }

  private decide(ring: RingBuffer, g: Group): void {
    g.state = 'done';
    const sr = this.sampleRate;
    const e = g.heard!;
    const onset = g.onset!;
    const offset = this.opts.wait ? null : this.clock(onset) - g.time;
    const present: NoteVerdict = offset === null || Math.abs(offset) <= this.opts.hitWindow ? 'hit' : offset < 0 ? 'early' : 'late';
    const pitched = g.plucked.filter((n) => !n.dead);
    const push = (n: ExpectedNote, verdict: NoteVerdict, midi: number | null, gainDb: number | null): void => {
      this.out.push({ type: 'judged', run: this.run, note: { id: n.id, verdict, offset: verdict === 'miss' ? null : offset, midi, gainDb } });
      if (verdict !== 'miss' && verdict !== 'wrong') {
        this.lastPluckOn[n.string] = onset;
        this.ringing.push({ midi: fretMidi(n.string, n.fret), at: onset });
        if (this.ringing.length > 24) this.ringing.shift();
        const seconds = Math.min(Math.max(n.duration, 0.12), n.bend || n.vibrato ? 2.2 : 1.6);
        this.details.push({ note: n, onset, dueAt: onset + Math.round((seconds + 0.02) * sr), mixed: pitched.length > 0 });
      }
    };
    for (const n of g.plucked) if (n.dead) push(n, present, e.kind === 'note' ? e.midi : null, null);

    if (pitched.length > 0) {
      const until = Math.min(ring.end, g.decideAt);
      const reading = this.listen(ring, pitched, onset, until);
      const single = pitched.length === 1;
      const early = offset !== null && offset - this.lag < -this.opts.hitWindow;
      const states = pitched.map((n) => reading?.strings.find((r) => r.string === n.string));
      const heardAny = states.some((r) => r && r.absent < PRESENT_BELOW && r.gainDb > MURMUR_DB);
      if (early && !(single && this.fits(pitched[0], e)) && !heardAny) {
        // Not our note after all, and there is still time for it: keep waiting.
        this.out.push({ type: 'extra', run: this.run, time: this.clock(onset), midi: e.kind === 'note' ? e.midi : null });
        Object.assign(g, { state: 'waiting', onset: null, heard: null });
        return;
      }
      pitched.forEach((n, i) => {
        const r = states[i];
        const absent = r?.absent ?? 0.5;
        const gain = r?.gainDb ?? null;
        if (single) {
          const direct = this.fits(n, e);
          if (direct) push(n, present, e.midi, gain);
          else if (n.bend && e.kind === 'note' && Math.abs(e.midi - fretMidi(n.string, n.fret)) <= 1) push(n, present, e.midi, gain);
          else if (e.kind === 'note' && e.confidence > 0.35 && this.isElsewhere(e.midi, n, onset)) push(n, 'wrong', e.midi, null);
          else if (absent < 0.12) push(n, present, fretMidi(n.string, n.fret), gain);
          else if (e.kind === 'note' && e.confidence > 0.25 && absent > 0.5) push(n, 'wrong', e.midi, null);
          else push(n, 'uncertain', e.kind === 'note' ? e.midi : null, gain);
          return;
        }
        // Several notes at once: each on its own evidence. A clear single pitch helps the note it names.
        const named = e.kind === 'note' && e.confidence > 0.5 && this.fits(n, e);
        if (absent < PRESENT_BELOW || (named && absent < 0.6)) push(n, present, fretMidi(n.string, n.fret), gain);
        else if (absent > ABSENT_ABOVE) {
          // A stray pitch a few frets away from the missing note is most likely that note, fretted wrong.
          const target = fretMidi(n.string, n.fret);
          const stray = reading?.extras.find((x) => Math.abs(x.midi - target) <= 3 && this.isElsewhere(x.midi, n, onset));
          push(n, stray ? 'wrong' : 'miss', stray?.midi ?? null, null);
        }
        else push(n, 'uncertain', null, null);
      });
    }
    // Slurred notes that share this moment with a pluck.
    if (g.legato.length > 0) this.groups.push({ ...g, plucked: [], notes: g.legato, state: 'waiting', onset: null, heard: null });
  }

  /** A clear pitch that is neither an overtone of the asked note nor a note still ringing from before. */
  private isElsewhere(midi: number, n: ExpectedNote, onset: number): boolean {
    const apart = Math.abs(midi - fretMidi(n.string, n.fret));
    if ([12, 19, 24].includes(apart)) return false;
    return !this.ringing.some((r) => r.midi === midi && onset - r.at < LINGERS * this.sampleRate);
  }

  /** Expected-note check on what this attack added. */
  private listen(ring: RingBuffer, notes: readonly ExpectedNote[], onset: number, until: number): ReturnType<typeof analyzeChord> | null {
    const sr = this.sampleRate;
    const many = notes.length > 3;
    const start = many ? 0.09 : 0.02;
    const seconds = (until - onset) / sr - start;
    if (seconds < 0.06) return null;
    const previous = this.onsets.filter((o) => o < onset - 0.03 * sr).pop();
    const quietFor = previous === undefined ? 1 : (onset - previous) / sr;
    const background = Math.max(0.06, Math.min(seconds, quietFor * 0.9, 0.4));
    const lead = Math.round((background + 0.02) * sr);
    const x = ring.read(onset - lead, until - onset + lead);
    const frets: (number | null)[] = [null, null, null, null, null, null];
    for (const n of notes) frets[n.string] = n.fret;
    return analyzeChord(x, lead, sr, { frets }, this.profile, {
      startAfterOnset: start,
      maxSeconds: Math.min(seconds, many ? 0.8 : 0.4),
      backgroundSeconds: background,
      levelSd: many ? 4 : 6,
      priorAbsent: notes.length === 1 ? 0.4 : 0.3,
    });
  }

  private checkOverdue(ring: RingBuffer, g: Group): void {
    if (g.plucked.length > 0) {
      // Leave time for an attack inside the window to come through the note tracker.
      if (ring.end < this.sample(g.time + g.late + this.lag + 0.15)) return;
      g.state = 'done';
      this.lastChance(ring, g);
      for (const n of g.legato) this.judgeLegato(ring, g, n);
      return;
    }
    const wait = Math.min(0.22, Math.max(0.12, g.gap * 0.9));
    if (ring.end < this.sample(g.time + wait)) return;
    g.state = 'done';
    for (const n of g.legato) this.judgeLegato(ring, g, n);
  }

  /** No attack was noticed. If the expected pitches clearly grew louder at the right moment, they were still played. */
  private lastChance(ring: RingBuffer, g: Group): void {
    const at = this.sample(g.time + this.lag);
    const pitched = g.plucked.filter((n) => !n.dead);
    const until = Math.min(ring.end, at + Math.round(Math.min(0.3, g.gap) * this.sampleRate));
    const reading = pitched.length > 0 && at - 0.5 * this.sampleRate > ring.start ? this.listen(ring, pitched, at, until) : null;
    for (const n of g.plucked) {
      const r = reading?.strings.find((x) => x.string === n.string);
      const grew = !n.dead && !!r && r.gainDb > MURMUR_DB;
      const there = grew && r.absent < 0.3;
      const verdict: NoteVerdict = there ? 'hit' : grew && r.absent < 0.5 ? 'uncertain' : 'miss';
      this.out.push({ type: 'judged', run: this.run, note: { id: n.id, verdict, offset: null, midi: there ? r.midi : null, gainDb: there ? r.gainDb : null } });
      if (there) {
        this.lastPluckOn[n.string] = at;
        this.details.push({ note: n, onset: at, dueAt: at + Math.round((Math.min(Math.max(n.duration, 0.12), 1.6) + 0.02) * this.sampleRate), mixed: pitched.length > 0 });
      }
    }
  }

  private judgeLegato(ring: RingBuffer, g: Group, n: ExpectedNote): void {
    const sr = this.sampleRate;
    const name: TechniqueName = n.how === 'hammer' ? 'hammer-on' : n.how === 'pull' ? 'pull-off' : 'slide';
    const push = (verdict: NoteVerdict, offset: number | null, midi: number | null, technique: TechniqueReading | null): void => {
      this.out.push({ type: 'judged', run: this.run, note: { id: n.id, verdict, offset, midi, gainDb: null } });
      if (technique) this.out.push({ type: 'detail', run: this.run, detail: { id: n.id, techniques: [technique], held: null } });
    };
    const pluck = this.lastPluckOn[n.string];
    const target = fretMidi(n.string, n.fret);
    if (pluck === null || n.fromFret === null) {
      // The note it should grow out of never came, so only a fresh pluck of the target can count.
      if (g.heard && this.fits({ ...n, how: 'pluck' }, g.heard)) push('hit', this.clock(g.onset!) - g.time, target, { name, verdict: 'off', value: null, instead: 'picked' });
      else push('miss', null, null, null);
      return;
    }
    const lead = Math.round(0.02 * sr);
    const start = Math.max(ring.start, pluck - lead);
    const end = ring.end;
    const x = ring.read(start, end - start);
    const from = this.sample(g.time) - start - Math.round(Math.min(0.15, this.opts.reach) * sr);
    const r = measureLegato(x, sr, n.how as 'hammer' | 'pull' | 'slide', pluck - start, from, end - start, fretMidi(n.string, n.fromFret), target);
    if (r.arrived && r.at !== null) {
      const at = start + r.at;
      const raw = this.clock(at) - g.time;
      // A slide leaves on the beat or lands on it; both are right.
      const offset = n.how === 'slide' ? (raw > 0 ? Math.max(0, raw - 0.12) : raw) : raw;
      const limit = this.opts.hitWindow + 0.02;
      push(Math.abs(offset) <= limit ? 'hit' : offset < 0 ? 'early' : 'late', offset, target, { name, verdict: r.verdict, value: null, instead: r.instead });
      this.lastPluckOn[n.string] = n.how === 'slide' || r.instead === 'picked' ? Math.round(at) : pluck;
      if (n.vibrato || n.bend) this.details.push({ note: { ...n, how: 'pluck' }, onset: Math.round(at), dueAt: Math.round(at + Math.min(n.duration, 2.2) * sr) });
      return;
    }
    if (g.heard?.kind === 'note' && g.heard.midi !== target && Math.abs(g.heard.midi - fretMidi(n.string, n.fromFret)) > 0.5) push('wrong', this.clock(g.onset!) - g.time, g.heard.midi, null);
    else if (r.midi !== null && Math.abs(r.midi - fretMidi(n.string, n.fromFret)) < 0.6) push('miss', null, null, null);
    else if (r.midi !== null) push('uncertain', null, Math.round(r.midi), { name, verdict: 'uncertain', value: null });
    else push(g.heard && this.fits({ ...n, how: 'pluck' }, g.heard) ? 'hit' : 'uncertain', g.onset === null ? null : this.clock(g.onset) - g.time, null, { name, verdict: 'uncertain', value: null });
  }

  /** Technique and length, once the note has had its time. */
  private measureDetail(ring: RingBuffer, d: DetailJob): void {
    const sr = this.sampleRate;
    const { note: n, onset } = d;
    const midi = fretMidi(n.string, n.fret);
    const nextOnset = this.onsets.find((o) => o > onset + 0.045 * sr) ?? Infinity;
    const end = Math.min(d.dueAt, ring.end);
    const start = Math.max(ring.start, onset - Math.round(0.02 * sr));
    const x = ring.read(start, end - start);
    const on = onset - start;
    const own = Math.min(end, nextOnset) - start;
    const techniques: TechniqueReading[] = [];
    if (n.dead) {
      const after = level(x, on + 0.1 * sr, on + 0.15 * sr);
      const drop = level(x, on, on + 0.05 * sr) - after;
      const enough = own - on > 0.14 * sr;
      // Other strings ring on, struck with it or before it. Then the sound that stays says nothing about this one.
      const others = d.mixed || after < level(x, 0, on - 0.004 * sr) + 3;
      techniques.push({ name: 'dead-note', verdict: !enough ? 'uncertain' : drop > 11 ? 'ok' : drop < 6 && !others ? 'off' : 'uncertain', value: enough ? drop : null });
    } else if (n.bend) {
      const r = measureBend(x, sr, on + 0.012 * sr, own, midi, n.bend);
      techniques.push({ name: 'bend', verdict: r.verdict, value: r.errorCents });
    } else if (n.palmMute) {
      const palm = this.profile.palmMute;
      const m = measureMuting(x, sr, on, (own - on) / sr, midiToHz(midi));
      const amount = m ? muteAmount(m, palm ?? GENERIC_PALM) : NaN;
      techniques.push({ name: 'palm-mute', verdict: palmMuteVerdict(amount, true, !!palm), value: Number.isNaN(amount) ? null : amount });
    }
    if (n.vibrato) {
      const r = measureVibrato(x, sr, on + 0.14 * sr, own, midi, n.bend ?? 1);
      techniques.push({ name: 'vibrato', verdict: r.verdict, value: r.depthCents });
    }
    const held = n.dead || n.palmMute ? null : this.heldShare(ring, n, onset, d.dueAt);
    if (techniques.length > 0 || held !== null) this.out.push({ type: 'detail', run: this.run, detail: { id: n.id, techniques, held } });
  }

  /**
   * How long the note really rang. Follows the partials nobody else is using; compares their fall with
   * what calibration says is normal.
   */
  private heldShare(ring: RingBuffer, n: ExpectedNote, onset: number, dueAt: number): number | null {
    const sr = this.sampleRate;
    if (n.bend || n.vibrato) return null;
    const seconds = Math.min(n.duration, (dueAt - onset) / sr) - 0.03;
    if (seconds < 0.22 || onset + 0.1 * sr < ring.start) return null;
    const win = 0.09;
    const parts = noteTemplate(this.profile, n.string, n.fret, { startAfterOnset: 0.03, seconds: win }, 1800).slice(0, 8);
    const top = Math.max(...parts.map((p) => p.db));
    const use = parts.filter((p) => p.db > top - 22);
    const measure = (at: number): number[] => {
      const length = Math.round(win * sr);
      const spec = powerSpectrum(ring.read(at, length), 0, length, sr, 16384);
      return use.map((p) => toDb(bandPower(spec, p.hz - 9, p.hz + 9)));
    };
    const first = measure(onset + Math.round(0.03 * sr));
    const steps = Math.max(2, Math.min(8, Math.floor(seconds / 0.1)));
    for (let k = 1; k <= steps; k++) {
      const t = 0.03 + ((seconds - win) * k) / steps;
      const now = measure(onset + Math.round(t * sr));
      // Median over partials: other notes can lift a few of them, but not most.
      const falls = now.map((db, i) => first[i] - db - Math.min(60, this.partialDecay(n, i) * (t - 0.03))).sort((a, b) => a - b);
      const fall = falls[Math.floor(falls.length / 2)];
      if (fall > 16) return Math.max(0, Math.min(1, (0.03 + ((seconds - win) * (k - 0.5)) / steps + win / 2) / n.duration));
    }
    return 1;
  }

  private partialDecay(n: ExpectedNote, i: number): number {
    const s = this.profile.strings[n.string];
    const f = s.hz * Math.pow(2, n.fret / 12) * (i + 1);
    const k = Math.max(0, Math.min(s.decayDbPerSecond.length - 1, Math.round(f / s.hz) - 1));
    return s.decayDbPerSecond[k] * (1 + n.fret / 40);
  }
}

function level(x: Float32Array, from: number, to: number): number {
  let e = 0;
  const a = Math.max(0, Math.round(from));
  const b = Math.min(x.length, Math.round(to));
  for (let i = a; i < b; i++) e += x[i] * x[i];
  return b > a ? toDb(e / (b - a)) : -120;
}

/** Nearest note name for feedback about a wrong pitch. */
export const midiOf = (hz: number): number => Math.round(hzToMidi(hz));
