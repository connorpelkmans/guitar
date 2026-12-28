/** Phaser, chorus, flanger and tremolo. */
import type { Control } from './catalog';
import { DelayLine, highPass, lowPass, type OnePole } from './filters';
import { soft, sweep } from './math';
import { Unit, type Bus } from './unit';

/** Slow wave between -1 and 1. */
export class Wave {
  phase = 0;
  step = 0;
  constructor(private readonly fs: number, start = 0) {
    this.phase = start;
  }
  rate(hz: number): void {
    this.step = hz / this.fs;
  }
  triangle(): number {
    this.move();
    return this.phase < 0.5 ? 4 * this.phase - 1 : 3 - 4 * this.phase;
  }
  sine(): number {
    this.move();
    return Math.sin(2 * Math.PI * this.phase);
  }
  private move(): void {
    this.phase += this.step;
    if (this.phase >= 1) this.phase -= 1;
  }
}

/** Four all-pass stages: each turns the phase, and two notches wander through the sound. */
export class OrbitPhaser extends Unit {
  private readonly wave: Wave;
  private readonly z = [new Float64Array(4), new Float64Array(4)];
  private readonly last = new Float64Array(2);
  private back = 0;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.wave = new Wave(fs);
  }
  protected turned(): void {
    this.wave.rate(sweep(this.knob('speed'), 0.08, 8));
    this.back = this.pick('voice') === 1 ? 0.45 : 0;
  }
  protected process(bus: Bus, n: number): void {
    const sides = bus.wide ? 2 : 1;
    const { back, last } = this;
    for (let i = 0; i < n; i++) {
      const hz = sweep(0.5 + 0.5 * this.wave.triangle(), 230, 2600);
      const t = Math.tan((Math.PI * hz) / this.fs);
      const c = (t - 1) / (t + 1);
      for (let s = 0; s < sides; s++) {
        const x = s ? bus.r : bus.l;
        const z = this.z[s];
        let v = x[i] - back * last[s];
        for (let k = 0; k < 4; k++) {
          const y = c * v + z[k];
          z[k] = v - c * y;
          v = y;
        }
        last[s] = v;
        x[i] = 0.72 * (x[i] + v);
      }
    }
  }
  protected reset(): void {
    this.z[0].fill(0);
    this.z[1].fill(0);
    this.last.fill(0);
  }
}

/** One delayed copy whose delay swings, on top of the dry sound. In stereo the copy is turned over on the right. */
export class LagoonChorus extends Unit {
  private readonly wave: Wave;
  private readonly line: DelayLine;
  private readonly dull: OnePole;
  private depth = 0;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.wave = new Wave(fs);
    this.line = new DelayLine(fs * 0.02);
    this.dull = lowPass(fs, 7000);
  }
  protected turned(): void {
    this.wave.rate(sweep(this.knob('rate'), 0.25, 5));
    // Depth is how far the pitch drifts, so faster waves swing less.
    this.depth = Math.min(3.6, (0.4 + 2.6 * this.knob('depth')) * Math.min(1, 0.7 / Math.sqrt(sweep(this.knob('rate'), 0.25, 5)))) * 0.001 * this.fs;
  }
  protected process(bus: Bus, n: number): void {
    const middle = 0.0062 * this.fs;
    for (let i = 0; i < n; i++) {
      const dry = bus.wide ? 0.5 * (bus.l[i] + bus.r[i]) : bus.l[i];
      this.line.write(this.dull.run(dry));
      const wet = this.line.smooth(middle + this.depth * this.wave.triangle());
      if (bus.stereo) {
        const r = bus.wide ? bus.r[i] : bus.l[i];
        bus.l[i] = 0.8 * (bus.l[i] + 0.85 * wet);
        bus.r[i] = 0.8 * (r - 0.85 * wet);
      } else bus.l[i] = 0.75 * (dry + 0.9 * wet);
    }
    if (bus.stereo) bus.wide = true;
  }
  protected reset(): void {
    this.line.reset();
    this.dull.reset();
  }
}

