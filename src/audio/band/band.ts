/** Plays backing events on the audio clock. Everything is generated (voices.ts), nothing is sampled. */
import { isBass, type BandEvent, type DrumSound, type ToneSound } from '../../coach/backing';
import { Rng } from '../../engine/rng';
import { toneAsync } from '../render';
import { levelOf } from './levels';
import { RELEASE, drum, isDrum, roomFor, tone } from './voices';

const MIX = 0.55;
const HEADROOM = 2;
/** Rounds off the highest peaks instead of cutting them, without the delay a compressor has. */
const soft = (x: number): number => (Math.abs(x) <= 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((Math.abs(x) - 0.6) / 0.35)));
/** How far each sound sits back in the room, and where from left to right. */
const ROOM: Partial<Record<ToneSound | DrumSound, number>> = { pad: 0.35, voice: 0.4, pluck: 0.35, keys: 0.22, clap: 0.22, snap: 0.3, 'big-snare': 0.15, crash: 0.15 };

export class Band {
  /** Volume: 1 is the band as it should be. */
  readonly output: GainNode;
  private readonly mix: GainNode;
  /** Synths, pushed down by the bass drum in some styles. */
  private readonly music: GainNode;
  private readonly send: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly asked = new Set<string>();
  private live = new Set<AudioScheduledSourceNode>();

  constructor(private readonly ctx: AudioContext, private readonly pump = false) {
    this.output = ctx.createGain();
    this.mix = ctx.createGain();
    this.mix.gain.value = MIX / HEADROOM;
    const round = ctx.createWaveShaper();
    round.curve = Float32Array.from({ length: 2049 }, (_, i) => soft(((i - 1024) / 1024) * HEADROOM));
    this.mix.connect(round).connect(this.output);
    this.music = ctx.createGain();
    this.music.connect(this.mix);
    this.send = ctx.createGain();
    const room = ctx.createConvolver();
    room.buffer = this.room();
    this.send.connect(room).connect(this.mix);
  }

  private room(): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const n = Math.round(sr * 1.5);
    const b = this.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const rng = new Rng(77 + c);
      const x = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        low += (rng.next() * 2 - 1 - low) * (0.25 + 0.4 * Math.exp(-t / 0.2));
        x[i] = t < 0.012 ? 0 : low * Math.exp(-t / 0.32);
      }
    }
    return b;
  }

  private keep(node: AudioScheduledSourceNode): void {
    this.live.add(node);
    node.onended = () => this.live.delete(node);
  }

  private store(key: string, x: Float32Array<ArrayBuffer>): AudioBuffer {
    const b = this.ctx.createBuffer(1, x.length, this.ctx.sampleRate);
    b.copyToChannel(x, 0);
    this.buffers.set(key, b);
    return b;
  }

  /** Makes all sounds a piece needs ahead of time, off the main thread. */
  prepare(events: readonly BandEvent[], rate = 1): Promise<void> {
    const jobs: Promise<unknown>[] = [];
    for (const e of events) {
      if (isDrum(e.sound) || e.sound === 'bass') continue;
      const sound = e.sound;
      const seconds = roomFor(sound, (e.duration ?? 0.2) / rate);
      const key = `${sound}:${e.midi}:${seconds}`;
      if (this.asked.has(key)) continue;
      this.asked.add(key);
      jobs.push(toneAsync(sound, e.midi ?? 60, seconds, this.ctx.sampleRate).then((x) => this.buffers.has(key) || this.store(key, x)));
    }
    return Promise.all(jobs).then(() => undefined);
  }

  /** `at` and `duration` in seconds on the audio clock. */
  play(e: BandEvent, at: number, duration = 0.2): void {
    const { ctx } = this;
    const gain = ctx.createGain();
    if (e.sound === 'bass') {
      gain.connect(this.mix);
      this.pickedBass(e, gain, at, duration);
      return;
    }
    const src = ctx.createBufferSource();
    if (isDrum(e.sound)) {
      src.buffer = this.buffers.get(e.sound) ?? this.store(e.sound, drum(e.sound, ctx.sampleRate));
      gain.gain.value = e.gain * levelOf(e.sound);
      gain.connect(this.mix);
      if (e.sound === 'kick' && this.pump) {
        this.music.gain.setTargetAtTime(0.3, at, 0.006);
        this.music.gain.setTargetAtTime(1, at + 0.07, 0.085);
      }
    } else {
      const seconds = roomFor(e.sound, duration);
      const key = `${e.sound}:${e.midi}:${seconds}`;
      src.buffer = this.buffers.get(key) ?? this.store(key, tone(e.sound, e.midi ?? 60, seconds, ctx.sampleRate));
      gain.gain.setValueAtTime(e.gain * levelOf(e.sound), at);
      gain.gain.setTargetAtTime(0, at + duration, RELEASE[e.sound] / 3.5);
      if (isBass(e.sound)) gain.connect(this.mix);
      else {
        // Chord notes spread out a little from left to right.
        const pan = ctx.createStereoPanner();
        pan.pan.value = e.sound === 'voice' ? 0 : (((e.midi ?? 60) * 5) % 7) / 6 - 0.5;
        gain.connect(pan).connect(this.music);
      }
    }
    const far = ROOM[e.sound];
    if (far) {
      const back = ctx.createGain();
      back.gain.value = far;
      gain.connect(back).connect(this.send);
    }
    src.connect(gain);
    src.start(at);
    if (!isDrum(e.sound)) src.stop(at + duration + RELEASE[e.sound] * 1.6);
    this.keep(src);
  }

  private pickedBass(e: BandEvent, gain: GainNode, at: number, duration: number): void {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const low = ctx.createBiquadFilter();
    const hz = 440 * Math.pow(2, ((e.midi ?? 33) - 69) / 12);
    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.value = hz;
    sub.frequency.value = hz;
    low.type = 'lowpass';
    low.frequency.setValueAtTime(hz * 9, at);
    low.frequency.exponentialRampToValueAtTime(hz * 3, at + 0.18);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(e.gain * 0.5, at + 0.006);
    gain.gain.setTargetAtTime(e.gain * 0.3, at + 0.02, 0.15);
    gain.gain.setTargetAtTime(0, at + duration, 0.03);
    osc.connect(low).connect(gain);
    sub.connect(gain);
    for (const o of [osc, sub]) {
      o.start(at);
      o.stop(at + duration + 0.2);
      this.keep(o);
    }
  }

  stop(): void {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        // Not started yet.
      }
      n.disconnect();
    }
    this.live.clear();
    this.music.gain.cancelScheduledValues(this.ctx.currentTime);
    this.music.gain.setValueAtTime(1, this.ctx.currentTime);
  }
}
