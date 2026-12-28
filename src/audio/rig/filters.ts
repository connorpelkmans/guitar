/** Filters and the oversampler. Everything allocates once, when it is made. */

export type Samples = Float32Array | Float64Array;

export class OnePole {
  private z = 0;
  private k = 1;
  constructor(private readonly fs: number, private readonly high: boolean, hz: number) {
    this.tune(hz);
  }
  tune(hz: number): void {
    this.k = 1 - Math.exp((-2 * Math.PI * Math.min(hz, this.fs * 0.49)) / this.fs);
  }
  run(x: number): number {
    this.z += this.k * (x - this.z);
    return this.high ? x - this.z : this.z;
  }
  reset(): void {
    this.z = 0;
  }
}
export const highPass = (fs: number, hz: number): OnePole => new OnePole(fs, true, hz);
export const lowPass = (fs: number, hz: number): OnePole => new OnePole(fs, false, hz);

export type BiquadKind = 'low' | 'high' | 'peak' | 'low-shelf' | 'high-shelf' | 'band' | 'notch';

/** Second-order filter, formulas from Robert Bristow-Johnson's Audio EQ Cookbook. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private s1 = 0;
  private s2 = 0;
  constructor(private readonly fs: number, private readonly kind: BiquadKind, hz: number, q = 0.7071, db = 0) {
    this.tune(hz, q, db);
  }
  tune(hz: number, q = 0.7071, db = 0): this {
    const w = (2 * Math.PI * Math.min(hz, this.fs * 0.47)) / this.fs;
    const c = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    const A = Math.pow(10, db / 40);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    switch (this.kind) {
      case 'low': b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'high': b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'band': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'notch': b0 = 1; b1 = -2 * c; b2 = 1; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
      case 'peak': b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; break;
      default: {
        const s = 2 * Math.sqrt(A) * al;
        const m = this.kind === 'low-shelf' ? 1 : -1;
        b0 = A * (A + 1 - m * (A - 1) * c + s);
        b1 = 2 * m * A * (A - 1 - m * (A + 1) * c);
        b2 = A * (A + 1 - m * (A - 1) * c - s);
        a0 = A + 1 + m * (A - 1) * c + s;
        a1 = -2 * m * (A - 1 + m * (A + 1) * c);
        a2 = A + 1 + m * (A - 1) * c - s;
      }
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
    return this;
  }
  run(x: number): number {
    const y = this.b0 * x + this.s1;
    this.s1 = this.b1 * x - this.a1 * y + this.s2;
    this.s2 = this.b2 * x - this.a2 * y;
    return y;
  }
  block(x: Samples, n: number): void {
    const { b0, b1, b2, a1, a2 } = this;
    let { s1, s2 } = this;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      const y = b0 * v + s1;
      s1 = b1 * v - a1 * y + s2;
      s2 = b2 * v - a2 * y;
      x[i] = y;
    }
    this.s1 = s1;
    this.s2 = s2;
  }
  reset(): void {
    this.s1 = this.s2 = 0;
  }
}

/** State-variable filter that can be retuned at every sample (Zavalishin's trapezoidal form). */
export class Sweeper {
  private a = 0;
  private b = 0;
  private g = 0;
  private r = 1;
  private d = 1;
  band = 0;
  low = 0;
  constructor(private readonly fs: number) {}
  tune(hz: number, q: number): void {
    this.g = Math.tan((Math.PI * Math.min(hz, this.fs * 0.45)) / this.fs);
    this.r = 1 / q;
    this.d = 1 / (1 + this.g * (this.g + this.r));
  }
  run(x: number): void {
    const high = (x - (this.r + this.g) * this.a - this.b) * this.d;
    const v1 = this.g * high;
    this.band = v1 + this.a;
    this.a = this.band + v1;
    const v2 = this.g * this.band;
    this.low = v2 + this.b;
    this.b = this.low + v2;
  }
  reset(): void {
    this.a = this.b = this.band = this.low = 0;
  }
}

function halfBand(pairs: number, beta: number): Float64Array {
  const bessel = (x: number): number => {
    let sum = 1;
    let term = 1;
    for (let k = 1; k < 30; k++) sum += term *= ((x / 2) / k) ** 2;
    return sum;
  };
  const c = new Float64Array(pairs);
  const edge = 2 * pairs;
  let sum = 0;
  for (let j = 0; j < pairs; j++) {
    const n = 2 * j + 1;
    c[j] = ((2 * Math.sin((Math.PI * n) / 2)) / (Math.PI * n)) * (bessel(beta * Math.sqrt(1 - (n / edge) ** 2)) / bessel(beta));
    sum += c[j];
  }
  // Steady input stays exactly as it is.
  for (let j = 0; j < pairs; j++) c[j] /= 2 * sum;
  return c;
}

