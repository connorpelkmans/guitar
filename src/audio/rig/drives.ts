/**
 * Overdrives, distortions and fuzzes, built from the parts in the published schematics: which capacitor with which
 * resistor cuts the bass, where the diodes sit, how the tone control is wired.
 */
import type { Control } from './catalog';
import { Circuit, CircuitFilter, turnPot, type Part } from './circuit';
import { Biquad, highPass, lowPass, type OnePole } from './filters';
import { audioTaper, clamp, firm, germanium, lopsided, silicon, type Diodes } from './math';
import { DriveUnit } from './unit';

/** A resistor into two diodes to ground, with a capacitor beside them: hard clipping. */
class ToGround {
  private v = 0;
  private readonly c: number;
  private readonly g: number;
  constructor(fast: number, private readonly ohms: number, farads: number, private readonly diodes: Diodes) {
    this.c = farads * fast;
    this.g = this.c + 1 / ohms;
  }
  run(x: number): number {
    return (this.v = this.diodes.solve(this.g, x / this.ohms + this.c * this.v));
  }
  reset(): void {
    this.v = 0;
  }
}

/** Diodes in the feedback of an amplifier: they carry the input current together with a resistor and a capacitor. */
class InLoop {
  private v = 0;
  private readonly c: number;
  ohms = 1e5;
  constructor(fast: number, farads: number, private readonly diodes: Diodes) {
    this.c = farads * fast;
  }
  run(current: number): number {
    return (this.v = this.diodes.solve(this.c + 1 / this.ohms, current + this.c * this.v));
  }
  reset(): void {
    this.v = 0;
  }
}

/** Two filters, one for bass and one for treble, with the tone pot fading between them. Orange box and big fuzz. */
const fader = (lowOhms: number, lowFarads: number, highFarads: number, highOhms: number, pot: number, load: number): Part[] => [
  ['R', 1, 2, lowOhms], ['C', 2, 0, lowFarads], ['C', 1, 3, highFarads], ['R', 3, 0, highOhms],
  ['R', 3, 4, pot / 2], ['R', 4, 2, pot / 2], ['R', 4, 0, load],
];

const hz = (ohms: number, farads: number): number => 1 / (2 * Math.PI * ohms * farads);

/** Green overdrive: the op-amp only drives what lies above 720 Hz, and adds the untouched guitar to it. */
export class JadeDrive extends DriveUnit {
  private readonly bass: OnePole;
  private readonly loop: InLoop;
  private readonly tone: CircuitFilter;
  private readonly rumble: OnePole;
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.bass = highPass(this.fast, hz(4700, 47e-9));
    this.rumble = highPass(this.fast, 16);
    this.loop = new InLoop(this.fast, 51e-12, silicon());
    this.tone = new CircuitFilter(
      new Circuit([['R', 1, 2, 1000], ['C', 2, 0, 220e-9], ['R', 2, 0, 1e4], ['R', 3, 4, 1000], ['R', 3, 5, 1e4], ['R', 5, 2, 1e4], ['R', 5, 6, 220], ['C', 6, 0, 220e-9], ['op', 2, 3, 4]], 7, 4),
      this.fast,
    );
  }
  protected turned(): void {
    this.loop.ohms = 51e3 + 500e3 * audioTaper(this.knob('drive'));
    turnPot(this.tone.circuit, 4, 5, 20e3, this.knob('tone'));
    this.tone.refresh();
    this.gain = audioTaper(this.knob('level')) * 1.75;
  }
  protected drive(y: Float64Array, n: number): void {
    const { bass, loop, tone, rumble, gain } = this;
    for (let i = 0; i < n; i++) {
      const x = rumble.run(y[i]);
      y[i] = tone.run(x + loop.run(bass.run(x) / 4700)) * gain;
    }
  }
  protected quiet(): void {
    this.bass.reset();
    this.loop.reset();
    this.tone.reset();
    this.rumble.reset();
  }
}

/** Gold overdrive: a clean path next to a driven one with germanium diodes, traded against each other by one knob. */
export class GoldenMane extends DriveUnit {
  private readonly bass: OnePole;
  private readonly top: OnePole;
  private readonly clip: ToGround;
  private readonly shelf: Biquad;
  private readonly block: OnePole;
  private push = 1;
  private clean = 1;
  private dirty = 0;
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.bass = highPass(this.fast, 160);
    this.top = lowPass(this.fast, 3200);
    this.clip = new ToGround(this.fast, 1000, 10e-9, germanium());
    this.shelf = new Biquad(this.fast, 'high-shelf', 900, 0.6);
    this.block = highPass(this.fast, 20);
  }
  protected turned(): void {
    const g = this.knob('gain');
    this.push = 2 + 110 * audioTaper(g);
    this.clean = 1 - 0.55 * g;
    this.dirty = 0.35 + 0.75 * g;
    this.shelf.tune(900, 0.6, (this.knob('treble') - 0.5) * 26);
    this.gain = audioTaper(this.knob('level')) * 2;
  }
  protected drive(y: Float64Array, n: number): void {
    const { bass, top, clip, shelf, block, push, clean, dirty, gain } = this;
    for (let i = 0; i < n; i++) {
      const x = y[i];
      const d = clip.run(4.5 * firm((top.run(bass.run(x)) * push) / 4.5));
      y[i] = shelf.run(block.run(x * clean + d * dirty)) * gain;
    }
  }
  protected quiet(): void {
    for (const f of [this.bass, this.top, this.clip, this.shelf, this.block]) f.reset();
  }
}

