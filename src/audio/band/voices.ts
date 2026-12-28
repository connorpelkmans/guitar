/** The band's sounds, made from scratch: drums from noise and sines, synths from saws and filters. Pure. */
import type { BandSound, DrumSound, ToneSound } from '../../coach/backing';
import { Rng } from '../../engine/rng';

const LENGTH: Record<DrumSound, number> = {
  kick: 0.32, snare: 0.22, 'big-snare': 0.62, clap: 0.34, snap: 0.2, rim: 0.09, hat: 0.06, tick: 0.045, 'open-hat': 0.34, ride: 0.4, crash: 1.7, shaker: 0.09, click: 0.05, accent: 0.05,
};
export const isDrum = (s: BandSound): s is DrumSound => s in LENGTH;

/** Seconds a tone goes on after its key is let go. */
export const RELEASE: Record<ToneSound, number> = { bass: 0.05, sub: 0.09, 'synth-bass': 0.05, pad: 0.45, keys: 0.22, pluck: 0.18, voice: 0.14 };

/** Two-pole filter that can move while it plays. */
class Filter {
  private a = 0;
  private b = 0;
  constructor(private readonly sr: number) {}
  /** Returns low, band and high. */
  run(x: number, hz: number, q: number): [number, number, number] {
    const g = Math.tan(Math.PI * Math.min(0.45, hz / this.sr));
    const k = 1 / q;
    const v1 = (this.a + g * (x - this.b)) / (1 + g * (g + k));
    const v2 = this.b + g * v1;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    return [v2, v1 * k, x - k * v1 - v2];
  }
}

/** Saw without the harsh mirror tones a plain ramp has. */
class Saw {
  constructor(private phase = 0) {}
  next(step: number): number {
    this.phase += step;
    if (this.phase >= 1) this.phase -= 1;
    const p = this.phase;
    let edge = 0;
    if (p < step) edge = p / step + p / step - (p / step) ** 2 - 1;
    else if (p > 1 - step) edge = ((p - 1) / step) ** 2 + 2 * ((p - 1) / step) + 1;
    return 2 * p - 1 - edge;
  }
}

export function drum(sound: DrumSound, sr: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(sound.length * 97 + 5);
  const n = Math.round(LENGTH[sound] * sr);
  const x = new Float32Array(n);
  const body = new Filter(sr);
  const air = new Filter(sr);
  let hp = 0;
  let last = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rng.next() * 2 - 1;
    // One-pole high-pass for metal sounds.
    hp = 0.72 * (hp + w - last);
    last = w;
    switch (sound) {
      case 'kick':
        phase += (2 * Math.PI * (46 + 110 * Math.exp(-t / 0.028))) / sr;
        x[i] = Math.sin(phase) * Math.exp(-t / 0.11) + w * 0.25 * Math.exp(-t / 0.003);
        break;
      case 'snare':
        phase += (2 * Math.PI * (178 + 60 * Math.exp(-t / 0.02))) / sr;
        x[i] = 0.5 * Math.sin(phase) * Math.exp(-t / 0.05) + 0.75 * hp * Math.exp(-t / 0.075);
        break;
      case 'big-snare': {
        // A long room that is cut off: the sound of the eighties, and of the twenties again.
        phase += (2 * Math.PI * (165 + 70 * Math.exp(-t / 0.018))) / sr;
        const room = t < 0.34 ? 0.34 * Math.exp(-t / 0.5) : 0.34 * Math.exp(-0.68) * Math.exp(-(t - 0.34) / 0.03);
        x[i] = 0.55 * Math.sin(phase) * Math.exp(-t / 0.07) + 0.6 * hp * Math.exp(-t / 0.06) + room * body.run(w, 1900, 0.8)[1] * 1.3;
        break;
      }
      case 'clap': {
        // Several hands, not quite together.
        const hands = [0, 0.011, 0.022].reduce((a, d) => a + (t >= d ? Math.exp(-(t - d) / 0.004) : 0), 0);
        const tail = t >= 0.03 ? 0.75 * Math.exp(-(t - 0.03) / 0.07) : 0;
        x[i] = body.run(w, 1350, 1.7)[1] * (hands + tail) * 1.5;
        break;
      }
      case 'snap':
        x[i] = body.run(w, 2300, 3.2)[1] * (Math.exp(-t / 0.006) + 0.3 * Math.exp(-t / 0.05)) * 2.2;
        break;
      case 'rim':
        x[i] = (Math.sin(2 * Math.PI * 1680 * t) * 0.6 + Math.sin(2 * Math.PI * 545 * t) * 0.5) * Math.exp(-t / 0.012) + hp * 0.3 * Math.exp(-t / 0.004);
        break;
      case 'tick':
        x[i] = air.run(w, 8200, 0.9)[2] * Math.exp(-t / 0.011) * 1.1;
        break;
      case 'crash': {
        const metal = Math.sin(2 * Math.PI * 3170 * t) * Math.sin(2 * Math.PI * 4511 * t) * 0.25;
        x[i] = (air.run(w, 4300, 0.7)[2] * 0.8 + metal) * (Math.exp(-t / 0.5) * 0.7 + Math.exp(-t / 0.05) * 0.4);
        break;
      }
      case 'click': case 'accent':
        x[i] = Math.sin(2 * Math.PI * (sound === 'accent' ? 1760 : 1320) * t) * Math.exp(-t / 0.012);
        break;
      case 'shaker':
        x[i] = hp * Math.sin(Math.min(1, t / 0.03) * Math.PI * 0.5) * Math.exp(-t / 0.03);
        break;
      default: {
        const decay = sound === 'hat' ? 0.016 : sound === 'open-hat' ? 0.12 : 0.16;
        const ring = Math.sin(2 * Math.PI * 5230 * t) * Math.sin(2 * Math.PI * 3417 * t);
        x[i] = (hp * 0.6 + (sound === 'ride' ? 0.5 : 0.25) * ring) * Math.exp(-t / decay);
      }
    }
  }
  for (let i = 0; i < Math.min(n, 200); i++) x[n - 1 - i] *= i / 200;
  return x;
}

