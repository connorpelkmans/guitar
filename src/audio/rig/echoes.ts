/** Delays and reverbs. */
import type { Control } from './catalog';
import { Biquad, DelayLine, highPass, lowPass, type OnePole } from './filters';
import { Rng } from '../../engine/rng';
import { audioTaper, soft, sweep } from './math';
import { Wave } from './motion';
import { Unit, type Bus } from './unit';

/** Moves the reading place gently, so turning the time knob bends the pitch as on a real one instead of clicking. */
class Glide {
  now = 0;
  constructor(private readonly k: number) {}
  to(want: number): number {
    if (this.now === 0) this.now = want;
    return (this.now += (want - this.now) * this.k);
  }
}

/** Bucket brigade delay: every trip through the chip takes some treble away. */
export class MidnightEcho extends Unit {
  private readonly line: DelayLine;
  private readonly dull: Biquad[];
  private readonly bass: OnePole;
  private readonly wave: Wave;
  private readonly place: Glide;
  private time = 0;
  private again = 0;
  private mix = 0;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.line = new DelayLine(fs * 0.7);
    this.dull = [new Biquad(fs, 'low', 2700, 0.62), new Biquad(fs, 'low', 3600, 0.62)];
    this.bass = highPass(fs, 75);
    this.wave = new Wave(fs);
    this.wave.rate(0.9);
    this.place = new Glide(1 / (0.07 * fs));
  }
  protected turned(): void {
    this.time = sweep(this.knob('time'), 0.02, 0.6) * this.fs;
    this.again = 1.08 * this.knob('repeats');
    this.mix = audioTaper(this.knob('mix')) * 2.2;
  }
  protected process(bus: Bus, n: number): void {
    const drift = this.pick('drift') === 1 ? 0.0011 * this.fs : 0;
    const [a, b] = this.dull;
    for (let i = 0; i < n; i++) {
      const wet = this.line.smooth(Math.max(4, this.place.to(this.time) + drift * this.wave.sine()));
      const dry = bus.wide ? 0.5 * (bus.l[i] + bus.r[i]) : bus.l[i];
      this.line.write(b.run(a.run(this.bass.run(soft(dry + this.again * wet)))));
      bus.l[i] += wet * this.mix;
      if (bus.wide) bus.r[i] += wet * this.mix;
    }
  }
  protected reset(): void {
    for (const f of [this.line, ...this.dull, this.bass]) f.reset();
  }
}

export class MirrorDelay extends Unit {
  private readonly lines: DelayLine[];
  private readonly top: OnePole[];
  private readonly place: Glide;
  private time = 0;
  private again = 0;
  private mix = 0;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.lines = [new DelayLine(fs * 1.05), new DelayLine(fs * 1.05)];
    this.top = [lowPass(fs, 9500), lowPass(fs, 9500)];
    this.place = new Glide(1 / (0.05 * fs));
  }
  protected turned(): void {
    this.time = sweep(this.knob('time'), 0.05, 1) * this.fs;
    this.again = 0.97 * this.knob('repeats');
    this.mix = audioTaper(this.knob('mix')) * 2.2;
  }
  protected process(bus: Bus, n: number): void {
    const wide = this.pick('wide') === 1 && bus.stereo;
    const [a, b] = this.lines;
    const [ta, tb] = this.top;
    for (let i = 0; i < n; i++) {
      const d = this.place.to(this.time);
      const one = a.smooth(d);
      const two = b.smooth(d);
      const l = bus.l[i];
      const r = bus.wide ? bus.r[i] : l;
      if (wide) {
        // Left, right, left: each side feeds the other.
        a.write(ta.run(1.5 * soft((0.5 * (l + r) + two * this.again) / 1.5)));
        b.write(tb.run(one * this.again));
        bus.l[i] = l + one * this.mix;
        bus.r[i] = r + (two / Math.max(0.3, this.again)) * this.mix * 0.8;
      } else {
        a.write(ta.run(1.5 * soft((l + one * this.again) / 1.5)));
        b.write(bus.wide ? tb.run(1.5 * soft((r + two * this.again) / 1.5)) : 0);
        bus.l[i] = l + one * this.mix;
        if (bus.wide) bus.r[i] = r + two * this.mix;
      }
    }
    if (wide) bus.wide = true;
  }
  protected reset(): void {
    for (const f of [...this.lines, ...this.top]) f.reset();
  }
}