/** Blue overdrive: two transistor stages that round off one after the other, turned by the same knob. */
export class DeltaBlue extends DriveUnit {
  private readonly f: OnePole[];
  private readonly shape: Biquad;
  private readonly body: Biquad;
  private readonly tone: Biquad;
  private a = 1;
  private b = 1;
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.f = [highPass(this.fast, 38), highPass(this.fast, 60), lowPass(this.fast, 9000), lowPass(this.fast, 7500), highPass(this.fast, 25)];
    this.shape = new Biquad(this.fast, 'peak', 520, 0.6, -5);
    this.body = new Biquad(this.fast, 'low-shelf', 110, 0.7, 3);
    this.tone = new Biquad(this.fast, 'high-shelf', 1100, 0.55);
  }
  protected turned(): void {
    const g = audioTaper(this.knob('gain'));
    this.a = 2.2 + 26 * g;
    this.b = 2 + 24 * g;
    this.tone.tune(1100, 0.55, (this.knob('tone') - 0.45) * 28);
    this.gain = audioTaper(this.knob('level')) * 0.62;
  }
  protected drive(y: Float64Array, n: number): void {
    const [h1, h2, l1, l2, h3] = this.f;
    const { shape, body, tone, a, b, gain } = this;
    for (let i = 0; i < n; i++) {
      const one = l1.run(lopsided(h1.run(y[i]) * a, 1.5, 0.9));
      const two = l2.run(lopsided(-h2.run(shape.run(one)) * b, 1.4, 0.8));
      y[i] = tone.run(body.run(h3.run(two))) * gain;
    }
  }
  protected quiet(): void {
    for (const f of [...this.f, this.shape, this.body, this.tone]) f.reset();
  }
}

/** Orange distortion: a transistor booster, an op-amp, then silicon diodes straight to ground. */
export class AmberDistortion extends DriveUnit {
  private readonly in: OnePole;
  private readonly mid: OnePole;
  private readonly top: OnePole;
  private readonly clip: ToGround;
  private readonly tone: CircuitFilter;
  private readonly out: OnePole;
  private push = 1;
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.in = highPass(this.fast, 33);
    this.mid = highPass(this.fast, hz(4700, 470e-9));
    this.top = lowPass(this.fast, 6400);
    this.clip = new ToGround(this.fast, 2200, 10e-9, silicon());
    this.tone = new CircuitFilter(new Circuit(fader(6800, 100e-9, 22e-9, 6800, 20e3, 1e5), 5, 4), this.fast);
    this.out = highPass(this.fast, 20);
  }
  protected turned(): void {
    this.push = (100e3 * this.knob('drive')) / 4700;
    turnPot(this.tone.circuit, 4, 5, 20e3, this.knob('tone'));
    this.tone.refresh();
    this.gain = audioTaper(this.knob('level')) * 1.6;
  }
  protected drive(y: Float64Array, n: number): void {
    const { push, gain, clip, tone, top, mid, out } = this;
    for (let i = 0; i < n; i++) {
      const boost = lopsided(this.in.run(y[i]) * -30, 3.6, 2.8);
      const v = 4.2 * firm((boost + top.run(mid.run(boost) * push)) / 4.2);
      y[i] = out.run(tone.run(clip.run(v))) * gain;
    }
  }
  protected quiet(): void {
    for (const f of [this.in, this.mid, this.top, this.clip, this.tone, this.out]) f.reset();
  }
}

/** Black distortion: one slow op-amp asked for far more than it can give. The more gain, the duller it gets. */
export class AlleyCat extends DriveUnit {
  private readonly low: OnePole;
  private readonly high: OnePole;
  private readonly slow: OnePole;
  private readonly cap: OnePole;
  private readonly clip: ToGround;
  private readonly filter: OnePole;
  private readonly out: OnePole;
  private ohms = 1;
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.low = highPass(this.fast, hz(560, 4.7e-6));
    this.high = highPass(this.fast, hz(47, 2.2e-6));
    this.slow = lowPass(this.fast, 8000);
    this.cap = lowPass(this.fast, 16000);
    this.clip = new ToGround(this.fast, 1000, 1e-12, silicon());
    this.filter = lowPass(this.fast, 5000);
    this.out = highPass(this.fast, 20);
  }
  protected turned(): void {
    this.ohms = 100e3 * audioTaper(this.knob('drive')) + 100;
    // The chip's gain times its bandwidth is about one megahertz.
    this.slow.tune(clamp(1e6 / (1 + this.ohms / 43.4), 430, 20000));
    this.cap.tune(hz(this.ohms, 100e-12));
    this.filter.tune(hz(1500 + 100e3 * audioTaper(this.knob('filter')), 3.3e-9));
    this.gain = audioTaper(this.knob('level')) * 0.46;
  }
  protected drive(y: Float64Array, n: number): void {
    const { low, high, slow, cap, clip, filter, out, ohms, gain } = this;
    for (let i = 0; i < n; i++) {
      const x = y[i];
      const v = slow.run(x + cap.run((low.run(x) / 560 + high.run(x) / 47) * ohms));
      y[i] = out.run(filter.run(clip.run(4.3 * firm(v / 4.3)))) * gain;
    }
  }
  protected quiet(): void {
    for (const f of [this.low, this.high, this.slow, this.cap, this.clip, this.filter, this.out]) f.reset();
  }
}

