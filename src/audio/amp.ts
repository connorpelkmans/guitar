/**
 * Optional amp sound for listening. It sits only on the path to the speakers: detection always hears the
 * dry signal.
 */
export type AmpKind = 'off' | 'clean' | 'crunch' | 'distortion';

export interface Amp {
  input: AudioNode;
  output: AudioNode;
}

const SETTINGS: Record<Exclude<AmpKind, 'off'>, { drive: number; bias: number; level: number; cabHz: number; mid: number }> = {
  clean: { drive: 1.4, bias: 0, level: 0.9, cabHz: 5200, mid: -3 },
  crunch: { drive: 14, bias: 0.12, level: 0.34, cabHz: 4400, mid: 3 },
  distortion: { drive: 70, bias: 0.08, level: 0.2, cabHz: 3900, mid: 1 },
};

/** Soft clipping with a little asymmetry, like a tube stage. */
function curve(drive: number, bias: number): Float32Array<ArrayBuffer> {
  const n = 4096;
  const c = new Float32Array(n);
  const zero = Math.tanh(bias);
  for (let i = 0; i < n; i++) c[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * drive + bias) - zero;
  return c;
}

export function makeAmp(ctx: AudioContext, kind: Exclude<AmpKind, 'off'>): Amp {
  const s = SETTINGS[kind];
  const filter = (type: BiquadFilterType, hz: number, q = 0.7, gain = 0): BiquadFilterNode => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.gain.value = gain;
    return f;
  };
  const tight = filter('highpass', kind === 'clean' ? 60 : 130);
  const shape = ctx.createWaveShaper();
  shape.curve = curve(s.drive, s.bias);
  shape.oversample = '4x';
  const mid = filter('peaking', 750, 0.8, s.mid);
  // A guitar speaker plays almost nothing above 5 kHz.
  const cab1 = filter('lowpass', s.cabHz, 0.9);
  const cab2 = filter('lowpass', s.cabHz * 1.15, 0.6);
  const thump = filter('peaking', 110, 1, 3);
  const out = ctx.createGain();
  out.gain.value = s.level;
  tight.connect(shape).connect(mid).connect(cab1).connect(cab2).connect(thump).connect(out);
  return { input: tight, output: out };
}
