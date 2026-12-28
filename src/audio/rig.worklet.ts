/** Runs the tone rig on the audio thread: mono guitar in, two speakers out. */
import { RigSound } from './rig/rig';
import type { Rig } from './rig/state';

// What an AudioWorklet offers; TypeScript's DOM library leaves it out.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

/** What the rig reports about twenty times a second. */
export interface RigReport {
  /** Loudest samples since the last report. */
  input: number;
  output: number;
  /** Samples the rig itself needs. */
  delay: number;
}

const EVERY = Math.round(sampleRate / 20);
/** Echoes and reverbs have died away by then, so a rig without a guitar costs nothing. */
const SLEEP = sampleRate * 15;

class RigProcessor extends AudioWorkletProcessor {
  private readonly sound = new RigSound(sampleRate);
  private readonly spare = new Float32Array(1024);
  private since = 0;
  private quiet = SLEEP;
  private input = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<Rig | null>) => {
      if (e.data) this.sound.apply(e.data);
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const x = inputs[0]?.[0] ?? null;
    const [left, right] = outputs[0];
    const n = left.length;
    let loud = 0;
    if (x) for (let i = 0; i < n; i++) loud = Math.max(loud, Math.abs(x[i]));
    this.quiet = loud > 1e-6 ? 0 : this.quiet + n;
    this.input = Math.max(this.input, loud);
    // The outputs are silent unless something is written to them.
    if (this.quiet < SLEEP) this.sound.process(x, left, right ?? this.spare.subarray(0, n), n);
    this.since += n;
    if (this.since >= EVERY) {
      this.since = 0;
      this.port.postMessage({ input: this.input, output: this.sound.peak, delay: this.sound.delay } satisfies RigReport);
      this.input = this.sound.peak = 0;
    }
    return true;
  }
}

registerProcessor('rig-processor', RigProcessor);
