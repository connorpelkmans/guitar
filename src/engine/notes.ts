/** Streaming single-note tracker: onset -> pitch of whatever that onset added. */
import { hzToMidi, midiToHz, centsBetween } from './music';
import { OnsetDetector, type Onset } from './onset';
import { estimateNewPitch, estimatePitch, type PitchEstimate } from './pitch';
import type { RingBuffer } from './ring';

export interface NoteEvent {
  kind: 'note' | 'unpitched';
  /** Seconds since the stream started. */
  time: number;
  hz: number;
  /** Nearest semitone. */
  midi: number;
  /** Distance from that semitone. */
  cents: number;
  clarity: number;
  /** 0..1 */
  confidence: number;
  levelDb: number;
  strength: number;
  /** Seconds of audio needed after the attack before deciding: the algorithmic delay. */
  analysisDelay: number;
}

export interface NoteTrackerOptions {
  noiseFloorDb?: number;
  onsetThresholdScale?: number;
}

/** Seconds after the attack at which the tracker takes a look. Later looks can hear lower notes. */
const LOOKS = [0.048, 0.075, 0.1, 0.13];
const SKIP = 0.007;
/** New energy must point at another pitch at least this clearly to overrule "same note again". */
const REPEAT_LIMIT = 0.9;

export class NoteTracker {
  private readonly onsets: OnsetDetector;
  private pending: { onset: Onset; look: number; best: PitchEstimate | null }[] = [];
  private noiseFloorDb: number;

  private minHz: number | undefined;

  constructor(
    private readonly sampleRate: number,
    opts: NoteTrackerOptions = {},
  ) {
    this.noiseFloorDb = opts.noiseFloorDb ?? -70;
    this.onsets = new OnsetDetector(sampleRate, { noiseFloorDb: opts.noiseFloorDb, thresholdScale: opts.onsetThresholdScale });
  }

  /** For strings tuned below E. Standard tuning is left as it is: looking lower than needed invites octave errors. */
  setLowest(hz: number | undefined): void {
    this.minHz = hz === undefined || hz > 70 ? undefined : hz;
  }

  setNoiseFloor(db: number): void {
    this.noiseFloorDb = db;
    this.onsets.setNoiseFloor(db);
  }

  /** Onsets can come from outside when several analyses share one detector. */
  process(ring: RingBuffer, onsets: readonly Onset[] = this.onsets.process(ring)): NoteEvent[] {
    const events: NoteEvent[] = [];
    for (const o of onsets) {
      // A new attack closes the previous note: decide with what we have.
      for (const p of this.pending) events.push(this.finish(ring, p, Math.min(o.sample, ring.end)));
      this.pending = [{ onset: o, look: 0, best: null }];
    }
    const still: typeof this.pending = [];
    for (const p of this.pending) {
      let done = false;
      while (p.look < LOOKS.length) {
        const at = p.onset.sample + Math.round(LOOKS[p.look] * this.sampleRate);
        if (at > ring.end) break;
        const est = this.look(ring, p.onset, at);
        if (est && (!p.best || est.clarity > p.best.clarity)) p.best = est;
        p.look++;
        const lookSeconds = LOOKS[p.look - 1] - SKIP;
        // Accept early only once the window holds enough periods to rule out octave slips.
        if (est && est.clarity > 0.93 && est.hz * lookSeconds > 6.5) {
          p.best = est;
          events.push(this.toEvent(p.onset, est, at));
          done = true;
          break;
        }
      }
      if (done) continue;
      if (p.look >= LOOKS.length) events.push(this.finish(ring, p, p.onset.sample + Math.round(LOOKS[LOOKS.length - 1] * this.sampleRate)));
      else still.push(p);
    }
    this.pending = still;
    return events;
  }

