/**
 * The amps. Each is a row of parts in the order the signal meets them in the published schematic: tubes, pots with
 * their bright capacitors, the tone stack with its real values, the power section. All of it runs at four times the
 * sample rate; the speaker comes afterwards.
 */
import { ampInfo } from './catalog';
import { Circuit, CircuitFilter, ToneStack, turnPot, type StackValues } from './circuit';
import { Biquad, Oversampler } from './filters';
import { audioTaper, sweep } from './math';
import { TwoSpeakers, Wave } from './motion';
import { SpringTank } from './echoes';
import { BLOCK, MonoUnit, type Bus } from './unit';

interface Part {
  block(x: Float64Array, n: number): void;
  reset(): void;
}

/**
 * One half of a 12AX7. Volts in, volts out, upside down. Above `up` volts the grid starts to draw current, below
 * -`down` the tube shuts off; a cold-biased stage has very little `down`. The coupling capacitor behind it takes away
 * the bass below `couple`, and gets charged by a grid that is driven too hard, which chokes the next moment.
 */
class Tube implements Part {
  private low = 0;
  private plate = 0;
  private cap = 0;
  private charge = 0;
  private readonly kLow: number;
  private readonly kPlate: number;
  private readonly kCap: number;
  private readonly kUp: number;
  private readonly kDown: number;
  constructor(fast: number, private readonly gain: number, private readonly up: number, private readonly down: number, couple: number, o: { plate?: number; thin?: number; thinHz?: number } = {}) {
    const k = (hz: number): number => 1 - Math.exp((-2 * Math.PI * hz) / fast);
    this.kPlate = k(o.plate ?? 14000);
    this.kCap = k(couple);
    // A small cathode capacitor: full gain only above `thinHz`.
    this.thin = o.thin ?? 0;
    this.kLow = k(o.thinHz ?? 90);
    this.kUp = 1 - Math.exp(-1 / (0.004 * fast));
    this.kDown = 1 - Math.exp(-1 / (0.05 * fast));
  }
  private readonly thin: number;
  block(x: Float64Array, n: number): void {
    const { gain, up, down, thin, kLow, kPlate, kCap, kUp, kDown } = this;
    const iu = 1 / up;
    const id = 1 / down;
    let { low, plate, cap, charge } = this;
    for (let i = 0; i < n; i++) {
      let v = x[i];
      low += kLow * (v - low);
      v -= thin * low + charge;
      const over = v > up ? (v - up) * 0.25 : 0;
      charge += (over - charge) * (over > charge ? kUp : kDown);
      const q = v > 0 ? v * iu : v * id;
      plate += kPlate * ((-gain * v) / Math.sqrt(1 + q * q) - plate);
      cap += kCap * (plate - cap);
      x[i] = plate - cap;
    }
    this.low = low;
    this.plate = plate;
    this.cap = cap;
    this.charge = charge;
  }
  reset(): void {
    this.low = this.plate = this.cap = this.charge = 0;
  }
}

/** A volume pot, with the small capacitor across it that keeps the treble when it is turned down. */
class Pot implements Part {
  private g = 0;
  private want = 0;
  private z = 0;
  private b0 = 0;
  private b1 = 0;
  private a1 = 0;
  constructor(private readonly fast: number, private readonly ohms: number, private readonly farads: number) {}
  turn(x: number): void {
    this.want = x;
  }
  block(x: Float64Array, n: number): void {
    let { b0, b1, a1 } = this;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    if (Math.abs(this.want - this.g) > 1e-6) {
      const first = this.b0 === 0;
      this.g = this.want;
      const v = Math.max(1e-5, this.g);
      const t = (1 - v) * this.ohms * this.farads * 2 * this.fast;
      const a0 = 1 + v * t;
      this.b0 = (v * (1 + t)) / a0;
      this.b1 = (v * (1 - t)) / a0;
      this.a1 = (1 - v * t) / a0;
      if (first) ({ b0, b1, a1 } = this);
      // Slide there over this block: a jump in volume would be heard as a click.
      s0 = (this.b0 - b0) / n;
      s1 = (this.b1 - b1) / n;
      s2 = (this.a1 - a1) / n;
    }
    let { z } = this;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      b0 += s0;
      b1 += s1;
      a1 += s2;
      const y = b0 * v + z;
      z = b1 * v - a1 * y;
      x[i] = y;
    }
    this.z = z;
  }
  reset(): void {
    this.z = 0;
  }
}

