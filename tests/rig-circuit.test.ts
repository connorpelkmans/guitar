/** The rig's circuit solver against two independent calculations: the published tone-stack formula and nodal analysis. */
import { describe, expect, it } from 'vitest';
import { STACK_VALUES } from '../src/audio/rig/amps';
import { Circuit, CircuitFilter, ToneStack, turnPot, type Part, type StackValues } from '../src/audio/rig/circuit';
import { Oversampler } from '../src/audio/rig/filters';

const FS = 192000;
const FREQS = [40, 82, 150, 300, 500, 800, 1500, 3000, 5000];
const db = (x: number): number => 20 * Math.log10(Math.max(1e-12, x));

/** Where the bilinear transform puts a frequency. */
const warped = (hz: number): number => (FS / Math.PI) * Math.tan((Math.PI * hz) / FS);

function digital(b: ArrayLike<number>, a: ArrayLike<number>, hz: number): number {
  const w = (2 * Math.PI * hz) / FS;
  const at = (c: ArrayLike<number>): number => {
    let re = 0;
    let im = 0;
    for (let k = 0; k < c.length; k++) {
      re += c[k] * Math.cos(k * w);
      im -= c[k] * Math.sin(k * w);
    }
    return Math.hypot(re, im);
  };
  return at(b) / at(a);
}

/** D. Yeh and J. Smith, "Discretization of the '59 Fender Bassman tone stack", DAFx 2006, equations 1 and 2. */
function published(v: StackValues, t: number, m: number, l: number, hz: number): number {
  const { treble: R1, bass: R2, mid: R3, slope: R4, ct: C1, cb: C2, cm: C3 } = v;
  const b1 = t * C1 * R1 + m * C3 * R3 + l * (C1 * R2 + C2 * R2) + (C1 * R3 + C2 * R3);
  const b2 = t * (C1 * C2 * R1 * R4 + C1 * C3 * R1 * R4) - m * m * (C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3) + m * (C1 * C3 * R1 * R3 + C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3)
    + l * (C1 * C2 * R1 * R2 + C1 * C2 * R2 * R4 + C1 * C3 * R2 * R4) + l * m * (C1 * C3 * R2 * R3 + C2 * C3 * R2 * R3) + (C1 * C2 * R1 * R3 + C1 * C2 * R3 * R4 + C1 * C3 * R3 * R4);
  const C = C1 * C2 * C3;
  const b3 = l * m * C * (R1 * R2 * R3 + R2 * R3 * R4) - m * m * C * (R1 * R3 * R3 + R3 * R3 * R4) + m * C * (R1 * R3 * R3 + R3 * R3 * R4) + t * C * R1 * R3 * R4 - t * m * C * R1 * R3 * R4 + t * l * C * R1 * R2 * R4;
  const a1 = C1 * R1 + C1 * R3 + C2 * R3 + C2 * R4 + C3 * R4 + m * C3 * R3 + l * (C1 * R2 + C2 * R2);
  const a2 = m * (C1 * C3 * R1 * R3 - C2 * C3 * R3 * R4 + C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3) + l * m * (C1 * C3 * R2 * R3 + C2 * C3 * R2 * R3) - m * m * (C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3)
    + l * (C1 * C2 * R2 * R4 + C1 * C2 * R1 * R2 + C1 * C3 * R2 * R4 + C2 * C3 * R2 * R4) + (C1 * C2 * R1 * R4 + C1 * C3 * R1 * R4 + C1 * C2 * R3 * R4 + C1 * C2 * R1 * R3 + C1 * C3 * R3 * R4 + C2 * C3 * R3 * R4);
  const a3 = l * m * C * (R1 * R2 * R3 + R2 * R3 * R4) - m * m * C * (R1 * R3 * R3 + R3 * R3 * R4) + m * C * (R3 * R3 * R4 + R1 * R3 * R3 - R1 * R3 * R4) + l * C * R1 * R2 * R4 + C * R1 * R3 * R4;
  const w = 2 * Math.PI * hz;
  return Math.hypot(-b2 * w * w, b1 * w - b3 * w ** 3) / Math.hypot(1 - a2 * w * w, a1 * w - a3 * w ** 3);
}

/** Solves the circuit's node equations for one frequency with complex numbers. */
function nodal(parts: readonly Part[], nodes: number, out: number, hz: number): number {
  const ops = parts.filter((p) => p[0] === 'op');
  const n = nodes - 1 + ops.length + 1;
  type C = [number, number];
  const m: C[][] = Array.from({ length: n }, () => Array.from({ length: n + 1 }, (): C => [0, 0]));
  const add = (r: number, c: number, re: number, im = 0): void => { m[r][c][0] += re; m[r][c][1] += im; };
  let extra = nodes - 1;
  for (const p of parts) {
    if (p[0] === 'op') {
      if (p[3]) add(p[3] - 1, extra, 1);
      if (p[1]) add(extra, p[1] - 1, 1);
      if (p[2]) add(extra, p[2] - 1, -1);
      extra++;
      continue;
    }
    const [re, im] = p[0] === 'R' ? [1 / p[3], 0] : [0, 2 * Math.PI * hz * p[3]];
    const [a, b] = [p[1] - 1, p[2] - 1];
    if (a >= 0) add(a, a, re, im);
    if (b >= 0) add(b, b, re, im);
    if (a >= 0 && b >= 0) { add(a, b, -re, -im); add(b, a, -re, -im); }
  }
  // A one-volt source at node 1, with its current as the last unknown.
  add(0, n - 1, 1);
  add(n - 1, 0, 1);
  add(n - 1, n, 1);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.hypot(...m[r][c]) > Math.hypot(...m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c][0] ** 2 + m[c][c][1] ** 2;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f: C = [(m[r][c][0] * m[c][c][0] + m[r][c][1] * m[c][c][1]) / d, (m[r][c][1] * m[c][c][0] - m[r][c][0] * m[c][c][1]) / d];
      for (let k = c; k <= n; k++) add(r, k, -(f[0] * m[c][k][0] - f[1] * m[c][k][1]), -(f[0] * m[c][k][1] + f[1] * m[c][k][0]));
    }
  }
  return Math.hypot(...m[out - 1][n]) / Math.hypot(...m[out - 1][out - 1]);
}