/** How long a rendered tone has to be: a few lengths serve every speed, and the end is shaped while playing. */
export const roomFor = (sound: ToneSound, duration: number): number => Math.ceil((duration + RELEASE[sound]) * 2) / 2 + 0.1;

/** One note, held for as long as it lasts. */
export function tone(sound: ToneSound, midi: number, seconds: number, sr: number): Float32Array<ArrayBuffer> {
  const n = Math.round(seconds * sr);
  const x = new Float32Array(n);
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const rng = new Rng(midi * 31 + sound.length);
  const f = [new Filter(sr), new Filter(sr), new Filter(sr), new Filter(sr)];
  if (sound === 'sub') {
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      phase += (2 * Math.PI * hz * (1 + 1.4 * Math.exp(-t / 0.012))) / sr;
      // Pushed a little, so small speakers have something to play too.
      x[i] = Math.tanh(2.1 * Math.sin(phase) * (0.35 + 0.65 * Math.exp(-t / 0.7))) * 0.8 * Math.min(1, t / 0.002);
    }
  } else if (sound === 'synth-bass' || sound === 'bass') {
    const saws = [new Saw(0), new Saw(0.37)];
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      phase += (2 * Math.PI * hz) / sr;
      const s = saws[0].next(hz / sr) * 0.5 + saws[1].next((hz * 1.006) / sr) * 0.5;
      const low = f[0].run(s, 140 + hz * 1.5 + 1700 * Math.exp(-t / 0.09), 1.5)[0];
      x[i] = (low * 0.7 + Math.sin(phase) * 0.45) * (0.55 + 0.45 * Math.exp(-t / 0.2)) * Math.min(1, t / 0.003);
    }
  } else if (sound === 'pad') {
    const detune = [-0.0085, -0.0047, 0, 0.0052, 0.0091];
    const saws = detune.map(() => new Saw(rng.next()));
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let s = 0;
      for (let k = 0; k < saws.length; k++) s += saws[k].next((hz * (1 + detune[k])) / sr);
      const open = 700 + 900 * (1 - Math.exp(-t / 0.5)) + 160 * Math.sin(2 * Math.PI * 0.35 * t);
      x[i] = f[1].run(f[0].run(s * 0.2, open, 0.7)[0], 170, 0.7)[2] * (1 - Math.exp(-t / 0.07));
    }
  } else if (sound === 'keys') {
    // Electric piano: one sine bends another, more at the start.
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const ph = 2 * Math.PI * hz * t;
      const bell = Math.sin(ph * 14) * 0.22 * Math.exp(-t / 0.05);
      const bend = (0.35 + 1.1 * Math.exp(-t / 0.28)) * Math.sin(ph);
      x[i] = Math.sin(ph + bend + bell) * (0.25 * Math.exp(-t / 2.2) + 0.45 * Math.exp(-t / 0.55)) * Math.min(1, t / 0.002);
    }
  } else if (sound === 'pluck') {
    const saws = [new Saw(0), new Saw(0.5), new Saw(0.21)];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      // Two saws half a turn apart make a square.
      const s = saws[0].next(hz / sr) - 0.6 * saws[1].next(hz / sr) + 0.5 * saws[2].next((hz * 1.004) / sr);
      x[i] = f[0].run(s * 0.6, hz + 5200 * Math.exp(-t / 0.045), 1.2)[0] * Math.exp(-t / 0.16) * Math.min(1, t / 0.0015);
    }
  } else {
    // "Ooh" sliding into "ah": a buzz through the resonances of a mouth.
    const saws = [new Saw(0), new Saw(0.3)];
    let drift = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = rng.next() * 2 - 1;
      drift += (w * 0.002 - drift) * 0.0004;
      const shake = 0.006 * Math.min(1, Math.max(0, (t - 0.18) / 0.3)) * Math.sin(2 * Math.PI * 5.3 * t);
      const pitch = hz * (1 + shake + drift - 0.02 * Math.exp(-t / 0.035));
      const buzz = f[3].run(saws[0].next(pitch / sr) * 0.6 + saws[1].next((pitch * 1.003) / sr) * 0.4 + w * 0.05, 2600, 0.6)[0];
      const o = 1 - Math.exp(-t / 0.12);
      x[i] = (f[0].run(buzz, 380 + 330 * o, 4)[1] * 1.7 + f[1].run(buzz, 850 + 290 * o, 6)[1] * 1.1 + f[2].run(buzz, 2750, 8)[1] * 0.45 + buzz * 0.08) * (1 - Math.exp(-t / 0.03)) * 0.9;
    }
  }
  return x;
}
