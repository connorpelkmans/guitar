/** Plays backing events: drums from noise and sines, a plain synth bass. Everything is generated. */
import type { BandEvent, BandSound } from '../coach/backing';
import { Rng } from '../engine/rng';

export class Band {
  readonly output: GainNode;
  private readonly buffers = new Map<BandSound, AudioBuffer>();
  private live = new Set<AudioScheduledSourceNode>();

  constructor(private readonly ctx: AudioContext) {
    this.output = ctx.createGain();
    this.output.gain.value = 0.55;
  }

  private drum(sound: BandSound): AudioBuffer {
    let b = this.buffers.get(sound);
    if (!b) {
      const sr = this.ctx.sampleRate;
      const x = drumSound(sound, sr);
      b = this.ctx.createBuffer(1, x.length, sr);
      b.copyToChannel(x, 0);
      this.buffers.set(sound, b);
    }
    return b;
  }

  private keep(node: AudioScheduledSourceNode): void {
    this.live.add(node);
    node.onended = () => this.live.delete(node);
  }

  /** `at` and `duration` in seconds on the audio clock. */
  play(e: BandEvent, at: number, duration = 0.2): void {
    const { ctx } = this;
    const gain = ctx.createGain();
    gain.connect(this.output);
    if (e.sound === 'bass') {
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
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.drum(e.sound);
    gain.gain.value = e.gain;
    src.connect(gain);
    src.start(at);
    this.keep(src);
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
  }
}

function drumSound(sound: BandSound, sr: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(sound.length * 97 + 5);
  const seconds = { kick: 0.32, snare: 0.22, hat: 0.06, 'open-hat': 0.34, ride: 0.4, shaker: 0.09, click: 0.05, accent: 0.05, bass: 0.1 }[sound];
  const n = Math.round(seconds * sr);
  const x = new Float32Array(n);
  let hp = 0;
  let last = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rng.next() * 2 - 1;
    // One-pole high-pass for metal sounds.
    hp = 0.72 * (hp + w - last);
    last = w;
    if (sound === 'kick') {
      phase += (2 * Math.PI * (46 + 110 * Math.exp(-t / 0.028))) / sr;
      x[i] = Math.sin(phase) * Math.exp(-t / 0.11) + w * 0.25 * Math.exp(-t / 0.003);
    } else if (sound === 'snare') {
      phase += (2 * Math.PI * (178 + 60 * Math.exp(-t / 0.02))) / sr;
      x[i] = 0.5 * Math.sin(phase) * Math.exp(-t / 0.05) + 0.75 * hp * Math.exp(-t / 0.075);
    } else if (sound === 'click' || sound === 'accent') {
      x[i] = Math.sin(2 * Math.PI * (sound === 'accent' ? 1760 : 1320) * t) * Math.exp(-t / 0.012);
    } else if (sound === 'shaker') {
      x[i] = hp * Math.sin(Math.min(1, t / 0.03) * Math.PI * 0.5) * Math.exp(-t / 0.03);
    } else {
      const decay = sound === 'hat' ? 0.016 : sound === 'open-hat' ? 0.12 : 0.16;
      const ring = Math.sin(2 * Math.PI * 5230 * t) * Math.sin(2 * Math.PI * 3417 * t);
      x[i] = (hp * 0.6 + (sound === 'ride' ? 0.5 : 0.25) * ring) * Math.exp(-t / decay);
    }
  }
  for (let i = 0; i < Math.min(n, 200); i++) x[n - 1 - i] *= i / 200;
  return x;
}