class Pad implements Part {
  constructor(public gain: number) {}
  block(x: Float64Array, n: number): void {
    for (let i = 0; i < n; i++) x[i] *= this.gain;
  }
  reset(): void {}
}

class Stack implements Part {
  private readonly tone: ToneStack;
  private readonly filter: CircuitFilter;
  constructor(fast: number, values: StackValues) {
    this.tone = new ToneStack(values);
    this.filter = new CircuitFilter(this.tone.circuit, fast);
  }
  turn(treble: number, mid: number, bass: number): void {
    this.tone.turn(treble, mid, bass);
    this.filter.refresh();
  }
  block(x: Float64Array, n: number): void {
    this.filter.block(x, n);
  }
  reset(): void {
    this.filter.reset();
  }
}

/**
 * Power tubes and what feeds them. `firm` amps have negative feedback: straight for longer, then flat. The supply
 * gives way under loud notes and comes back after them, by `sag`.
 */
class Power implements Part {
  sag: number;
  private load = 0;
  private readonly kUp: number;
  private readonly kDown: number;
  constructor(fast: number, private readonly volts: number, private readonly firm: boolean, sag: number) {
    this.sag = sag;
    this.kUp = 1 - Math.exp(-1 / (0.018 * fast));
    this.kDown = 1 - Math.exp(-1 / (0.14 * fast));
  }
  block(x: Float64Array, n: number): void {
    const { firm, sag, kUp, kDown } = this;
    const g = 1 / this.volts;
    let { load } = this;
    for (let i = 0; i < n; i++) {
      const s = 1 - sag * (load > 1 ? 1 : load);
      const v = (x[i] * g) / s;
      const q = v * v;
      // Push-pull halves don't match perfectly, so a trace of even overtones stays.
      const y = s * (v + 0.04 * q / (1 + q)) / (firm ? Math.sqrt(Math.sqrt(1 + q * q)) : Math.sqrt(1 + q));
      const a = y < 0 ? -y : y;
      load += (a - load) * (a > load ? kUp : kDown);
      x[i] = y;
    }
    this.load = load;
  }
  reset(): void {
    this.load = 0;
  }
}

/** Bends that belong to the transformer, the feedback loop and the speaker's impedance. */
class Bend implements Part {
  constructor(private readonly f: Biquad[], private readonly gain = 1) {}
  block(x: Float64Array, n: number): void {
    if (this.gain !== 1) for (let i = 0; i < n; i++) x[i] *= this.gain;
    for (const b of this.f) b.block(x, n);
  }
  reset(): void {
    for (const b of this.f) b.reset();
  }
}

class Shiver implements Part {
  depth = 0;
  readonly wave: Wave;
  constructor(fast: number) {
    this.wave = new Wave(fast);
  }
  block(x: Float64Array, n: number): void {
    if (this.depth < 0.004) return;
    for (let i = 0; i < n; i++) x[i] *= 1 - this.depth * (0.5 - 0.5 * this.wave.sine());
  }
  reset(): void {}
}

/**
 * A stage with a big cathode resistor and no capacitor: little gain, wide room upwards, and it shuts off after three
 * volts downwards. That lopsided bite is the heart of most high-gain amps since the eighties.
 */
const cold = (fast: number, ohms: number, couple: number, plate = 12000): Tube => new Tube(fast, 1e7 / (2e5 + 101 * ohms), ohms * 1.6e-3, 2.8, couple, { plate });

/** Two resistors with a small capacitor across the upper one: the treble passes whole. */
const divider = (fast: number, part: number, hz: number): Part => new Bend([new Biquad(fast, 'high-shelf', hz * 1.4, 0.6, -20 * Math.log10(part))], part);