  private look(ring: RingBuffer, onset: Onset, end: number): PitchEstimate | null {
    const sr = this.sampleRate;
    const from = onset.sample + Math.round(SKIP * sr);
    const length = end - from;
    if (length < sr * 0.02) return null;
    const beforeStart = onset.sample - length - Math.round(0.002 * sr);
    const x = ring.read(beforeStart, end - beforeStart);
    const afterOffset = from - beforeStart;
    let before = 0;
    let after = 0;
    for (let i = 0; i < length; i++) {
      before += x[i] * x[i];
      after += x[afterOffset + i] * x[afterOffset + i];
    }
    const afterDb = 10 * Math.log10(after / length + 1e-20);
    if (afterDb < this.noiseFloorDb + 6) return null;
    const range = this.minHz ? { minHz: this.minHz } : {};
    const raw = estimatePitch(x, afterOffset, length, sr, range);
    // Nothing much was sounding before: the plain estimate is the best one.
    if (before < after * 0.02) return raw;
    const fresh = estimateNewPitch(x, 0, afterOffset, length, sr, range);
    if (!fresh) return raw;
    // Same string plucked again: the pitch hasn't changed and is still clean, so unless the new energy
    // points clearly somewhere else, this is a repeat.
    const old = estimatePitch(x, 0, length, sr, range);
    const repeat = raw && old && raw.clarity > 0.88 && Math.abs(centsBetween(raw.hz, old.hz)) < 40;
    if (repeat && raw.clarity > old.clarity - 0.03 && (fresh.clarity < REPEAT_LIMIT || fresh.newShare < 0.05)) return raw;
    if (raw && raw.clarity > 0.9 && Math.abs(centsBetween(raw.hz, fresh.hz)) < 60) return raw;
    if (fresh.newShare > 0.04 && fresh.clarity > 0.5) {
      return { hz: fresh.hz, clarity: Math.min(0.96, fresh.clarity + 0.15) };
    }
    // Only the old notes can be heard clearly: say so instead of reporting one of them as new.
    if (raw && after < before * 1.6) return { hz: raw.hz, clarity: Math.min(raw.clarity, 0.6) };
    return raw;
  }

  private finish(ring: RingBuffer, p: { onset: Onset; best: PitchEstimate | null }, end: number): NoteEvent {
    const est = p.best ?? this.look(ring, p.onset, end);
    return this.toEvent(p.onset, est, end);
  }

  private toEvent(onset: Onset, est: PitchEstimate | null, decidedAt: number): NoteEvent {
    const pitched = est !== null && est.clarity >= 0.72;
    const hz = pitched ? est.hz : 0;
    const midi = pitched ? Math.round(hzToMidi(hz)) : 0;
    const clarity = est?.clarity ?? 0;
    return {
      kind: pitched ? 'note' : 'unpitched',
      time: onset.sample / this.sampleRate,
      hz,
      midi,
      cents: pitched ? centsBetween(hz, midiToHz(midi)) : 0,
      clarity,
      confidence: pitched ? Math.max(0, Math.min(1, (clarity - 0.6) / 0.35)) : 0,
      levelDb: onset.levelDb,
      strength: onset.strength,
      analysisDelay: (decidedAt - onset.sample) / this.sampleRate,
    };
  }
}

/** Run a tracker over a whole recording in small blocks, exactly as the live app does. */
export function trackNotes(
  samples: Float32Array,
  sampleRate: number,
  ringFactory: (capacity: number) => RingBuffer,
  opts: NoteTrackerOptions = {},
): NoteEvent[] {
  const ring = ringFactory(Math.round(sampleRate * 4));
  const tracker = new NoteTracker(sampleRate, opts);
  const events: NoteEvent[] = [];
  const block = 512;
  // A recording that stops mid-note ends in a click, which isn't a note.
  const fade = Math.min(samples.length, Math.round(sampleRate * 0.02));
  const x = samples.slice();
  for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade;
  for (let i = 0; i < samples.length; i += block) {
    ring.write(x.subarray(i, Math.min(x.length, i + block)));
    events.push(...tracker.process(ring));
  }
  // Let the last note finish.
  ring.write(new Float32Array(Math.round(sampleRate * 0.2)));
  events.push(...tracker.process(ring));
  return events;
}