describe('rig circuits', () => {
  it('tone stacks follow the published formula within 0.1 dB', () => {
    for (const [name, values] of Object.entries(STACK_VALUES)) {
      // The formula knows no source or load resistance.
      const v = { ...values, source: 1, load: 1e10 };
      const stack = new ToneStack(v);
      for (const [t, m, l] of [[0.5, 0.5, 0.5], [0.9, 0.2, 0.7], [0.1, 0.8, 0.3], [0.99, 0.99, 0.99]]) {
        stack.turn(t, m, l);
        stack.circuit.design(FS);
        const taper = (50 ** l - 1) / 49;
        for (const hz of FREQS) expect(Math.abs(db(digital(stack.circuit.b, stack.circuit.a, hz)) - db(published(v, t, m, taper, warped(hz)))), `${name} ${t} ${m} ${l} ${hz} Hz`).toBeLessThan(0.1);
      }
    }
  });

  it('the solver agrees with nodal analysis, also with op-amps', () => {
    const green: Part[] = [['R', 1, 2, 1000], ['C', 2, 0, 220e-9], ['R', 2, 0, 1e4], ['R', 3, 4, 1000], ['R', 3, 5, 1e4], ['R', 5, 2, 1e4], ['R', 5, 6, 220], ['C', 6, 0, 220e-9], ['op', 2, 3, 4]];
    const c = new Circuit(green, 7, 4);
    for (const at of [0.02, 0.5, 0.98]) {
      turnPot(c, 4, 5, 20e3, at);
      c.design(FS);
      for (const hz of FREQS) expect(Math.abs(db(digital(c.b, c.a, hz)) - db(nodal(c.parts, 7, 4, warped(hz)))), `${at} ${hz}`).toBeLessThan(0.05);
    }
    const stack = new ToneStack(STACK_VALUES.twin);
    stack.turn(0.6, 0.5, 0.4);
    stack.circuit.design(FS);
    for (const hz of FREQS) expect(Math.abs(db(digital(stack.circuit.b, stack.circuit.a, hz)) - db(nodal(stack.circuit.parts, 9, 4, warped(hz))))).toBeLessThan(0.05);
  });

  it('running the filter gives the response it was designed for', () => {
    const f = new CircuitFilter(new ToneStack(STACK_VALUES.british).circuit, FS);
    for (const hz of [100, 700, 4000]) {
      f.reset();
      let peak = 0;
      for (let i = 0; i < FS / 2; i++) {
        const y = f.run(Math.sin((2 * Math.PI * hz * i) / FS));
        if (i > FS / 4) peak = Math.max(peak, Math.abs(y));
      }
      expect(db(peak) - db(digital(f.circuit.b, f.circuit.a, hz))).toBeCloseTo(0, 1);
    }
  });
});

describe('oversampling', () => {
  const through = (hz: number, bend: (x: number) => number): { x: Float32Array; delay: number } => {
    const o = new Oversampler(128);
    const x = Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 48000));
    for (let at = 0; at + 128 <= x.length; at += 128) {
      const part = x.subarray(at, at + 128);
      const y = o.up(part, 128);
      for (let i = 0; i < 512; i++) y[i] = bend(y[i]);
      o.down(part, 128);
    }
    return { x: x.subarray(4800, 4800 + 38400), delay: o.delay };
  };
  const level = (x: Float32Array, hz: number): number => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < x.length; i++) {
      a += x[i] * Math.cos((2 * Math.PI * hz * i) / 48000);
      b += x[i] * Math.sin((2 * Math.PI * hz * i) / 48000);
    }
    return (2 * Math.hypot(a, b)) / x.length;
  };
  it('is flat over what a guitar speaker plays', () => {
    for (const hz of [100, 1000, 5000, 10000]) expect(Math.abs(db(level(through(hz, (v) => v).x, hz))), `${hz} Hz`).toBeLessThan(0.2);
  });
  it('keeps folded overtones out', () => {
    // The 11th overtone of 5 kHz is at 55 kHz: without oversampling it would come back as 7 kHz.
    const clip = (v: number): number => Math.max(-0.2, Math.min(0.2, v));
    const { x } = through(5000, clip);
    expect(db(level(x, 7000) / level(x, 5000))).toBeLessThan(-45);
  });
});