/** Two ways in with their own volume, joined by two resistors. */
class TwoInputs implements Part {
  constructor(private readonly bright: Pot, private readonly normal: Pot, private readonly dull: Biquad) {
    this.copy = new Float64Array(BLOCK * Oversampler.TIMES);
  }
  private readonly copy: Float64Array;
  block(x: Float64Array, n: number): void {
    const { copy } = this;
    for (let i = 0; i < n; i++) copy[i] = x[i];
    this.bright.block(x, n);
    this.normal.block(copy, n);
    this.dull.block(copy, n);
    for (let i = 0; i < n; i++) x[i] = 0.5 * (x[i] + copy[i]);
  }
  reset(): void {
    this.bright.reset();
    this.normal.reset();
    this.dull.reset();
  }
}

/** Op-amp stage: perfectly straight, then the supply ends. */
class Chip implements Part {
  constructor(private readonly gain: number, private readonly rail: number) {}
  block(x: Float64Array, n: number): void {
    for (let i = 0; i < n; i++) {
      const v = (x[i] * this.gain) / this.rail;
      const q = v * v;
      x[i] = (this.rail * v) / Math.sqrt(Math.sqrt(1 + q * q));
    }
  }
  reset(): void {}
}

interface Build {
  parts: Part[];
  turned(knob: (id: string) => number, pick: (id: string) => number): void;
  spring?: boolean;
  speakers?: boolean;
}

const STACKS = {
  twin: { source: 38e3, slope: 100e3, treble: 250e3, bass: 250e3, mid: 10e3, load: 1e6, ct: 250e-12, cb: 100e-9, cm: 47e-9 },
  chime: { source: 1e3, slope: 100e3, treble: 1e6, bass: 1e6, mid: 10e3, load: 1e6, ct: 56e-12, cb: 22e-9, cm: 22e-9 },
  crystal: { source: 1e3, slope: 100e3, treble: 250e3, bass: 250e3, mid: 10e3, load: 1e6, ct: 270e-12, cb: 100e-9, cm: 47e-9 },
  british: { source: 1.3e3, slope: 33e3, treble: 220e3, bass: 1e6, mid: 25e3, load: 1e6, ct: 470e-12, cb: 22e-9, cm: 22e-9 },
  lead: { source: 1.3e3, slope: 47e3, treble: 250e3, bass: 1e6, mid: 25e3, load: 1e6, ct: 470e-12, cb: 20e-9, cm: 20e-9 },
  plate: { source: 1.3e3, slope: 47e3, treble: 250e3, bass: 250e3, mid: 25e3, load: 1e6, ct: 500e-12, cb: 20e-9, cm: 20e-9 },
} satisfies Record<string, StackValues>;
export const STACK_VALUES: Record<string, StackValues> = STACKS;

