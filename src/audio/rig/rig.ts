/** The whole chain: guitar, pedals, amp, effects loop, speaker, volume. Runs on the audio thread and in Node. */
import { Amp } from './amps';
import { Cab } from './cabs';
import { ampInfo, pedalInfo, type Control } from './catalog';
import { AlleyCat, AmberDistortion, BigWool, DeltaBlue, GoldenMane, JadeDrive, SaturnFuzz } from './drives';
import { MidnightEcho, MirrorDelay, OpenAir, TapeStation } from './echoes';
import { Hush, dbToGain } from './math';
import { JetStream, LagoonChorus, OrbitPhaser, PulseTremolo } from './motion';
import { EvenKeel, HushGate, LowTide, SevenSliders, StreetWah } from './shapes';
import type { Rig } from './state';
import { BLOCK, type Bus, type Unit } from './unit';

type Maker = new (fs: number, controls: readonly Control[]) => Unit;
const MAKERS: Record<string, Maker> = {
  comp: EvenKeel, wah: StreetWah, octave: LowTide, green: JadeDrive, gold: GoldenMane, blues: DeltaBlue, orange: AmberDistortion,
  rat: AlleyCat, fuzz: SaturnFuzz, wool: BigWool, gate: HushGate, eq: SevenSliders, phaser: OrbitPhaser, chorus: LagoonChorus,
  flanger: JetStream, tremolo: PulseTremolo, dark: MidnightEcho, mirror: MirrorDelay, tape: TapeStation, reverb: OpenAir,
};
export const makePedal = (id: string, fs: number): Unit => new MAKERS[id](fs, pedalInfo(id)!.controls);

interface Slot {
  key: string;
  id: string;
  unit: Unit;
  on: boolean;
  /** 0 = passes the sound by, 1 = in the chain. Moves over a few milliseconds. */
  mix: number;
}

/**
 * An interface set up well shows peaks around half of full scale, and a guitar puts out a few hundred millivolts.
 * So full scale stands for half a volt.
 */
const VOLTS = 0.5;
/** Balances one sound against another: 5 changes nothing. */
const levelGain = (v: number): number => dbToGain((v - 5) * 4);
/** Volume knob: 6 leaves the level as it is. */
export const volumeGain = (v: number): number => (v <= 0 ? 0 : dbToGain((v - 6) * (v < 6 ? 5 : 2.5)));
/** Nothing leaves the rig above full scale, whatever the knobs say. */
const CEILING = 0.65;
const KNEE = 0.75;
export const safe = (x: number): number => {
  const a = x < 0 ? -x : x;
  if (a <= KNEE) return x;
  const over = (a - KNEE) / (1 - KNEE);
  const y = KNEE + (1 - KNEE) * (over / Math.sqrt(1 + over * over)) * 0.98;
  return x < 0 ? -y : y;
};

export class RigSound {
  private slots: Slot[] = [];
  private front = 0;
  private amp: Amp | null = null;
  private cab: Cab | null = null;
  private next: Rig | null = null;
  private mic = 5;
  private gain = 0;
  private inGain = VOLTS;
  private want = { mic: 5, gain: 0, in: VOLTS };
  /** Goes to zero while units are swapped, so changing amps doesn't click. */
  private fade = 0;
  /** Samples a new amp still runs unheard, until its capacitors are charged. */
  private settle = 0;
  private readonly before: Bus;
  private readonly after: Bus;
  private readonly keepL = new Float32Array(BLOCK);
  private readonly keepR = new Float32Array(BLOCK);
  private readonly hush = new Hush();
  /** How loud the output has just been, and how much it is turned down for that. */
  private crest = 0;
  private duck = 1;
  private readonly ease: number;
  /** Loudest sample that left the rig since someone last looked. */
  peak = 0;

  constructor(private readonly fs: number) {
    const l = new Float32Array(BLOCK);
    const r = new Float32Array(BLOCK);
    this.ease = Math.exp(-1 / (0.12 * fs));
    this.before = { l, r, wide: false, stereo: false };
    this.after = { l, r, wide: false, stereo: true };
  }

  /** Turns knobs at once; other pedals or another amp come in after a short dip. */
  apply(rig: Rig): void {
    if (!this.amp) {
      this.build(rig);
      return;
    }
    const same = this.amp.id === rig.amp.id && this.cab!.id === (rig.cab ?? ampInfo(rig.amp.id).cab) && this.front === rig.front
      && this.slots.length === rig.pedals.length && this.slots.every((s, i) => s.key === rig.pedals[i].key && s.id === rig.pedals[i].id);
    if (same && !this.next) this.turn(rig);
    else this.next = rig;
  }

  private turn(rig: Rig): void {
    this.amp!.set(rig.amp.values);
    rig.pedals.forEach((p, i) => {
      const s = this.slots[i];
      s.unit.set(p.values);
      if (p.on && !s.on && s.mix === 0) s.unit.clear();
      s.on = p.on;
    });
    this.want = { mic: rig.mic, gain: volumeGain(rig.volume) * levelGain(rig.level) * dbToGain(ampInfo(rig.amp.id).trim), in: VOLTS * dbToGain(rig.input) };
  }