/** Round fuzz: two transistors in a loop, biased off-centre, so one half of the wave is cut much sooner. */
export class SaturnFuzz extends DriveUnit {
  private readonly in: OnePole;
  private readonly load: OnePole;
  private readonly between: OnePole;
  private readonly top: OnePole;
  private readonly out: OnePole;
  private drift = 0;
  private push = 1;
  private down = 0.45;
  private gain = 1;
  private readonly rise: number;
  private readonly fall: number;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.in = highPass(this.fast, 12);
    // It takes so much current that the pickup's treble suffers.
    this.load = lowPass(this.fast, 3400);
    this.between = highPass(this.fast, 45);
    this.top = lowPass(this.fast, 5000);
    this.out = highPass(this.fast, 32);
    this.rise = 1 - Math.exp(-1 / (0.02 * this.fast));
    this.fall = 1 - Math.exp(-1 / (0.12 * this.fast));
  }
  protected turned(): void {
    const silicone = this.pick('parts') === 1;
    this.push = (silicone ? 9 : 5) + (silicone ? 520 : 300) * audioTaper(this.knob('fuzz'));
    this.down = silicone ? 0.6 : 0.42;
    this.load.tune(silicone ? 5200 : 3200);
    this.top.tune(silicone ? 7200 : 4200);
    this.gain = audioTaper(this.knob('level')) * 0.78;
  }
  protected drive(y: Float64Array, n: number): void {
    const { load, between, top, out, push, down, gain, rise, fall } = this;
    let { drift } = this;
    for (let i = 0; i < n; i++) {
      const one = lopsided(load.run(this.in.run(y[i])) * Math.sqrt(push) * 1.4, 1.6, 2.2);
      const v = between.run(one) * Math.sqrt(push) * 0.7 - drift;
      const two = lopsided(v, 1, down);
      // Loud notes pull the bias away and it takes a moment to come back: the sputter at the end of a note.
      const pull = Math.abs(v) > 1 ? Math.min(0.35, (Math.abs(v) - 1) * 0.02) : 0;
      drift += (pull - drift) * (pull > drift ? rise : fall);
      y[i] = out.run(top.run(two)) * gain;
    }
    this.drift = drift;
  }
  protected quiet(): void {
    this.drift = 0;
    for (const f of [this.in, this.load, this.between, this.top, this.out]) f.reset();
  }
}

/** Big fuzz: two clipping stages in a row with diodes in their feedback, then a tone control with a hole in the middle. */
export class BigWool extends DriveUnit {
  private readonly f: OnePole[];
  private readonly a: InLoop;
  private readonly b: InLoop;
  private readonly tone: CircuitFilter;
  private push = 1;
  private gain = 1;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.f = [highPass(this.fast, 40), highPass(this.fast, hz(1e4, 100e-9)), highPass(this.fast, hz(1e4, 100e-9)), highPass(this.fast, 20)];
    this.a = new InLoop(this.fast, 470e-12, silicon());
    this.b = new InLoop(this.fast, 470e-12, silicon());
    this.a.ohms = this.b.ohms = 390e3;
    this.tone = new CircuitFilter(new Circuit(fader(39e3, 10e-9, 4e-9, 22e3, 100e3, 1e5), 5, 4), this.fast);
  }
  protected turned(): void {
    this.push = 0.25 + 35 * audioTaper(this.knob('sustain'));
    turnPot(this.tone.circuit, 4, 5, 100e3, this.knob('tone'));
    this.tone.refresh();
    this.gain = audioTaper(this.knob('level')) * 2.7;
  }
  protected drive(y: Float64Array, n: number): void {
    const { a, b, tone, push, gain } = this;
    const [h0, h1, h2, h3] = this.f;
    for (let i = 0; i < n; i++) {
      const boost = 3.5 * firm((h0.run(y[i]) * push) / 3.5);
      const one = -a.run(h1.run(boost) / 1e4);
      const two = -b.run(h2.run(one) / 1e4);
      y[i] = tone.run(h3.run(two)) * gain;
    }
  }
  protected quiet(): void {
    for (const f of [...this.f, this.a, this.b, this.tone]) f.reset();
  }
}

