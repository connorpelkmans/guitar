/**
 * Simulated guitar plugged into the same capture path as a real one. Everything after the input
 * (worklet, worker, detection, feedback) is identical, so the whole app can be used and tested
 * without an instrument.
 */
import { Rng } from '../engine/rng';
import { addNoiseBed, makeGuitar, type SimGuitar, type SimNote } from '../engine/sim/guitar';
import { renderAsync } from './render';

/** Simulated round trip of an audio interface, so timing calibration has something to find. */
export const SIM_LATENCY = 0.018;
const SIM_GUITAR = 2024;

export class SimInput {
  readonly output: GainNode;
  readonly guitar: SimGuitar;
  private readonly delay: DelayNode;
  private readonly bus: GainNode;
  private readonly strings: { gain: GainNode; source: AudioBufferSourceNode; start: number }[][] = [[], [], [], [], [], []];
  private seed = 1;
  /** Goes up when everything is silenced, so late renders of old notes are dropped. */
  private turn = 0;
  private noise: AudioBufferSourceNode | null = null;

  constructor(private readonly ctx: AudioContext, opts: { guitar?: number; gainDb?: number; latency?: number } = {}) {
    this.guitar = makeGuitar(opts.guitar ?? SIM_GUITAR);
    this.guitar.gainDb = opts.gainDb ?? -3;
    this.output = ctx.createGain();
    this.delay = ctx.createDelay(0.5);
    this.delay.delayTime.value = opts.latency ?? SIM_LATENCY;
    this.bus = ctx.createGain();
    this.bus.connect(this.delay).connect(this.output);
  }

  start(): void {
    if (this.noise) return;
    const bed = new Float32Array(this.ctx.sampleRate * 4);
    addNoiseBed(bed, this.guitar, this.ctx.sampleRate, new Rng(9));
    // Hum has to line up at the loop point: 4 s holds whole cycles of 50 and 60 Hz.
    this.noise = this.ctx.createBufferSource();
    this.noise.buffer = this.toBuffer(bed);
    this.noise.loop = true;
    this.noise.connect(this.bus);
    this.noise.start();
  }

  stop(): void {
    this.silence();
    this.noise?.stop();
    this.noise = null;
  }

  /** Direct, undelayed signal for listening. */
  get monitor(): AudioNode {
    return this.bus;
  }

  private toBuffer(x: Float32Array<ArrayBuffer>): AudioBuffer {
    const b = this.ctx.createBuffer(1, x.length, this.ctx.sampleRate);
    b.getChannelData(0).set(x);
    return b;
  }

  /**
   * Play notes; their times count from `at` (audio clock), or from as soon as everything is
   * rendered. Notes on one string that slide, hammer or pull off belong to one pluck and are
   * rendered together. Notes whose moment has already passed are left out.
   */
  play(all: readonly SimNote[], at?: number, ringSeconds = 3): void {
    const notes = at === undefined ? all : all.filter((n) => at + n.time > this.ctx.currentTime - 0.02);
    const jobs: { string: number; time: number; audio: Promise<Float32Array<ArrayBuffer>> }[] = [];
    for (let s = 0; s < 6; s++) {
      const own = notes.filter((n) => n.string === s).sort((a, b) => a.time - b.time);
      let group: SimNote[] = [];
      const flush = (next: number | null): void => {
        if (group.length === 0) return;
        const t0 = group[0].time;
        const last = group[group.length - 1];
        const tail = last.duration !== undefined ? last.duration + 0.25 : ringSeconds;
        const seconds = Math.min(last.time - t0 + tail, next !== null ? next - t0 + 0.02 : Infinity);
        jobs.push({
          string: s,
          time: t0,
          audio: renderAsync(this.guitar, group.map((n) => ({ ...n, time: n.time - t0 })), {
            sampleRate: this.ctx.sampleRate,
            seconds: Math.max(0.05, seconds),
            seed: this.seed++,
            noise: false,
          }),
        });
        group = [];
      };
      for (const n of own) {
        if (!n.articulation || n.articulation === 'pluck') flush(n.time);
        group.push(n);
      }
      flush(null);
    }
    const turn = this.turn;
    if (at !== undefined) {
      jobs.sort((a, b) => a.time - b.time);
      for (const j of jobs) void j.audio.then((x) => turn === this.turn && this.schedule(j.string, x, at + j.time));
      return;
    }
    // A strum only sounds like one if all its strings are ready before the first one starts.
    void Promise.all(jobs.map((j) => j.audio)).then((all) => {
      if (turn !== this.turn) return;
      const start = this.ctx.currentTime + 0.03;
      jobs.forEach((j, i) => this.schedule(j.string, all[i], start + j.time));
    });
  }

  private schedule(string: number, audio: Float32Array<ArrayBuffer>, at: number): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.toBuffer(audio);
    const gain = this.ctx.createGain();
    source.connect(gain).connect(this.bus);
    const start = Math.max(at, this.ctx.currentTime);
    source.start(start);
    for (const v of this.strings[string]) {
      if (v.start < start) {
        // A string can only do one thing at a time: the new pluck stops the old note.
        v.gain.gain.setTargetAtTime(0, start, 0.0015);
        v.source.stop(start + 0.03);
      }
    }
    const voice = { gain, source, start };
    this.strings[string].push(voice);
    source.onended = () => {
      this.strings[string] = this.strings[string].filter((v) => v !== voice);
      gain.disconnect();
    };
  }

  silence(): void {
    this.turn++;
    for (const list of this.strings) {
      for (const v of list) {
        v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
        try {
          v.source.stop(this.ctx.currentTime + 0.08);
        } catch {
          // Already stopped.
        }
      }
    }
  }
}