const HEADS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 1, 1]];
/** Tape loop: three heads in a row, a motor that wavers, and a tape that rounds off what is too loud. */
export class TapeStation extends Unit {
  private readonly line: DelayLine;
  private readonly bass: OnePole;
  private readonly dull: Biquad;
  private readonly wow: Wave;
  private readonly flutter: Wave;
  private readonly place: Glide;
  private time = 0;
  private again = 0;
  private mix = 0;
  private waver = 0;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.line = new DelayLine(fs * 0.75);
    this.bass = highPass(fs, 110);
    this.dull = new Biquad(fs, 'low', 4500, 0.6);
    this.wow = new Wave(fs);
    this.wow.rate(0.7);
    this.flutter = new Wave(fs, 0.3);
    this.flutter.rate(6.3);
    this.place = new Glide(1 / (0.16 * fs));
  }
  protected turned(): void {
    // A faster motor brings the repeats closer together.
    this.time = sweep(this.knob('time'), 0.23, 0.069) * this.fs;
    this.again = 1.05 * this.knob('repeats');
    this.mix = audioTaper(this.knob('mix')) * 2.2;
    this.waver = 0.0005 + 0.0055 * this.knob('age') ** 2;
    this.dull.tune(sweep(this.knob('age'), 7000, 2400), 0.6);
  }
  protected process(bus: Bus, n: number): void {
    const [h1, h2, h3] = HEADS[this.pick('heads')] ?? HEADS[0];
    const share = 1 / Math.sqrt(h1 + h2 + h3);
    for (let i = 0; i < n; i++) {
      const speed = 1 + this.waver * (this.wow.sine() + 0.35 * this.flutter.sine());
      const d = this.place.to(this.time) * speed;
      const wet = share * ((h1 ? this.line.smooth(d) : 0) + (h2 ? this.line.smooth(d * 1.95) : 0) + (h3 ? this.line.smooth(d * 2.92) : 0));
      const dry = bus.wide ? 0.5 * (bus.l[i] + bus.r[i]) : bus.l[i];
      this.line.write(this.dull.run(0.8 * soft(this.bass.run(dry + wet * this.again) / 0.8)));
      bus.l[i] += wet * this.mix;
      if (bus.wide) bus.r[i] += wet * this.mix;
    }
  }
  protected reset(): void {
    for (const f of [this.line, this.bass, this.dull]) f.reset();
  }
}

/**
 * Two springs. In a coiled wire low notes run faster than high ones, which smears every echo into a chirp: a long
 * chain of all-pass filters does the same (Välimäki, Parker and Abel, "Parametric Spring Reverberation Effect").
 */
export class SpringTank {
  private static readonly LINKS = 54;
  private readonly links: Float64Array[];
  private readonly k: number;
  private at = 0;
  private readonly lines: DelayLine[];
  private readonly top: Biquad[];
  private readonly in: Biquad[];
  private readonly lengths: number[];
  private readonly ends = new Float64Array(2);
  back = 0.72;
  constructor(fs: number) {
    // The chain works below fs / 2k: about 4.8 kHz, where a real tank ends too.
    this.k = Math.max(1, Math.round(fs / 9600));
    this.links = [0, 1].map(() => new Float64Array(SpringTank.LINKS * this.k));
    this.lengths = [0.0287 * fs, 0.0369 * fs];
    this.lines = this.lengths.map((d) => new DelayLine(d + 8));
    this.top = [new Biquad(fs, 'low', 3900, 0.7), new Biquad(fs, 'low', 3400, 0.7)];
    this.in = [new Biquad(fs, 'high', 170), new Biquad(fs, 'low', 4200)];
  }
  /** The two ends, to be used as left and right. */
  readonly out = new Float64Array(2);
  run(x: number): void {
    const v = this.in[1].run(this.in[0].run(x));
    const { k, ends } = this;
    this.at = (this.at + 1) % k;
    for (let s = 0; s < 2; s++) {
      const z = this.links[s];
      const a = s ? 0.6 : 0.64;
      let y = v - this.back * ends[s];
      for (let p = this.at; p < z.length; p += k) {
        const w = a * y + z[p];
        z[p] = y - a * w;
        y = w;
      }
      ends[s] = this.top[s].run(this.lines[s].read(this.lengths[s]));
      this.lines[s].write(y);
      this.out[s] = ends[s];
    }
  }
  reset(): void {
    for (const z of this.links) z.fill(0);
    for (const f of [...this.lines, ...this.top, ...this.in]) f.reset();
    this.ends.fill(0);
    this.out.fill(0);
  }
}

