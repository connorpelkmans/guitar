/** Pedals that don't distort: dynamics, wah, octave, equalizer. */
import type { Control } from './catalog';
import { Biquad, Sweeper, highPass, lowPass, type OnePole } from './filters';
import { audioTaper, dbToGain, soft, sweep } from './math';
import { MonoUnit, Unit, type Bus } from './unit';

const pace = (seconds: number, fs: number): number => 1 - Math.exp(-1 / (seconds * fs));

/** Turns loud notes down by five sixths of what they are too loud, then everything up. */
export class EvenKeel extends MonoUnit {
  private level = 0;
  private up = 0.1;
  private readonly down: number;
  private threshold = 0.02;
  private makeup = 1;
  private readonly tone: OnePole;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.down = pace(0.32, fs);
    this.tone = lowPass(fs, 9000);
  }
  protected turned(): void {
    const s = this.knob('sustain');
    this.threshold = dbToGain(-22 - 26 * s);
    this.up = pace(sweep(this.knob('attack'), 0.0008, 0.03), this.fs);
    // Notes at a normal loudness of -15 dB come out as loud as they went in.
    this.makeup = Math.pow(dbToGain(-15) / this.threshold, 5 / 6) * audioTaper(this.knob('level')) * 5.4;
  }
  protected mono(x: Float32Array, n: number): void {
    const { up, down, threshold, makeup, tone } = this;
    let { level } = this;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(x[i]);
      level += (a - level) * (a > level ? up : down);
      const g = level > threshold ? Math.pow(threshold / level, 5 / 6) : 1;
      x[i] = 1.6 * soft((tone.run(x[i]) * g * makeup) / 1.6);
    }
    this.level = level;
  }
  protected reset(): void {
    this.level = 0;
    this.tone.reset();
  }
}

/** Opens at the threshold, closes six decibels below it, so it doesn't flutter on a fading note. */
export class HushGate extends MonoUnit {
  private level = 0;
  private gain = 0;
  private open = false;
  private hold = 0;
  private threshold = 0.001;
  private close = 0.001;
  private readonly quick: number;
  private readonly slow: number;
  private readonly attack: number;
  private readonly hum: OnePole;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.quick = pace(0.001, fs);
    this.slow = pace(0.025, fs);
    this.attack = pace(0.0007, fs);
    this.hum = highPass(fs, 70);
  }
  protected turned(): void {
    this.threshold = dbToGain(-76 + 48 * this.knob('threshold'));
    this.close = pace(sweep(this.knob('decay'), 0.012, 0.6), this.fs);
  }
  protected mono(x: Float32Array, n: number): void {
    const { quick, slow, attack, close, threshold, hum } = this;
    let { level, gain, open, hold } = this;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(hum.run(x[i]));
      level += (a - level) * (a > level ? quick : slow);
      if (level > threshold) {
        open = true;
        hold = 0;
      } else if (level < threshold * 0.5 && ++hold > this.fs * 0.015) open = false;
      gain += open ? (1 - gain) * attack : -gain * close;
      if (gain < 1e-5) gain = 1e-5;
      x[i] *= gain;
    }
    this.level = level;
    this.gain = gain;
    this.open = open;
    this.hold = hold;
  }
  protected reset(): void {
    this.level = this.gain = this.hold = 0;
    this.open = false;
    this.hum.reset();
  }
}

