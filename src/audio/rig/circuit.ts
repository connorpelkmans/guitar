/**
 * Turns a small circuit of resistors, capacitors and op-amps into a digital filter.
 *
 * The circuit's node equations are a matrix M(s). By Cramer's rule both halves of the transfer function are
 * determinants of such a matrix, and polynomials in s of at most one degree per capacitor. So it is enough to work out
 * the determinants for a few values of s and draw the polynomials through them. The bilinear transform does the rest.
 */
import type { Samples } from './filters';

/** Node 0 is ground, node 1 the input. */
export type Part = ['R' | 'C', from: number, to: number, value: number] | ['op', plus: number, minus: number, out: number];

/** s is counted in units of 1 kHz and conductance in units of 10 µS, to keep the numbers near one. */
const W0 = 2 * Math.PI * 1000;
const G0 = 1e-5;

export class Circuit {
  readonly order: number;
  private readonly size: number;
  private readonly m: Float64Array;
  private readonly points: Float64Array;
  private readonly fit: Float64Array;
  private readonly top: Float64Array;
  private readonly bottom: Float64Array;
  private readonly spread: Float64Array[];
  readonly b: Float64Array;
  readonly a: Float64Array;

  constructor(readonly parts: Part[], private readonly nodes: number, private readonly out: number) {
    this.order = parts.filter((p) => p[0] === 'C').length;
    this.size = nodes - 2 + parts.filter((p) => p[0] === 'op').length;
    const n = this.order + 1;
    this.m = new Float64Array(this.size * (this.size + 1));
    this.points = Float64Array.from({ length: n }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.75);
    this.fit = lagrange(this.points);
    this.top = new Float64Array(n);
    this.bottom = new Float64Array(n);
    this.b = new Float64Array(n);
    this.a = new Float64Array(n);
    // (1 - z)^k (1 + z)^(order - k), written out.
    this.spread = Array.from({ length: n }, (_, k) => {
      let p = [1];
      for (let i = 0; i < this.order; i++) p = [...p, 0].map((_, j) => (p[j] ?? 0) + (i < k ? -1 : 1) * (p[j - 1] ?? 0));
      return Float64Array.from(p);
    });
  }

  /** Change a resistor or capacitor. */
  set(part: number, value: number): void {
    const p = this.parts[part];
    if (p[0] !== 'op') p[3] = Math.max(p[0] === 'R' ? 1 : 1e-13, value);
  }

  private add(row: number, column: number, v: number): void {
    if (row < 2) return;
    const at = (row - 2) * (this.size + 1);
    // The input is a known voltage of 1: move it to the right-hand side.
    if (column === 1) this.m[at + this.size] -= v;
    else if (column > 1) this.m[at + column - 2] += v;
  }

  private fill(s: number, column: number): void {
    const { m, size } = this;
    const w = size + 1;
    m.fill(0);
    let extra = this.nodes - 2;
    for (const p of this.parts) {
      if (p[0] === 'op') {
        // An ideal op-amp puts out whatever current makes its two inputs equal.
        if (p[3] > 1) m[(p[3] - 2) * w + extra] += 1;
        for (let k = 1; k <= 2; k++) {
          const sign = k === 1 ? 1 : -1;
          const node = p[k] as number;
          if (node > 1) m[extra * w + node - 2] += sign;
          else if (node === 1) m[extra * w + size] -= sign;
        }
        extra++;
        continue;
      }
      const y = p[0] === 'R' ? 1 / p[3] / G0 : (s * W0 * p[3]) / G0;
      this.add(p[1], p[1], y);
      this.add(p[2], p[2], y);
      this.add(p[1], p[2], -y);
      this.add(p[2], p[1], -y);
    }
    if (column >= 0) for (let r = 0; r < size; r++) m[r * w + column] = m[r * w + size];
  }

  private determinant(): number {
    const { m, size } = this;
    const w = size + 1;
    let det = 1;
    for (let c = 0; c < size; c++) {
      let p = c;
      for (let r = c + 1; r < size; r++) if (Math.abs(m[r * w + c]) > Math.abs(m[p * w + c])) p = r;
      const pivot = m[p * w + c];
      if (pivot === 0) return 0;
      if (p !== c) {
        det = -det;
        for (let k = c; k < size; k++) {
          const t = m[p * w + k];
          m[p * w + k] = m[c * w + k];
          m[c * w + k] = t;
        }
      }
      det *= pivot;
      for (let r = c + 1; r < size; r++) {
        const f = m[r * w + c] / pivot;
        if (f !== 0) for (let k = c; k < size; k++) m[r * w + k] -= f * m[c * w + k];
      }
    }
    return det;
  }

