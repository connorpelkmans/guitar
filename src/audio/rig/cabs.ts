/**
 * Speakers. A guitar speaker is a strong filter: nothing much below 75 Hz or above 5 kHz, and a hump before the end.
 * These follow the shape of the response curves the makers publish, plus a few early reflections inside the box.
 */
import type { CabId } from './catalog';
import { Biquad, DelayLine, type BiquadKind } from './filters';
import type { Bus } from './unit';

type Point = [kind: BiquadKind, hz: number, q: number, db?: number];

const CURVES: Record<CabId, { points: Point[]; box: [ms: number, gain: number][] }> = {
  open112: { points: [['high', 82, 0.8], ['peak', 130, 0.9, 2], ['peak', 430, 0.9, -2], ['peak', 2600, 0.9, 4], ['low', 5200, 0.8], ['low', 6800, 0.6]], box: [[1.1, -0.18], [2.9, 0.1]] },
  open212: { points: [['high', 78, 0.8], ['peak', 420, 0.8, -3], ['peak', 1500, 1, 1], ['peak', 3300, 0.9, 4.5], ['low', 6400, 0.85], ['low', 7600, 0.6], ['low', 9000, 0.7]], box: [[0.9, -0.16], [2.4, 0.11]] },
  chime212: { points: [['high', 80, 0.8], ['peak', 350, 0.8, -1.5], ['peak', 1900, 1.2, 2], ['peak', 3600, 1, 6], ['low', 5900, 0.95], ['low', 7600, 0.6], ['low', 9500, 0.7]], box: [[0.7, -0.2], [1.9, 0.14]] },
  clean212: { points: [['high', 62, 0.75], ['peak', 480, 0.7, -2], ['peak', 2800, 0.8, 2.5], ['low', 7200, 0.75], ['low', 8600, 0.6], ['low', 9800, 0.7]], box: [[1.0, -0.1], [2.2, 0.07]] },
  green412: { points: [['high', 86, 0.9], ['peak', 125, 1.1, 3], ['peak', 420, 0.9, -2], ['peak', 1300, 1, 2], ['peak', 2500, 1.1, 4], ['low', 4700, 0.9], ['low', 5900, 0.65]], box: [[1.6, -0.2], [3.4, 0.13]] },
  scooped412: { points: [['high', 84, 0.95], ['peak', 115, 1.1, 4], ['peak', 480, 0.8, -4.5], ['peak', 3200, 1, 5.5], ['low', 5100, 0.95], ['low', 6500, 0.65]], box: [[1.5, -0.19], [3.1, 0.12]] },
  thick412: { points: [['high', 74, 0.9], ['peak', 120, 0.9, 4], ['peak', 700, 0.8, 1.5], ['peak', 2300, 1, 3.5], ['low', 4400, 0.85], ['low', 5600, 0.62]], box: [[1.8, -0.2], [3.7, 0.13]] },
  vintage412: { points: [['high', 82, 0.95], ['peak', 118, 1, 3.5], ['peak', 420, 0.9, -3], ['peak', 1500, 1.2, 1.5], ['peak', 2700, 1.3, 6], ['low', 5000, 0.95], ['low', 6300, 0.65]], box: [[1.6, -0.2], [3.2, 0.12]] },
  tight412: { points: [['high', 92, 1], ['peak', 125, 1.3, 3.5], ['peak', 380, 0.9, -4], ['peak', 2900, 1.1, 5], ['low', 5300, 0.95], ['low', 6600, 0.65]], box: [[1.4, -0.16], [2.8, 0.09]] },
};

class Side {
  readonly filters: Biquad[];
  private readonly mic: Biquad;
  private readonly line: DelayLine;
  constructor(fs: number, id: CabId) {
    this.filters = CURVES[id].points.map(([kind, hz, q, db]) => new Biquad(fs, kind, hz, q, db));
    this.mic = new Biquad(fs, 'high-shelf', 1900, 0.5);
    this.line = new DelayLine(fs * 0.006);
    this.taps = CURVES[id].box.map(([ms, gain]) => ({ d: ms * 0.001 * fs, gain }));
  }
  private readonly taps: { d: number; gain: number }[];
  /** 0 = at the edge of the cone, dark; 1 = in the middle, bright. */
  place(x: number): void {
    this.mic.tune(1900, 0.5, (x - 0.5) * 16);
  }
  block(x: Float32Array, n: number): void {
    const [a, b] = this.taps;
    for (let i = 0; i < n; i++) {
      this.line.write(x[i]);
      x[i] += a.gain * this.line.read(a.d) + b.gain * this.line.read(b.d);
    }
    for (const f of this.filters) f.block(x, n);
    this.mic.block(x, n);
  }
  reset(): void {
    for (const f of this.filters) f.reset();
    this.mic.reset();
    this.line.reset();
  }
}

export class Cab {
  private readonly left: Side;
  private readonly right: Side;
  private was = -1;
  constructor(fs: number, readonly id: CabId) {
    this.left = new Side(fs, id);
    this.right = new Side(fs, id);
  }
  run(bus: Bus, n: number, mic: number): void {
    if (mic !== this.was) {
      this.was = mic;
      this.left.place(mic);
      this.right.place(mic);
    }
    this.left.block(bus.l, n);
    if (bus.wide) this.right.block(bus.r, n);
  }
  reset(): void {
    this.left.reset();
    this.right.reset();
  }
}