/** Eight delays that all feed each other, each losing treble as it goes round: a room without walls to draw. */
class Space {
  private static readonly SIZE = 8;
  private readonly lines: DelayLine[];
  private readonly length: Float64Array;
  private readonly gain = new Float64Array(Space.SIZE);
  private readonly dull: OnePole[];
  private readonly v = new Float64Array(Space.SIZE);
  private readonly smear: { line: DelayLine; d: number }[];
  private readonly wave: Wave;
  private readonly early: number;
  private readonly wait: DelayLine;
  readonly out = new Float64Array(2);
  constructor(private readonly fs: number, shortest: number, longest: number, before: number) {
    const rng = new Rng(31);
    this.length = Float64Array.from({ length: Space.SIZE }, (_, i) => Math.round(sweep(i / (Space.SIZE - 1), shortest, longest) * fs * rng.range(0.96, 1.04)));
    this.lines = [...this.length].map((d) => new DelayLine(d + 40));
    this.dull = this.lines.map(() => lowPass(fs, 5000));
    this.smear = [0.0041, 0.0067, 0.0109, 0.0149].map((s) => ({ line: new DelayLine(s * fs + 8), d: Math.round(s * fs) }));
    this.wave = new Wave(fs);
    this.wave.rate(0.43);
    this.early = before * fs;
    this.wait = new DelayLine(this.early + 8);
  }
  turn(seconds: number, treble: number): void {
    for (let i = 0; i < Space.SIZE; i++) {
      this.gain[i] = Math.pow(10, (-3 * this.length[i]) / (seconds * this.fs));
      this.dull[i].tune(treble);
    }
  }
  run(x: number): void {
    this.wait.write(x);
    let v = this.wait.read(this.early);
    for (const { line, d } of this.smear) {
      const old = line.read(d - 1);
      const w = v - 0.6 * old;
      line.write(w);
      v = 0.6 * w + old;
    }
    const m = this.wave.sine() * 6;
    let sum = 0;
    let l = 0;
    let r = 0;
    for (let i = 0; i < Space.SIZE; i++) {
      // Two of the delays breathe a little, so the tail doesn't ring like metal.
      const y = this.dull[i].run(this.lines[i].read(this.length[i] + (i === 2 ? m : i === 5 ? -m : 0))) * this.gain[i];
      this.v[i] = y;
      sum += y;
      const s = i & 2 ? -1 : 1;
      if (i & 1) r += s * y;
      else l += s * y;
    }
    sum *= 2 / Space.SIZE;
    for (let i = 0; i < Space.SIZE; i++) this.lines[i].write(this.v[i] - sum + (i & 1 ? v : -v) * 0.35);
    this.out[0] = l;
    this.out[1] = r;
  }
  reset(): void {
    for (const f of [...this.lines, ...this.dull, ...this.smear.map((s) => s.line), this.wait]) f.reset();
  }
}

export class OpenAir extends Unit {
  private readonly room: Space;
  private readonly hall: Space;
  private readonly spring: SpringTank;
  private readonly low: OnePole;
  private readonly tone: Biquad[];
  private mix = 0;
  private dry = 1;
  private was = -1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.room = new Space(fs, 0.0113, 0.0337, 0.004);
    this.hall = new Space(fs, 0.0371, 0.0893, 0.022);
    this.spring = new SpringTank(fs);
    this.low = highPass(fs, 130);
    this.tone = [new Biquad(fs, 'high-shelf', 2200, 0.6), new Biquad(fs, 'high-shelf', 2200, 0.6)];
  }
  protected turned(): void {
    const type = this.pick('type');
    if (type !== this.was) {
      this.room.reset();
      this.hall.reset();
      this.spring.reset();
      this.was = type;
    }
    const d = this.knob('decay');
    const t = this.knob('tone');
    this.room.turn(sweep(d, 0.25, 1.4), sweep(t, 1800, 9000));
    this.hall.turn(sweep(d, 0.9, 7), sweep(t, 1500, 8000));
    this.spring.back = 0.45 + 0.42 * d;
    for (const f of this.tone) f.tune(2200, 0.6, (t - 0.5) * 14);
    const m = this.knob('mix');
    this.mix = audioTaper(m) * [2.4, 2.1, 3.2][type];
    this.dry = 1 - 0.35 * m * m;
  }
  protected process(bus: Bus, n: number): void {
    const space = [this.room, this.hall, this.spring][this.was];
    for (let i = 0; i < n; i++) {
      const l = bus.l[i];
      const r = bus.wide ? bus.r[i] : l;
      space.run(this.low.run(0.5 * (l + r)));
      const a = this.tone[0].run(space.out[0]) * this.mix;
      const b = this.tone[1].run(space.out[1]) * this.mix;
      if (bus.stereo) {
        bus.l[i] = l * this.dry + a;
        bus.r[i] = r * this.dry + b;
      } else bus.l[i] = l * this.dry + 0.7 * (a + b);
    }
    if (bus.stereo) bus.wide = true;
  }
  protected reset(): void {
    this.room.reset();
    this.hall.reset();
    this.spring.reset();
    this.low.reset();
    for (const f of this.tone) f.reset();
  }
}