/** A narrow band that moves between 350 Hz and 2.2 kHz, with your foot's place or with how hard you pick. */
export class StreetWah extends MonoUnit {
  private readonly f: Sweeper;
  private level = 0;
  private place = 0;
  private q = 5;
  private readonly up: number;
  private readonly down: number;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.f = new Sweeper(fs);
    this.up = pace(0.006, fs);
    this.down = pace(0.16, fs);
  }
  protected turned(): void {
    this.q = 2.2 + 7 * this.knob('q');
  }
  protected mono(x: Float32Array, n: number): void {
    const auto = this.pick('mode') === 0;
    const rest = this.knob('position');
    const sense = dbToGain(-4 + 34 * this.knob('sense'));
    const { f, q, up, down } = this;
    let { level, place } = this;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(x[i]);
      level += (a - level) * (a > level ? up : down);
      if ((i & 7) === 0) {
        const to = auto ? Math.min(1, rest * 0.5 + soft(level * sense * 0.35)) : rest;
        place += (to - place) * 0.08;
        f.tune(sweep(place, 350, 2200), q);
      }
      f.run(x[i]);
      // Mostly the vowel, with a little of the low end that a real one also lets through.
      x[i] = f.band * (2.5 / Math.sqrt(q)) + f.low * 0.12;
    }
    this.level = level;
    this.place = place;
  }
  protected reset(): void {
    this.level = 0;
    this.place = this.knob('position');
    this.f.reset();
  }
}

/** Counts the waves of the fundamental and flips its sign every one or two of them: one and two octaves lower. */
export class LowTide extends MonoUnit {
  private readonly find: Biquad[];
  private readonly round: Biquad[];
  private high = false;
  private one = 1;
  private two = 1;
  private level = 0;
  private readonly up: number;
  private readonly down: number;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.find = [new Biquad(fs, 'high', 60), new Biquad(fs, 'low', 260), new Biquad(fs, 'low', 260)];
    this.round = [new Biquad(fs, 'low', 420), new Biquad(fs, 'low', 240)];
    this.up = pace(0.002, fs);
    this.down = pace(0.05, fs);
  }
  protected turned(): void {}
  protected mono(x: Float32Array, n: number): void {
    const a = audioTaper(this.knob('one')) * 5;
    const b = audioTaper(this.knob('two')) * 6;
    const direct = audioTaper(this.knob('direct')) * 2.8;
    const [f0, f1, f2] = this.find;
    const [r1, r2] = this.round;
    for (let i = 0; i < n; i++) {
      const v = f2.run(f1.run(f0.run(x[i])));
      const m = Math.abs(v);
      this.level += (m - this.level) * (m > this.level ? this.up : this.down);
      const edge = this.level * 0.3 + 1e-5;
      if (!this.high && v > edge) {
        this.high = true;
        this.one = -this.one;
        if (this.one > 0) this.two = -this.two;
      } else if (this.high && v < -edge) this.high = false;
      // Rectifying first keeps the lower octaves from falling apart when the sign flips.
      x[i] = x[i] * direct + r1.run(m * this.one) * a + r2.run(m * this.two) * b;
    }
  }
  protected reset(): void {
    this.level = 0;
    this.high = false;
    this.one = this.two = 1;
    for (const f of [...this.find, ...this.round]) f.reset();
  }
}

const BANDS = [100, 200, 400, 800, 1600, 3200, 6400];
export class SevenSliders extends Unit {
  private readonly left: Biquad[];
  private readonly right: Biquad[];
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.left = BANDS.map((hz) => new Biquad(fs, 'peak', hz));
    this.right = BANDS.map((hz) => new Biquad(fs, 'peak', hz));
  }
  protected turned(): void {
    BANDS.forEach((hz, i) => {
      const db = (this.knob(`b${i}`) - 0.5) * 30;
      this.left[i].tune(hz, 1.1, db);
      this.right[i].tune(hz, 1.1, db);
    });
    this.gain = dbToGain((this.knob('level') - 0.5) * 30);
  }
  protected process(bus: Bus, n: number): void {
    for (const f of this.left) f.block(bus.l, n);
    if (bus.wide) for (const f of this.right) f.block(bus.r, n);
    for (let i = 0; i < n; i++) {
      bus.l[i] *= this.gain;
      if (bus.wide) bus.r[i] *= this.gain;
    }
  }
  protected reset(): void {
    for (const f of [...this.left, ...this.right]) f.reset();
  }
}