  /** Works out `b` and `a` of the digital filter for a sample rate. */
  design(fs: number): void {
    const n = this.order + 1;
    const { top, bottom, fit } = this;
    top.fill(0);
    bottom.fill(0);
    for (let i = 0; i < n; i++) {
      this.fill(this.points[i], this.out - 2);
      const t = this.determinant();
      this.fill(this.points[i], -1);
      const u = this.determinant();
      for (let k = 0; k < n; k++) {
        top[k] += fit[k * n + i] * t;
        bottom[k] += fit[k * n + i] * u;
      }
    }
    this.b.fill(0);
    this.a.fill(0);
    let c = 1;
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < n; j++) {
        this.b[j] += top[k] * c * this.spread[k][j];
        this.a[j] += bottom[k] * c * this.spread[k][j];
      }
      c *= (2 * fs) / W0;
    }
    const a0 = this.a[0];
    for (let j = 0; j < n; j++) {
      this.b[j] /= a0;
      this.a[j] /= a0;
    }
  }
}

/** Row k, column i: how much the value at point i adds to the coefficient of s^k (Lagrange's polynomials, written out). */
function lagrange(points: Float64Array): Float64Array {
  const n = points.length;
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    let p = [1];
    let scale = 1;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      p = [...p, 0].map((_, k) => (p[k - 1] ?? 0) - points[j] * (p[k] ?? 0));
      scale *= points[i] - points[j];
    }
    for (let k = 0; k < n; k++) out[k * n + i] = p[k] / scale;
  }
  return out;
}

/** Runs the filter a circuit was turned into. */
export class CircuitFilter {
  private readonly z: Float64Array;
  constructor(readonly circuit: Circuit, private readonly fs: number) {
    this.z = new Float64Array(circuit.order + 1);
    circuit.design(fs);
  }
  /** After changing parts. */
  refresh(): void {
    this.circuit.design(this.fs);
  }
  run(x: number): number {
    const { z } = this;
    const { a, b, order } = this.circuit;
    const y = b[0] * x + z[0];
    for (let k = 1; k <= order; k++) z[k - 1] = b[k] * x - a[k] * y + z[k];
    return y;
  }
  block(x: Samples, n: number): void {
    for (let i = 0; i < n; i++) x[i] = this.run(x[i]);
  }
  reset(): void {
    this.z.fill(0);
  }
}

/** A pot as two resistors in the list: `at` 0…1 is where the wiper stands, 1 = all the way up. */
export function turnPot(c: Circuit, upper: number, lower: number, ohms: number, at: number): void {
  const p = Math.min(0.9995, Math.max(0.0005, at));
  c.set(upper, ohms * (1 - p));
  c.set(lower, ohms * p);
}

export interface StackValues {
  /** Ohms: what drives the stack, slope resistor, treble, bass and middle pots, what follows. */
  source: number;
  slope: number;
  treble: number;
  bass: number;
  mid: number;
  load: number;
  /** Farads: treble, bass and middle capacitors. */
  ct: number;
  cb: number;
  cm: number;
}

/**
 * The treble-middle-bass network that Fender drew in the fifties and nearly everyone took over with other values.
 * Nodes: 2 after the source, 3 behind the treble cap, 4 wiper and output, 5 foot of the treble pot, 6 behind the slope
 * resistor, 7 foot of the bass pot, 8 wiper of the middle pot.
 */
export class ToneStack {
  readonly circuit: Circuit;
  constructor(readonly values: StackValues) {
    const v = values;
    this.circuit = new Circuit(
      [
        ['R', 1, 2, v.source], ['C', 2, 3, v.ct], ['R', 3, 4, v.treble / 2], ['R', 4, 5, v.treble / 2],
        ['R', 2, 6, v.slope], ['C', 6, 5, v.cb], ['R', 5, 7, v.bass / 2], ['R', 7, 8, v.mid / 2], ['R', 8, 0, v.mid / 2],
        ['C', 6, 8, v.cm], ['R', 4, 0, v.load],
      ],
      9, 4,
    );
  }
  /** Knobs from 0 to 1. Bass pots have an audio taper. */
  turn(treble: number, mid: number, bass: number): void {
    turnPot(this.circuit, 2, 3, this.values.treble, treble);
    this.circuit.set(6, this.values.bass * Math.max(0.0005, (Math.pow(50, bass) - 1) / 49));
    turnPot(this.circuit, 7, 8, this.values.mid, mid);
  }
}