  private build(rig: Rig): void {
    // Pedals that stay keep ringing, wherever they moved.
    this.slots = rig.pedals.map((p) => this.slots.find((s) => s.key === p.key && s.id === p.id) ?? { key: p.key, id: p.id, unit: makePedal(p.id, this.fs), on: p.on, mix: p.on ? 1 : 0 });
    this.front = rig.front;
    if (this.amp?.id !== rig.amp.id) this.amp = new Amp(this.fs, rig.amp.id);
    const cab = rig.cab ?? ampInfo(rig.amp.id).cab;
    if (this.cab?.id !== cab) this.cab = new Cab(this.fs, cab);
    this.settle = 0.03 * this.fs;
    this.turn(rig);
    this.next = null;
  }

  /** Samples between the string and the speaker that the rig itself adds (without the interface and the browser). */
  get delay(): number {
    return (this.amp?.delay ?? 0) + this.slots.reduce((a, s) => a + (s.on ? s.unit.delay : 0), 0);
  }

  /** Any block length; `right` may be the same as `left` for mono. */
  process(input: Float32Array | null, left: Float32Array, right: Float32Array | null, n = left.length): void {
    for (let at = 0; at < n; at += BLOCK) this.piece(input, left, right, at, Math.min(BLOCK, n - at));
  }

  private piece(input: Float32Array | null, left: Float32Array, right: Float32Array | null, at: number, n: number): void {
    const { l, r } = this.before;
    const { amp, cab } = this;
    if (!amp || !cab) {
      left.fill(0, at, at + n);
      right?.fill(0, at, at + n);
      return;
    }
    const g0 = this.inGain;
    this.inGain += (this.want.in - this.inGain) * 0.3;
    for (let i = 0; i < n; i++) l[i] = (input ? input[at + i] : 0) * (g0 + ((this.inGain - g0) * i) / n) + this.hush.next();
    this.before.wide = false;
    for (let k = 0; k < this.front; k++) this.step(this.slots[k], this.before, n);
    amp.run(this.before, n);
    // The amp may be a stereo one, but its input isn't.
    this.after.wide = false;
    if (amp.twoSpeakers) amp.spread(this.after, n);
    for (let k = this.front; k < this.slots.length; k++) this.step(this.slots[k], this.after, n);
    this.mic += (this.want.mic - this.mic) * 0.2;
    if (Math.abs(this.want.mic - this.mic) < 0.01) this.mic = this.want.mic;
    cab.run(this.after, n, this.mic / 10);

    const f0 = this.fade;
    if (this.settle > 0 && !this.next) this.settle -= n;
    this.fade = this.next ? Math.max(0, this.fade - n / (0.006 * this.fs)) : this.settle > 0 ? 0 : Math.min(1, this.fade + n / (0.012 * this.fs));
    const a = this.gain * f0;
    this.gain += (this.want.gain - this.gain) * 0.2;
    const b = this.gain * this.fade;
    const wide = this.after.wide;
    let peak = this.peak;
    let { crest, duck } = this;
    for (let i = 0; i < n; i++) {
      const g = a + ((b - a) * i) / n;
      // Amps turned all the way up get turned down here, instead of being cut off at full scale.
      const a0 = Math.abs(l[i] * g);
      const b0 = wide ? Math.abs(r[i] * g) : a0;
      const m0 = a0 > b0 ? a0 : b0;
      crest = m0 > crest ? m0 : crest * this.ease;
      const goal = crest > CEILING ? CEILING / crest : 1;
      duck += (goal - duck) * (goal < duck ? 0.03 : 0.0004);
      const x = safe(l[i] * g * duck);
      const y = wide ? safe(r[i] * g * duck) : x;
      left[at + i] = x;
      if (right) right[at + i] = y;
      const m = Math.max(x < 0 ? -x : x, y < 0 ? -y : y);
      if (m > peak) peak = m;
    }
    this.peak = peak;
    this.crest = crest;
    this.duck = duck;
    if (this.next && this.fade === 0) this.build(this.next);
  }

  private step(s: Slot, bus: Bus, n: number): void {
    if (!s.on && s.mix === 0) return;
    const goal = s.on ? 1 : 0;
    if (s.mix === goal) {
      s.unit.run(bus, n);
      return;
    }
    // Stepped on just now: slide from one sound to the other.
    const wasWide = bus.wide;
    this.keepL.set(bus.l.subarray(0, n));
    if (wasWide) this.keepR.set(bus.r.subarray(0, n));
    s.unit.run(bus, n);
    const m0 = s.mix;
    const m1 = goal > m0 ? Math.min(1, m0 + n / (0.008 * this.fs)) : Math.max(0, m0 - n / (0.008 * this.fs));
    if (wasWide && !bus.wide) {
      bus.r.set(bus.l.subarray(0, n));
      bus.wide = true;
    }
    for (let i = 0; i < n; i++) {
      const m = m0 + ((m1 - m0) * i) / n;
      bus.l[i] = this.keepL[i] + (bus.l[i] - this.keepL[i]) * m;
      if (bus.wide) {
        const dry = wasWide ? this.keepR[i] : this.keepL[i];
        bus.r[i] = dry + (bus.r[i] - dry) * m;
      }
    }
    s.mix = m1;
  }
}