const BUILD: Record<string, (fast: number) => Build> = {
  tweed(fast) {
    // Volume and tone share one network, so they pull on each other.
    const net = new Circuit(
      [['R', 1, 2, 50e3], ['R', 2, 3, 5e5], ['R', 3, 0, 5e5], ['C', 2, 4, 500e-12], ['R', 4, 3, 5e5], ['R', 3, 5, 5e5], ['C', 5, 0, 4.7e-9], ['R', 3, 0, 1e6]],
      6, 3,
    );
    const tone = new CircuitFilter(net, fast);
    return {
      parts: [new Tube(fast, 48, 1.5, 2.3, 20), tone, new Tube(fast, 50, 1.4, 2.2, 32), new Power(fast, 19, false, 0.34), new Bend([new Biquad(fast, 'peak', 105, 0.9, 4), new Biquad(fast, 'high-shelf', 2600, 0.6, 3), new Biquad(fast, 'high', 48), new Biquad(fast, 'low', 9500)])],
      turned(knob) {
        turnPot(net, 1, 2, 1e6, audioTaper(knob('volume')));
        turnPot(net, 4, 5, 1e6, knob('tone'));
        tone.refresh();
      },
    };
  },
  twin(fast) {
    const stack = new Stack(fast, STACKS.twin);
    const volume = new Pot(fast, 1e6, 0);
    const bright = new Pot(fast, 1e6, 120e-12);
    const shiver = new Shiver(fast);
    const pick = [volume, bright];
    const parts: Part[] = [new Tube(fast, 55, 1.6, 2.6, 8), stack, volume, new Tube(fast, 55, 1.6, 2.6, 18), new Pad(0.13), new Tube(fast, 50, 1.6, 2.6, 24), shiver, new Power(fast, 42, true, 0.06), new Bend([new Biquad(fast, 'peak', 92, 0.9, 2), new Biquad(fast, 'high-shelf', 3000, 0.6, 2), new Biquad(fast, 'high', 40), new Biquad(fast, 'low', 13000)])];
    return {
      parts,
      spring: true,
      turned(knob, sw) {
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        parts[2] = pick[sw('bright')];
        for (const p of pick) p.turn(audioTaper(knob('volume')));
        shiver.depth = 0.9 * knob('depth');
        shiver.wave.rate(sweep(knob('speed'), 2.2, 10));
      },
    };
  },
  chime(fast) {
    const stack = new Stack(fast, STACKS.chime);
    const volume = new Pot(fast, 5e5, 120e-12);
    const cut = new Biquad(fast, 'low', 9000, 0.5);
    const shiver = new Shiver(fast);
    return {
      parts: [new Tube(fast, 52, 1.5, 2.3, 34), volume, new Tube(fast, 45, 1.5, 2.2, 6), stack, new Pad(0.28), new Tube(fast, 28, 2.4, 3.2, 26), new Bend([cut]), shiver, new Power(fast, 11, false, 0.2), new Bend([new Biquad(fast, 'peak', 95, 0.8, 4), new Biquad(fast, 'high-shelf', 2300, 0.6, 4), new Biquad(fast, 'high', 55), new Biquad(fast, 'low', 12000)])],
      turned(knob) {
        volume.turn(audioTaper(knob('volume')));
        stack.turn(knob('treble'), 0.98, knob('bass'));
        cut.tune(sweep(knob('cut'), 14000, 1300), 0.5);
        shiver.depth = 0.85 * knob('depth');
        shiver.wave.rate(sweep(knob('speed'), 2.5, 9));
      },
    };
  },
  crystal(fast) {
    const stack = new Stack(fast, STACKS.crystal);
    const volume = new Pot(fast, 25e4, 0);
    const bright = new Biquad(fast, 'high-shelf', 2600, 0.6);
    return {
      speakers: true,
      parts: [new Chip(6, 11), new Bend([bright]), stack, volume, new Chip(42, 14), new Power(fast, 9, true, 0), new Bend([new Biquad(fast, 'high', 38), new Biquad(fast, 'low', 15000)])],
      turned(knob, sw) {
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        volume.turn(audioTaper(knob('volume')));
        bright.tune(2600, 0.6, sw('bright') ? 7 : 0);
      },
    };
  },
  plexi(fast) {
    const stack = new Stack(fast, STACKS.british);
    const a = new Pot(fast, 1e6, 500e-12);
    const b = new Pot(fast, 1e6, 0);
    const presence = new Biquad(fast, 'high-shelf', 2700, 0.6);
    return {
      parts: [new Tube(fast, 56, 1.6, 2.5, 22, { thin: 0.35 }), new TwoInputs(a, b, new Biquad(fast, 'low', 6000, 0.6)), new Tube(fast, 54, 1.3, 2, 10), stack, new Tube(fast, 22, 3.4, 4.2, 18), new Bend([presence]), new Power(fast, 36, true, 0.14), new Bend([new Biquad(fast, 'peak', 110, 0.9, 3), new Biquad(fast, 'high-shelf', 3000, 0.6, 2), new Biquad(fast, 'high', 50), new Biquad(fast, 'low', 11000)])],
      turned(knob) {
        a.turn(audioTaper(knob('bright')));
        b.turn(audioTaper(knob('normal')));
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        presence.tune(2700, 0.6, 9 * knob('presence'));
      },
    };
  },
  arena(fast) {
    const stack = new Stack(fast, STACKS.british);
    const gain = new Pot(fast, 1e6, 1e-9);
    const master = new Pot(fast, 1e6, 0);
    const presence = new Biquad(fast, 'high-shelf', 2700, 0.6);
    return {
      parts: [new Tube(fast, 56, 1.6, 2.5, 22, { thin: 0.45, thinHz: 120 }), divider(fast, 0.68, 720), gain, cold(fast, 10e3, 8), divider(fast, 0.5, 720), new Tube(fast, 54, 1.1, 1.9, 6), stack, master, new Tube(fast, 26, 3.4, 4.2, 20), new Bend([presence]), new Power(fast, 38, true, 0.1), new Bend([new Biquad(fast, 'peak', 110, 0.9, 3), new Biquad(fast, 'high-shelf', 3000, 0.6, -1), new Biquad(fast, 'high', 52), new Biquad(fast, 'low', 11000)])],
      turned(knob) {
        gain.turn(audioTaper(knob('gain')));
        master.turn(audioTaper(knob('master')));
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        presence.tune(2700, 0.6, 9 * knob('presence'));
      },
    };
  },
  tangerine(fast) {
    // Bass and treble pots of their own (James network) instead of the usual stack.
    const net = new Circuit(
      [
        ['R', 1, 2, 100e3], ['R', 2, 3, 125e3], ['C', 2, 3, 1e-9], ['R', 3, 4, 125e3], ['C', 3, 4, 15e-9], ['R', 4, 0, 10e3],
        ['C', 1, 5, 330e-12], ['R', 5, 6, 125e3], ['R', 6, 7, 125e3], ['C', 7, 0, 4.7e-9], ['R', 3, 6, 100e3], ['R', 6, 0, 1e6],
      ],
      8, 6,
    );
    const tone = new CircuitFilter(net, fast);
    const gain = new Pot(fast, 1e6, 0);
    const depth = new Biquad(fast, 'high', 60, 0.6);
    const drive = new Biquad(fast, 'high-shelf', 1900, 0.6);
    return {
      parts: [new Tube(fast, 56, 1.6, 2.5, 6), new Bend([depth]), tone, gain, new Tube(fast, 54, 1.4, 2.1, 12), new Pad(0.3), new Tube(fast, 40, 1.8, 2.6, 16), new Bend([drive]), new Power(fast, 30, true, 0.16), new Bend([new Biquad(fast, 'peak', 100, 0.8, 4), new Biquad(fast, 'high-shelf', 2600, 0.6, 1), new Biquad(fast, 'high', 45), new Biquad(fast, 'low', 9500)])],
      turned(knob, sw) {
        turnPot(net, 1, 3, 250e3, audioTaper(knob('bass')));
        turnPot(net, 7, 8, 250e3, knob('treble'));
        tone.refresh();
        gain.turn(audioTaper(knob('gain')));
        depth.tune([45, 75, 120, 190, 300, 470][sw('depth')] ?? 120, 0.6);
        drive.tune(1900, 0.6, 10 * knob('drive'));
      },
    };
  },
  solo(fast) {
    const stack = new Stack(fast, STACKS.lead);
    const gain = new Pot(fast, 1e6, 2e-9);
    const master = new Pot(fast, 1e6, 0);
    const presence = new Biquad(fast, 'high-shelf', 2600, 0.6);
    return {
      parts: [new Tube(fast, 56, 1.6, 2.4, 24, { thin: 0.4, thinHz: 110 }), new Pad(0.7), gain, new Tube(fast, 52, 1.5, 2.2, 36), new Pad(0.45), cold(fast, 39e3, 40, 9000), new Pad(0.4), new Tube(fast, 48, 1.6, 2.2, 20, { plate: 9000 }), stack, master, new Tube(fast, 24, 3.4, 4.2, 20), new Bend([presence]), new Power(fast, 40, true, 0.08), new Bend([new Biquad(fast, 'peak', 100, 0.9, 3), new Biquad(fast, 'high-shelf', 3200, 0.6, -1), new Biquad(fast, 'high', 50), new Biquad(fast, 'low', 12000)])],
      turned(knob) {
        gain.turn(audioTaper(knob('gain')));
        master.turn(audioTaper(knob('master')));
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        presence.tune(2600, 0.6, 9 * knob('presence'));
      },
    };
  },
  plate(fast) {
    const stack = new Stack(fast, STACKS.plate);
    const gain = new Pot(fast, 25e4, 1e-9);
    const master = new Pot(fast, 1e6, 0);
    const presence = new Biquad(fast, 'high-shelf', 2300, 0.6);
    const power = new Power(fast, 40, false, 0.05);
    return {
      parts: [new Tube(fast, 56, 1.6, 2.4, 14, { thin: 0.15 }), gain, new Tube(fast, 54, 1.5, 2.2, 22), new Pad(0.5), cold(fast, 39e3, 20, 8000), new Pad(0.5), new Tube(fast, 52, 1.6, 2.1, 14, { plate: 8000 }), stack, master, new Tube(fast, 26, 3.4, 4.2, 14), new Bend([presence]), power, new Bend([new Biquad(fast, 'peak', 90, 0.8, 6), new Biquad(fast, 'high-shelf', 2800, 0.6, 0), new Biquad(fast, 'high', 42), new Biquad(fast, 'low', 11000)])],
      turned(knob, sw) {
        gain.turn(audioTaper(knob('gain')));
        master.turn(audioTaper(knob('master')));
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        presence.tune(2300, 0.6, 10 * knob('presence'));
        power.sag = sw('rectifier') ? 0.3 : 0.05;
      },
    };
  },
  block(fast) {
    const stack = new Stack(fast, STACKS.lead);
    const gain = new Pot(fast, 1e6, 1e-9);
    const master = new Pot(fast, 1e6, 0);
    const presence = new Biquad(fast, 'high-shelf', 2900, 0.6);
    const resonance = new Biquad(fast, 'peak', 92, 1.1);
    return {
      parts: [new Tube(fast, 56, 1.6, 2.4, 40, { thin: 0.5, thinHz: 130 }), new Pad(0.7), gain, new Tube(fast, 52, 1.5, 2.2, 44, { thin: 0.3, thinHz: 120 }), new Pad(0.12), new Tube(fast, 50, 1.6, 2.2, 48, { plate: 9000 }), new Pad(0.4), cold(fast, 39e3, 40, 9000), new Pad(0.4), new Tube(fast, 48, 1.7, 2.2, 30, { plate: 9000 }), stack, master, new Tube(fast, 24, 3.4, 4.2, 26), new Bend([resonance, presence]), new Power(fast, 40, true, 0.05), new Bend([new Biquad(fast, 'high-shelf', 3200, 0.6, -1), new Biquad(fast, 'high', 55), new Biquad(fast, 'low', 12000)])],
      turned(knob) {
        gain.turn(audioTaper(knob('gain')));
        master.turn(audioTaper(knob('master')));
        stack.turn(knob('treble'), knob('mid'), knob('bass'));
        presence.tune(2900, 0.6, 10 * knob('presence'));
        resonance.tune(92, 1.1, 9 * knob('resonance'));
      },
    };
  },
};
export const AMP_IDS = Object.keys(BUILD);