/** Doubles the rate and halves it again. Every other tap of a half-band filter is zero, which makes it cheap. */
class Doubler {
  private readonly c: Float64Array;
  private readonly up: Float64Array;
  private readonly even: Float64Array;
  private readonly odd: Float64Array;
  constructor(private readonly pairs: number, beta: number, longest: number) {
    this.c = halfBand(pairs, beta);
    this.up = new Float64Array(longest + 2 * pairs);
    this.even = new Float64Array(longest + 2 * pairs);
    this.odd = new Float64Array(longest + 2 * pairs);
  }
  /** Delay of the way up and down together, in samples of the slow side. */
  get delay(): number {
    return this.pairs * 2 - 1;
  }
  raise(x: Samples, n: number, y: Float64Array): void {
    const { up, c, pairs } = this;
    const past = 2 * pairs - 1;
    for (let i = 0; i < n; i++) up[past + i] = x[i];
    for (let i = 0; i < n; i++) {
      const mid = i + pairs - 1;
      let v = 0;
      for (let j = 0; j < pairs; j++) v += c[j] * (up[mid - j] + up[mid + 1 + j]);
      y[2 * i] = up[mid];
      y[2 * i + 1] = v;
    }
    for (let i = 0; i < past; i++) up[i] = up[n + i];
  }
  lower(y: Float64Array, n: number, x: Samples): void {
    const { even, odd, c, pairs } = this;
    const past = 2 * pairs - 1;
    for (let i = 0; i < n; i++) {
      even[past + i] = y[2 * i];
      odd[past + i] = y[2 * i + 1];
    }
    for (let i = 0; i < n; i++) {
      // The even sample in the middle, with odd ones on both sides.
      const mid = i + pairs;
      let v = 0;
      for (let j = 0; j < pairs; j++) v += c[j] * (odd[mid - 1 - j] + odd[mid + j]);
      x[i] = 0.5 * (even[mid] + v);
    }
    for (let i = 0; i < past; i++) {
      even[i] = even[n + i];
      odd[i] = odd[n + i];
    }
  }
  reset(): void {
    this.up.fill(0);
    this.even.fill(0);
    this.odd.fill(0);
  }
}

/** Four times the rate for everything that distorts, so new overtones don't fold back as false notes. */
export class Oversampler {
  static readonly TIMES = 4;
  private readonly first: Doubler;
  private readonly second: Doubler;
  private readonly half: Float64Array;
  readonly data: Float64Array;
  constructor(longest: number) {
    this.first = new Doubler(6, 6, longest);
    this.second = new Doubler(3, 6, longest * 2);
    this.half = new Float64Array(longest * 2);
    this.data = new Float64Array(longest * 4);
  }
  /** Samples at the normal rate. */
  get delay(): number {
    return this.first.delay + this.second.delay / 2;
  }
  up(x: Samples, n: number): Float64Array {
    this.first.raise(x, n, this.half);
    this.second.raise(this.half, n * 2, this.data);
    return this.data;
  }
  down(x: Samples, n: number): void {
    this.second.lower(this.data, n * 2, this.half);
    this.first.lower(this.half, n, x);
  }
  reset(): void {
    this.first.reset();
    this.second.reset();
  }
}

/** A line you can read from anywhere between two samples. */
export class DelayLine {
  private readonly x: Float32Array;
  private at = 0;
  readonly longest: number;
  constructor(samples: number) {
    let size = 16;
    while (size < samples + 4) size *= 2;
    this.x = new Float32Array(size);
    this.longest = size - 4;
  }
  write(v: number): void {
    this.at = (this.at + 1) & (this.x.length - 1);
    this.x[this.at] = v;
  }
  /** Straight line between neighbours. Right after `write`, 0 is what was just written. */
  read(d: number): number {
    const k = Math.floor(d);
    const f = d - k;
    const mask = this.x.length - 1;
    const a = this.x[(this.at - k) & mask];
    return a + f * (this.x[(this.at - k - 1) & mask] - a);
  }
  /** A curve through four neighbours: keeps the treble when the delay moves. */
  smooth(d: number): number {
    const k = Math.floor(d);
    const f = d - k;
    const mask = this.x.length - 1;
    const a = this.x[(this.at - k + 1) & mask];
    const b = this.x[(this.at - k) & mask];
    const c = this.x[(this.at - k - 1) & mask];
    const e = this.x[(this.at - k - 2) & mask];
    const m = 0.5 * (c - a);
    const p = a - 2.5 * b + 2 * c - 0.5 * e;
    const q = 0.5 * (e - a) + 1.5 * (b - c);
    return ((q * f + p) * f + m) * f + b;
  }
  reset(): void {
    this.x.fill(0);
  }
}
