/**
 * Everything the live app asks of the detector, as one class: feed it audio blocks and commands, get
 * events back. The browser wraps it in a Worker; tests and tools use it directly.
 */
import { analyzeChord, type ChordReading } from './chord';
import { checkPluck, measureNoiseFloor, type PluckCheck } from './calibrate';
import { toDb } from './fft';
import { PerformanceJudge, type ExpectedNote, type JudgeEvent, type JudgeOptions } from './judge';
import { centsBetween, hzToMidi, midiToHz } from './music';
import { NoteTracker, type NoteEvent } from './notes';
import { OnsetDetector, type Onset } from './onset';
import { estimatePitch } from './pitch';
import { genericProfile, type GuitarProfile } from './profile';
import { RingBuffer } from './ring';

export type Command =
  | { type: 'profile'; profile: GuitarProfile | null }
  | { type: 'noise-floor'; db: number }
  | { type: 'tuner'; on: boolean }
  | { type: 'chord'; frets: (number | null)[] | null; quick?: boolean }
  /** Record the next `seconds`, right now or from the next attack (with a little lead-in). */
  | { type: 'capture'; id: string; seconds: number; trigger: 'now' | 'onset' }
  | { type: 'cancel-capture'; id: string }
  /** Wait for a pluck of this open string and measure it for the profile. */
  | { type: 'calibrate-pluck'; id: string; string: number }
  | { type: 'measure-noise'; id: string; seconds: number }
  /** Follow the player through expected notes. `run` comes back on every event, so late ones can be told apart. */
  /** `lowestHz`: how far down to look for pitches, for guitars tuned lower than usual. */
  | { type: 'judge-start'; run: number; options?: Partial<JudgeOptions>; lowestHz?: number }
  | { type: 'judge-add'; notes: ExpectedNote[] }
  | { type: 'judge-stop' };

export type SessionEvent =
  | { type: 'level'; time: number; rmsDb: number; peakDb: number; clipped: boolean }
  | { type: 'pitch'; time: number; hz: number; midi: number; cents: number; clarity: number; levelDb: number }
  | { type: 'onset'; time: number; levelDb: number; strength: number }
  | { type: 'note'; note: NoteEvent }
  /** How well a note kept ringing: level drop from the attack to 0.4 s later, and within the first 0.15 s. */
  | { type: 'ring'; time: number; dropDb: number; earlyDropDb: number }
  | { type: 'strum'; time: number }
  | { type: 'chord'; time: number; reading: ChordReading; analysisDelay: number; computeMs: number }
  | { type: 'captured'; id: string; samples: Float32Array; sampleRate: number; onset: number | null; startTime: number }
  | { type: 'pluck'; id: string; string: number; check: PluckCheck }
  | { type: 'noise'; id: string; db: number }
  | JudgeEvent;

interface Capture {
  id: string;
  /** Absolute start, or null while waiting for an attack. */
  from: number | null;
  onset: number | null;
  length: number;
  lead: number;
  done: (samples: Float32Array, capture: Capture) => SessionEvent;
}

const STRUM_GUARD = 0.3;
const FULL_CHORD_SECONDS = 0.97;
const QUICK_CHORD_SECONDS = 0.5;

export class AnalysisSession {
  private readonly ring: RingBuffer;
  private onsets: OnsetDetector;
  private tracker: NoteTracker;
  private profile: GuitarProfile;
  private noiseFloorDb = -66;
  private base: number | null = null;
  private nextLevel = 0;
  private nextPitch = 0;
  private tuner = false;
  private chord: { frets: (number | null)[]; quick: boolean } | null = null;
  private strumAt: number | null = null;
  private captures: Capture[] = [];
  private ringing: { onset: number }[] = [];
  private readonly out: SessionEvent[] = [];
  private readonly judge: PerformanceJudge;

  constructor(
    readonly sampleRate: number,
    private readonly now: () => number = () => 0,
  ) {
    this.ring = new RingBuffer(Math.round(sampleRate * 12));
    this.onsets = new OnsetDetector(sampleRate, { noiseFloorDb: this.noiseFloorDb });
    this.tracker = new NoteTracker(sampleRate, { noiseFloorDb: this.noiseFloorDb });
    this.profile = genericProfile(sampleRate);
    this.judge = new PerformanceJudge(sampleRate);
  }