/** From the guitar cable to the speaker terminals; 1 is as far as the power tubes go. */
export class Amp extends MonoUnit {
  private readonly over = new Oversampler(BLOCK);
  private readonly build: Build;
  private readonly spring: SpringTank | null;
  private readonly speakers: TwoSpeakers | null;
  private wet = 0;
  constructor(fs: number, readonly id: string) {
    super(fs, ampInfo(id).controls);
    this.build = (BUILD[id] ?? BUILD.tweed)(fs * Oversampler.TIMES);
    this.spring = this.build.spring ? new SpringTank(fs) : null;
    this.speakers = this.build.speakers ? new TwoSpeakers(fs) : null;
  }
  override get delay(): number {
    return this.over.delay;
  }
  protected turned(): void {
    this.build.turned(this.ask, this.askSwitch);
    if (this.spring) this.wet = audioTaper(this.knob('reverb')) * 3;
    this.speakers?.turn(this.pick('mode'), this.knob('speed'), this.knob('depth'));
  }
  private readonly ask = (id: string): number => this.knob(id);
  private readonly askSwitch = (id: string): number => this.pick(id);
  /** A stereo amp: call `spread` once its sound is in the wide part of the chain. */
  get twoSpeakers(): boolean {
    return this.speakers !== null;
  }
  spread(bus: Bus, n: number): void {
    this.speakers?.process(bus, n);
  }
  protected mono(x: Float32Array, n: number): void {
    const y = this.over.up(x, n);
    for (const p of this.build.parts) p.block(y, n * Oversampler.TIMES);
    this.over.down(x, n);
    const { spring, wet } = this;
    if (spring) for (let i = 0; i < n; i++) {
      spring.run(x[i]);
      x[i] += (spring.out[0] + spring.out[1]) * wet;
    }
  }
  protected reset(): void {
    this.over.reset();
    for (const p of this.build.parts) p.reset();
    this.spring?.reset();
    this.speakers?.reset();
  }
}
