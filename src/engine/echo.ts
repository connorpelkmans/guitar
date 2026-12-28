/** Turns detected single notes into note-on / note-off messages for a synth or a MIDI port. One voice. */
import type { SessionEvent } from './session';

export type EchoMessage =
  | { type: 'on'; midi: number; /** 1..127 */ velocity: number; /** When the string was picked, seconds. */ playedAt: number }
  | { type: 'off'; midi: number };

export interface EchoOptions {
  /** Added to every note, in semitones. */
  shift: number;
  /** Notes less certain than this are left out: a wrong note is worse than a missing one. */
  minConfidence: number;
}

const RELEASE_DB = 24;
const SILENCE_DB = -62;
/** Levels right after the attack jump about; don't end a note on them. */
const MIN_SECONDS = 0.09;

export class Echo {
  private sounding: { midi: number; since: number; peak: number } | null = null;
  constructor(public options: EchoOptions = { shift: 0, minConfidence: 0.5 }) {}

  get midi(): number | null {
    return this.sounding?.midi ?? null;
  }

  handle(e: SessionEvent): EchoMessage[] {
    if (e.type === 'note') {
      const n = e.note;
      if (n.kind !== 'note' || n.confidence < this.options.minConfidence) return [];
      const midi = n.midi + this.options.shift;
      if (midi < 0 || midi > 127) return [];
      const out = this.stop();
      this.sounding = { midi, since: n.time, peak: -120 };
      return [...out, { type: 'on', midi, velocity: velocityOf(n.levelDb), playedAt: n.time }];
    }
    if (e.type === 'level' && this.sounding) {
      const s = this.sounding;
      s.peak = Math.max(s.peak, e.rmsDb);
      if (e.time - s.since > MIN_SECONDS && (e.rmsDb < s.peak - RELEASE_DB || e.rmsDb < SILENCE_DB)) return this.stop();
    }
    return [];
  }

  stop(): EchoMessage[] {
    const s = this.sounding;
    this.sounding = null;
    return s ? [{ type: 'off', midi: s.midi }] : [];
  }
}

/** Quiet picking to hard picking, -48 to -12 dB, becomes 25 to 120. */
export const velocityOf = (levelDb: number): number => Math.round(Math.max(1, Math.min(127, 25 + ((levelDb + 48) / 36) * 95)));

/** The three bytes a MIDI port wants. Channel 1. */
export const midiBytes = (m: EchoMessage): number[] => (m.type === 'on' ? [0x90, m.midi, m.velocity] : [0x80, m.midi, 0]);
export const ALL_NOTES_OFF = [0xb0, 123, 0];