  /** Seconds on the audio clock for a sample index inside the ring. */
  private clock(sample: number): number {
    return ((this.base ?? 0) + sample) / this.sampleRate;
  }

  command(c: Command): void {
    const sr = this.sampleRate;
    switch (c.type) {
      case 'profile':
        this.profile = c.profile ?? genericProfile(sr);
        this.judge.setProfile(this.profile);
        if (c.profile) this.setNoise(c.profile.noiseFloorDb);
        break;
      case 'noise-floor':
        this.setNoise(c.db);
        break;
      case 'tuner':
        this.tuner = c.on;
        break;
      case 'chord':
        this.chord = c.frets ? { frets: c.frets, quick: c.quick ?? false } : null;
        this.strumAt = null;
        break;
      case 'capture':
        this.addCapture(c.id, c.seconds, c.trigger === 'now' ? 0 : 0.15, c.trigger, (samples, cap) => ({
          type: 'captured',
          id: c.id,
          samples,
          sampleRate: sr,
          onset: cap.onset === null ? null : cap.onset - cap.from!,
          startTime: this.clock(cap.from!),
        }));
        break;
      case 'calibrate-pluck':
        this.addCapture(c.id, 1.45, 0.05, 'onset', (samples, cap) => ({
          type: 'pluck',
          id: c.id,
          string: c.string,
          check: checkPluck(samples, cap.onset! - cap.from!, sr, c.string, this.noiseFloorDb),
        }));
        break;
      case 'measure-noise':
        this.addCapture(c.id, c.seconds, 0, 'now', (samples) => ({ type: 'noise', id: c.id, db: measureNoiseFloor(samples, sr) }));
        break;
      case 'judge-start':
        this.judge.start(c.run, c.options ?? {});
        this.tracker.setLowest(c.lowestHz);
        break;
      case 'judge-add':
        this.judge.add(c.notes);
        break;
      case 'judge-stop':
        this.judge.stop();
        this.tracker.setLowest(undefined);
        break;
      case 'cancel-capture':
        this.captures = this.captures.filter((x) => x.id !== c.id);
        break;
    }
  }

  private setNoise(db: number): void {
    this.noiseFloorDb = Math.max(-90, Math.min(-35, db));
    this.onsets.setNoiseFloor(this.noiseFloorDb);
    this.tracker.setNoiseFloor(this.noiseFloorDb);
  }

  private addCapture(id: string, seconds: number, lead: number, trigger: 'now' | 'onset', done: Capture['done']): void {
    this.captures = this.captures.filter((x) => x.id !== id);
    this.captures.push({
      id,
      from: trigger === 'now' ? this.ring.end : null,
      onset: null,
      length: Math.round(seconds * this.sampleRate),
      lead: Math.round(lead * this.sampleRate),
      done,
    });
  }

  private drift = 0;
  private drifted = 0;

  /** `frame` is the audio-clock frame of the block's first sample. */
  process(block: Float32Array, frame?: number): SessionEvent[] {
    this.out.length = 0;
    if (this.base === null) this.base = frame ?? 0;
    if (frame !== undefined) this.followClock(frame);
    this.ring.write(block);
    const { ring, sampleRate: sr } = this;
    this.measureLevel();
    const onsets = this.onsets.process(ring);
    for (const o of onsets) {
      this.out.push({ type: 'onset', time: this.clock(o.sample), levelDb: o.levelDb, strength: o.strength });
      for (const c of this.captures) {
        if (c.from === null) {
          c.onset = o.sample;
          c.from = Math.max(ring.start, o.sample - c.lead);
        }
      }
    }
    this.followStrum(onsets);
    const notes = this.tracker.process(ring, onsets).map((n) => ({ ...n, time: this.clock(Math.round(n.time * sr)) }));
    for (const note of notes) this.out.push({ type: 'note', note });
    this.out.push(...this.judge.process(ring, this.base, onsets, notes));
    this.followRinging(onsets);
    if (this.tuner && ring.end >= this.nextPitch) {
      this.nextPitch = ring.end + Math.round(sr * 0.05);
      this.measurePitch();
    }
    this.captures = this.captures.filter((c) => {
      if (c.from === null || ring.end < c.from + c.length) return true;
      this.out.push(c.done(ring.read(c.from, c.length), c));
      return false;
    });
    return [...this.out];
  }

