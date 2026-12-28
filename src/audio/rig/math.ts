/** Small number helpers for the rig. Signals are in volts: 1.0 at the input means one volt from the guitar. */

export const dbToGain = (db: number): number => Math.pow(10, db / 20);
export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** Audio-taper pot: turning it halfway lets through about an eighth. `x` from 0 to 1. */
export const audioTaper = (x: number): number => (Math.pow(50, x) - 1) / 49;
/** From `lo` to `hi` in equal ratios, as frequencies and times are heard. */
export const sweep = (x: number, lo: number, hi: number): number => lo * Math.pow(hi / lo, x);

/** Round-shouldered limit at ±1. Slope 1 in the middle. */
export const soft = (x: number): number => x / Math.sqrt(1 + x * x);
/** The same with a harder knee: straight for longer, then flat. */
export const firm = (x: number): number => {
  const q = x * x;
  return x / Math.sqrt(Math.sqrt(1 + q * q));
};
/** Different room upwards and downwards, as in a tube or transistor that isn't biased in the middle. */
export const lopsided = (x: number, up: number, down: number): number => {
  const q = x > 0 ? x / up : x / down;
  return x / Math.sqrt(1 + q * q);
};

/**
 * Two diodes (or strings of diodes) back to back, together with whatever resistor and capacitor sit beside them.
 * Solves g·v + is·2·sinh(v / a) = q for v. Both starting guesses are never too small and the curve bends one way, so
 * Newton's method walks straight down to the answer.
 */
export class Diodes {
  constructor(
    /** Saturation current, amperes. */
    private readonly is: number,
    /** Ideality factor × thermal voltage × diodes in series, for each direction. */
    private readonly up: number,
    private readonly down = up,
  ) {}

  solve(g: number, q: number): number {
    const flip = q < 0;
    const a = flip ? this.down : this.up;
    const target = (flip ? -q : q) / (2 * this.is);
    const k = (g * a) / (2 * this.is);
    let w = Math.min(Math.log(target + Math.sqrt(target * target + 1)), target / (k + 1));
    for (let i = 0; i < 3; i++) {
      const e = Math.exp(w);
      const f = k * w + (e - 1 / e) * 0.5 - target;
      w -= f / (k + (e + 1 / e) * 0.5);
    }
    return flip ? -w * a : w * a;
  }
}

const VT = 0.02585;
/** Datasheet values: a small silicon switching diode and a germanium diode. */
export const silicon = (series = 1, other = series): Diodes => new Diodes(2.52e-9, 1.752 * VT * series, 1.752 * VT * other);
export const germanium = (): Diodes => new Diodes(2e-7, 1.3 * VT);

/** Quiet noise that keeps filters away from numbers so small that processors handle them slowly. -240 dB. */
export class Hush {
  private s = 12345;
  next(): number {
    this.s = (Math.imul(this.s, 1103515245) + 12345) | 0;
    return this.s * 4.6e-22;
  }
}
