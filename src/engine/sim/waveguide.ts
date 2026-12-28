/**
 * Second, independent simulated guitar: a string as a delay line with a loss filter (the extended
 * Karplus-Strong idea, written from the textbook description). Used only to check that detection
 * isn't merely the inverse of the modal synthesiser in guitar.ts. SYNTHETIC audio.
 */
import { Rng } from '../rng';
import { STRINGS, midiToHz } from '../music';
import { SCALE_LENGTH_M, addNoiseBed, type SimGuitar, type SimNote } from './guitar';

export function renderWaveguide(
  guitar: SimGuitar,
  notes: readonly SimNote[],
  opts: { sampleRate: number; seconds: number; seed: number; noise?: boolean },
): Float32Array {
  const { sampleRate } = opts;
  const total = Math.ceil(opts.seconds * sampleRate);
  const out = new Float32Array(total);
  const rng = new Rng(opts.seed * 15485863 + guitar.seed * 3 + 1);

  for (const n of notes) {
    const next = notes
      .filter((m) => m.string === n.string && m.time > n.time)
      .reduce((a, m) => Math.min(a, m.time), opts.seconds);
    const end = Math.min(total, Math.round(Math.min(next, n.time + (n.duration ?? 1e9)) * sampleRate));
    const start = Math.round(n.time * sampleRate);
    const s = guitar.strings[n.string];
    const cents = s.tuneCents + (n.detuneCents ?? 0) + (n.fret > 0 ? rng.gauss(1.5, 2) : 0);
    const f0 = midiToHz(STRINGS[n.string].midi + (n.tuned ?? 0) + n.fret + cents / 100);
    const dead = n.condition === 'dead';

    // Loss filter y = g * ((1-b) x[n] + b x[n-1]); its phase delay is about b samples.
    // Damping belongs to the string, so it stays the same from pluck to pluck.
    const b = dead ? 0.5 : 0.1 + 0.12 * new Rng(guitar.seed * 31 + n.string).next();
    const t60 = dead ? rng.range(0.03, 0.09) : s.t60 * Math.pow(2, -n.fret / 24) * 0.8;
    const loopGain = Math.pow(10, -3 / (t60 * f0));
    const period = sampleRate / f0 - b;
    const whole = Math.floor(period - 0.5);
    const frac = period - whole;
    const ap = (1 - frac) / (1 + frac);

    // Excitation: one period of soft noise plus a triangular displacement, combed by pick position.
    const len = Math.max(2, Math.round(sampleRate / f0));
    const L = SCALE_LENGTH_M * Math.pow(2, -n.fret / 12);
    const pickPos = Math.max(0.03, (n.pluckM ?? 0.12) + rng.gauss(0, 0.012)) / L;
    const exc = new Float64Array(len);
    let lp = 0;
    // Pickup pole pieces are set so the thin strings keep up with the thick ones.
    const balance = Math.sqrt(midiToHz(STRINGS[n.string].midi) / 82.4);
    const amp = 0.4 * balance * Math.pow(10, (s.gainDb + (n.velocityDb ?? 0) - (dead ? 5 : 0)) / 20);
    for (let i = 0; i < len; i++) {
      const x = i / len;
      const pulse = x < pickPos ? 1 - pickPos : -pickPos;
      lp += 0.45 * (pulse + 0.25 * (rng.next() * 2 - 1) - lp);
      exc[i] = lp;
    }
    const mean = exc.reduce((a, v) => a + v, 0) / len;

    const delay = new Float64Array(whole + 2);
    let w = 0;
    let lastIn = 0;
    let lastOut = 0;
    let lastLoss = 0;
    // The pickup hears the string at one point: the wave and its reflection, a comb filter.
    const combDelay = Math.max(1, Math.round((guitar.pickupM / L) * (sampleRate / f0)));
    const hist = new Float64Array(combDelay + 1);
    let hp = 0;
    let env = 1;
    for (let i = 0; start + i < total; i++) {
      const read = (w - whole + delay.length * 2) % delay.length;
      const x = delay[read];
      const allpass = ap * x + lastIn - ap * lastOut;
      lastIn = x;
      lastOut = allpass;
      const loss = loopGain * ((1 - b) * allpass + b * lastLoss);
      lastLoss = allpass;
      const v = loss + (i < len ? (exc[i] - mean) * amp : 0);
      delay[w] = v;
      w = (w + 1) % delay.length;
      const combed = v - 0.92 * hist[i % (combDelay + 1)];
      hist[(i + combDelay) % (combDelay + 1)] = v;
      hp += 0.42 * (combed - hp);
      if (start + i >= end) {
        env *= Math.exp(-6.91 / (0.07 * sampleRate));
        if (env < 1e-4) break;
      }
      out[start + i] += hp * env * 0.6;
    }
  }
  const gain = Math.pow(10, guitar.gainDb / 20);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  if (opts.noise !== false) addNoiseBed(out, guitar, sampleRate, rng);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}