  /**
   * Browsers now and then skip some audio, mostly while things are being connected. Counting samples would
   * then put everything that follows too early, for as long as the app is open. The label of a single block
   * can be off by a little without anything missing, so only a lasting difference counts.
   */
  private followClock(frame: number): void {
    const drift = frame - (this.base! + this.ring.end);
    if (drift === 0 || drift !== this.drift) this.drifted = 0;
    this.drift = drift;
    if (drift !== 0 && ++this.drifted >= 4) {
      this.base! += drift;
      this.drifted = 0;
    }
  }

  private measureLevel(): void {
    const { ring, sampleRate: sr } = this;
    if (ring.end < this.nextLevel) return;
    this.nextLevel = ring.end + Math.round(sr * 0.05);
    const x = ring.read(ring.end - Math.round(sr * 0.05), Math.round(sr * 0.05));
    let e = 0;
    let peak = 0;
    for (const v of x) {
      e += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
    this.out.push({
      type: 'level',
      time: this.clock(ring.end),
      rmsDb: toDb(e / x.length),
      peakDb: 20 * Math.log10(peak + 1e-9),
      clipped: peak >= 0.99,
    });
  }

  private measurePitch(): void {
    const { ring, sampleRate: sr } = this;
    const n = Math.round(sr * 0.11);
    const x = ring.read(ring.end - n, n);
    let e = 0;
    for (const v of x) e += v * v;
    const levelDb = toDb(e / n);
    if (levelDb < this.noiseFloorDb + 8) return;
    const p = estimatePitch(x, 0, n, sr);
    if (!p || p.clarity < 0.86) return;
    const midi = Math.round(hzToMidi(p.hz));
    this.out.push({ type: 'pitch', time: this.clock(ring.end), hz: p.hz, midi, cents: centsBetween(p.hz, midiToHz(midi)), clarity: p.clarity, levelDb });
  }

  private followStrum(onsets: readonly Onset[]): void {
    if (!this.chord) return;
    const sr = this.sampleRate;
    for (const o of onsets) {
      if (this.strumAt !== null && o.sample - this.strumAt > STRUM_GUARD * sr) {
        // A new strum cuts the old one short: judge what there was.
        this.judgeStrum(o.sample);
      }
      if (this.strumAt === null) {
        this.strumAt = o.sample;
        this.out.push({ type: 'strum', time: this.clock(o.sample) });
      }
    }
    const need = (this.chord.quick ? QUICK_CHORD_SECONDS : FULL_CHORD_SECONDS) * sr;
    if (this.strumAt !== null && this.ring.end - this.strumAt >= need) this.judgeStrum(this.ring.end);
  }

  private judgeStrum(end: number): void {
    const at = this.strumAt!;
    this.strumAt = null;
    const t0 = this.now();
    const lead = Math.round(this.sampleRate * 0.02);
    const samples = this.ring.read(at - lead, end - at + lead);
    const reading = analyzeChord(samples, lead, this.sampleRate, { frets: this.chord!.frets }, this.profile);
    this.out.push({
      type: 'chord',
      time: this.clock(at),
      reading,
      analysisDelay: (end - at) / this.sampleRate,
      computeMs: this.now() - t0,
    });
  }

  private followRinging(onsets: readonly Onset[]): void {
    const { ring, sampleRate: sr } = this;
    if (onsets.length > 0) this.ringing = onsets.slice(-1).map((o) => ({ onset: o.sample }));
    this.ringing = this.ringing.filter((r) => {
      if (ring.end < r.onset + 0.45 * sr) return true;
      const level = (from: number, seconds: number): number => {
        const x = ring.read(r.onset + Math.round(from * sr), Math.round(seconds * sr));
        let e = 0;
        for (const v of x) e += v * v;
        return toDb(e / x.length);
      };
      this.out.push({ type: 'ring', time: this.clock(r.onset), dropDb: level(0, 0.05) - level(0.36, 0.08), earlyDropDb: level(0, 0.05) - level(0.1, 0.05) });
      return false;
    });
  }
}