/** A very short delay that sweeps from half a millisecond to ten, fed back into itself. */
export class JetStream extends Unit {
  private readonly wave: Wave;
  private readonly lines: DelayLine[];
  private readonly dull: OnePole[];
  private readonly last = new Float64Array(2);
  private range = 0;
  private color = 0;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.wave = new Wave(fs);
    this.lines = [new DelayLine(fs * 0.02), new DelayLine(fs * 0.02)];
    this.dull = [lowPass(fs, 9000), lowPass(fs, 9000)];
  }
  protected turned(): void {
    this.wave.rate(sweep(this.knob('rate'), 0.05, 5));
    this.range = this.knob('range');
    this.color = 0.86 * this.knob('color');
  }
  protected process(bus: Bus, n: number): void {
    const sides = bus.wide ? 2 : 1;
    const { color, last } = this;
    for (let i = 0; i < n; i++) {
      const d = sweep(0.5 + 0.5 * this.wave.triangle() * this.range, 0.0006, 0.0095) * this.fs;
      for (let s = 0; s < sides; s++) {
        const x = s ? bus.r : bus.l;
        const line = this.lines[s];
        line.write(this.dull[s].run(x[i] - color * soft(last[s])));
        last[s] = line.smooth(d);
        x[i] = 0.68 * (x[i] - last[s]);
      }
    }
  }
  protected reset(): void {
    for (const f of [...this.lines, ...this.dull]) f.reset();
    this.last.fill(0);
  }
}

export class PulseTremolo extends Unit {
  private readonly wave: Wave;
  private readonly round: OnePole;
  private depth = 0;
  private edge = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.wave = new Wave(fs);
    this.round = lowPass(fs, 60);
  }
  protected turned(): void {
    this.wave.rate(sweep(this.knob('rate'), 1, 12));
    this.depth = this.knob('depth');
    this.edge = 0.3 + 14 * this.knob('wave') ** 2;
  }
  protected process(bus: Bus, n: number): void {
    const { edge, depth } = this;
    const full = soft(edge);
    for (let i = 0; i < n; i++) {
      const g = this.round.run(1 + depth * 0.12 - depth * (0.5 - (0.5 * soft(edge * this.wave.sine())) / full));
      bus.l[i] *= g;
      if (bus.wide) bus.r[i] *= g;
    }
  }
  protected reset(): void {
    this.round.reset();
  }
}

/** Dry in one speaker, a drifting copy in the other: the two only meet in the room. Built into the Crystal 120. */
export class TwoSpeakers {
  private readonly wave: Wave;
  private readonly line: DelayLine;
  private readonly dull: OnePole;
  private readonly low: OnePole;
  mode = 0;
  private depth = 0;
  constructor(private readonly fs: number) {
    this.wave = new Wave(fs);
    this.line = new DelayLine(fs * 0.02);
    this.dull = lowPass(fs, 9000);
    this.low = highPass(fs, 30);
  }
  turn(mode: number, speed: number, depth: number): void {
    this.mode = mode;
    // The chorus runs at its own fixed speed; the knobs belong to the vibrato.
    this.wave.rate(mode === 2 ? sweep(speed, 1, 8) : 0.62);
    this.depth = (mode === 2 ? 0.1 + 0.9 * depth : 1.7) * 0.001 * this.fs;
  }
  process(bus: Bus, n: number): void {
    if (this.mode === 0) return;
    for (let i = 0; i < n; i++) {
      this.line.write(this.dull.run(this.low.run(bus.l[i])));
      const wet = this.line.smooth(0.0052 * this.fs + this.depth * this.wave.triangle());
      if (bus.stereo) bus.r[i] = wet;
      if (this.mode === 2) bus.l[i] = bus.stereo ? bus.l[i] : wet;
    }
    if (bus.stereo) bus.wide = true;
  }
  reset(): void {
    this.line.reset();
    this.dull.reset();
    this.low.reset();
  }
}
