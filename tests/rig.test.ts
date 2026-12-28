/** The tone rig, run in Node exactly as it runs on the audio thread. Signals are synthetic. */
import { describe, expect, it } from 'vitest';
import { makeGuitar, renderGuitar } from '../src/engine/sim/guitar';
import { AMP_IDS } from '../src/audio/rig/amps';
import { AMPS, CABS, PEDALS, ampInfo, defaultsOf } from '../src/audio/rig/catalog';
import { PRESETS } from '../src/audio/rig/presets';
import { RigSound } from '../src/audio/rig/rig';
import { newPedal, readRig, sameTone, toneOf, type Rig, type RigPedal } from '../src/audio/rig/state';

const FS = 48000;
const db = (x: number): number => 20 * Math.log10(Math.max(1e-12, x));
const sine = (hz: number, a: number, seconds = 1): Float32Array => Float32Array.from({ length: FS * seconds }, (_, i) => a * Math.sin((2 * Math.PI * hz * i) / FS));
const rms = (x: Float32Array, from = 0, to = x.length): number => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / (to - from));
};
const peak = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const partial = (x: Float32Array, hz: number, from: number, to: number): number => {
  let a = 0;
  let b = 0;
  for (let i = from; i < to; i++) {
    a += x[i] * Math.cos((2 * Math.PI * hz * i) / FS);
    b += x[i] * Math.sin((2 * Math.PI * hz * i) / FS);
  }
  return (2 * Math.hypot(a, b)) / (to - from);
};

const rig = (amp: string, values: Record<string, number> = {}, o: Partial<Rig> = {}): Rig => readRig({ on: true, volume: 5, amp: { id: amp, values }, pedals: [], ...o });
/** A clean amp without its chorus, to look at one pedal. */
const pedalOnly = (id: string, values: Record<string, number> = {}, place: 'front' | 'loop' = 'front'): Rig => rig('crystal', { mode: 0 }, { pedals: [newPedal(id, values)], front: place === 'front' ? 1 : 0 });
function play(r: Rig, x: Float32Array): { l: Float32Array; r: Float32Array } {
  const sound = new RigSound(FS);
  sound.apply(r);
  const l = new Float32Array(x.length);
  const right = new Float32Array(x.length);
  for (let at = 0; at < x.length; at += 128) sound.process(x.subarray(at, at + 128), l.subarray(at, at + 128), right.subarray(at, at + 128));
  return { l, r: right };
}
/** Overtones 2 to 12 against the fundamental, percent, for 220 Hz at -20 dB. */
function dirt(r: Rig, a = 0.1): number {
  const { l } = play(r, sine(220, a));
  let s = 0;
  for (let k = 2; k <= 12; k++) s += partial(l, 220 * k, FS / 2, FS) ** 2;
  return (100 * Math.sqrt(s)) / partial(l, 220, FS / 2, FS);
}
/** How much the level of a steady note moves over time, decibels. */
function movement(x: Float32Array): number {
  const levels: number[] = [];
  for (let at = FS / 2; at + 480 <= x.length; at += 480) levels.push(db(rms(x, at, at + 480)));
  return Math.max(...levels) - Math.min(...levels);
}

const guitar = makeGuitar(7);
const riff = renderGuitar(guitar, [0, 3, 5, 3].map((fret, i) => ({ time: i * 0.2, string: 0, fret, duration: 0.18 })).concat([0, 2, 2, 1, 0, 0].map((fret, string) => ({ time: 0.8 + string * 0.012, string, fret, duration: 1 }))), { sampleRate: FS, seconds: 2, seed: 3, noise: true });

describe('catalogue', () => {
  it('every amp, cabinet and pedal can be built and has its own names', () => {
    expect([...AMP_IDS].sort()).toEqual(AMPS.map((a) => a.id).sort());
    for (const a of AMPS) expect(CABS.some((c) => c.id === a.cab)).toBe(true);
    for (const list of [AMPS, PEDALS, CABS, PRESETS]) expect(new Set(list.map((x) => x.name)).size).toBe(list.length);
    const brands = /fender|marshall|vox|mesa|boogie|roland|boss|ibanez|klon|dunlop|mxr|peavey|soldano|harmonix|proco|\brat\b|orange amp/i;
    for (const x of [...AMPS, ...PEDALS, ...CABS, ...PRESETS]) expect(x.name).not.toMatch(brands);
  });
  it('presets use only knobs that exist', () => {
    for (const p of PRESETS) {
      expect(Object.keys(p.tone.amp.values).sort()).toEqual(Object.keys(defaultsOf(ampInfo(p.tone.amp.id).controls)).sort());
      for (const q of p.tone.pedals) expect(Object.keys(q.values).sort()).toEqual(Object.keys(defaultsOf(PEDALS.find((x) => x.id === q.id)!.controls)).sort());
      expect(sameTone(toneOf(readRig(p.tone)), p.tone), p.name).toBe(true);
    }
  });
});

describe('amps', () => {
  it('more gain gives more overtones', () => {
    for (const a of AMPS.filter((x) => x.id !== 'crystal')) {
      const knob = a.id === 'plexi' ? 'bright' : a.controls.some((c) => c.id === 'gain') ? 'gain' : 'volume';
      const low = dirt(rig(a.id, { [knob]: 0.5, ...(a.id === 'plexi' ? { normal: 0 } : {}) }), 0.03);
      const high = dirt(rig(a.id, { [knob]: 9 }));
      expect(high, `${a.name}: ${low.toFixed(1)}% → ${high.toFixed(1)}%`).toBeGreaterThan(Math.max(10, 2 * low));
    }
  });
  it('clean amps stay clean', () => {
    expect(dirt(rig('twin', { volume: 3 }))).toBeLessThan(1);
    expect(dirt(rig('crystal', { volume: 4, mode: 0 }))).toBeLessThan(1);
    expect(dirt(rig('crystal', { volume: 8, mode: 0 }))).toBeLessThan(1);
  });
  it('tone knobs do what they say', () => {
    for (const a of AMPS) for (const [knob, hz] of [['bass', 90], ['treble', 3000]] as const) {
      if (!a.controls.some((c) => c.id === knob)) continue;
      const quiet = { gain: 0.5, volume: 2, bright: 1, normal: 1 };
      const at = (v: number): number => {
        const { l } = play(rig(a.id, { ...quiet, mode: 0, [knob]: v }), sine(hz, 0.004));
        const mid = play(rig(a.id, { ...quiet, mode: 0, [knob]: v }), sine(600, 0.004)).l;
        return db(partial(l, hz, FS / 2, FS)) - db(partial(mid, 600, FS / 2, FS));
      };
      expect(at(10) - at(0), `${a.name} ${knob}`).toBeGreaterThan(5);
    }
  });
  it('the cabinet cuts what a guitar speaker cannot play', () => {
    for (const c of CABS) {
      const r = rig('crystal', { mode: 0 }, { cab: c.id });
      const level = (hz: number): number => db(partial(play(r, sine(hz, 0.05, 0.5)).l, hz, FS / 4, FS / 2));
      expect(level(1000) - level(12000), c.name).toBeGreaterThan(20);
      expect(level(1000) - level(25), c.name).toBeGreaterThan(12);
    }
  });
  it('the chorus amp puts different sound into the two speakers', () => {
    const { l, r } = play(rig('crystal'), sine(440, 0.1));
    const d = l.map((v, i) => v - r[i]);
    expect(rms(d)).toBeGreaterThan(0.2 * rms(l));
    const same = play(rig('crystal', { mode: 0 }), sine(440, 0.1));
    expect(same.l).toEqual(same.r);
  });
});

describe('pedals', () => {
  it('drives add overtones, and more when turned up', () => {
    for (const p of PEDALS.filter((x) => x.group === 'Drive')) {
      const knob = ['drive', 'gain', 'fuzz', 'sustain'].find((k) => p.controls.some((c) => c.id === k))!;
      const low = dirt(pedalOnly(p.id, { [knob]: 0 }), 0.03);
      const high = dirt(pedalOnly(p.id, { [knob]: 9 }), 0.03);
      expect(high, `${p.name}: ${low.toFixed(1)}% → ${high.toFixed(1)}%`).toBeGreaterThan(Math.max(6, 1.5 * low));
    }
  });
  it('the digital delay repeats at the time it is set to, each time softer', () => {
    const x = new Float32Array(FS * 2);
    x.set(sine(1000, 0.3, 1).subarray(0, 240), 4800);
    const wet = play(pedalOnly('mirror', { time: 5, repeats: 5, mix: 6 }, 'loop'), x).l;
    const dry = play(rig('crystal', { mode: 0 }), x).l;
    const echo = wet.map((v, i) => v - dry[i]);
    // Turned halfway between 50 ms and one second, in equal ratios.
    const step = Math.round(Math.sqrt(0.05 * 1) * FS);
    const at = [1, 2, 3].map((k) => {
      const from = 4800 + k * step - 2400;
      let best = 0;
      let where = 0;
      for (let i = from; i < from + 4800; i++) if (Math.abs(echo[i]) > best) [best, where] = [Math.abs(echo[i]), i];
      return { best, where };
    });
    expect(Math.abs(at[1].where - at[0].where - step)).toBeLessThan(60);
    expect(Math.abs(at[2].where - at[1].where - step)).toBeLessThan(60);
    expect(db(at[1].best / at[0].best)).toBeCloseTo(db(0.97 * 0.5), 0);
    expect(at[2].best).toBeLessThan(at[1].best);
    expect(peak(echo.subarray(0, 4800 + step - 480))).toBeLessThan(at[0].best * 0.02);
  });
  it('the analog delay loses treble with each repeat', () => {
    const x = new Float32Array(FS * 3);
    for (let i = 0; i < 960; i++) x[i] = 0.15 * (Math.sin((2 * Math.PI * 300 * i) / FS) + Math.sin((2 * Math.PI * 2500 * i) / FS));
    const echo = play(pedalOnly('dark', { time: 8, repeats: 7, mix: 6 }, 'loop'), x).l;
    const step = Math.round(0.02 * 30 ** 0.8 * FS);
    const tilt = (k: number): number => db(partial(echo, 2500, k * step, k * step + 1100) / partial(echo, 300, k * step, k * step + 1100));
    expect(tilt(1) - tilt(3)).toBeGreaterThan(4);
  });
  it('the gate closes on noise and leaves notes alone', () => {
    let s = 1;
    const hiss = Float32Array.from({ length: FS }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.002);
    const open = play(rig('arena'), hiss).l;
    const shut = play({ ...rig('arena'), pedals: [newPedal('gate')], front: 1 }, hiss).l;
    expect(db(rms(shut, FS / 2) / rms(open, FS / 2))).toBeLessThan(-40);
    const note = sine(196, 0.2);
    const a = play(rig('crystal', { mode: 0 }), note).l;
    const b = play(pedalOnly('gate'), note).l;
    expect(Math.abs(db(rms(b, FS / 2) / rms(a, FS / 2)))).toBeLessThan(0.1);
  });
  it('the compressor evens out loud and soft', () => {
    const gap = (r: Rig): number => db(rms(play(r, sine(220, 0.4)).l, FS / 2) / rms(play(r, sine(220, 0.02)).l, FS / 2));
    const plain = gap(rig('crystal', { mode: 0, volume: 3 }));
    const even = gap({ ...rig('crystal', { mode: 0, volume: 3 }), pedals: [newPedal('comp', { sustain: 8 })], front: 1 });
    expect(plain).toBeGreaterThan(24);
    expect(even).toBeLessThan(10);
  });
  it('chorus, phaser, flanger and tremolo move', () => {
    // A note rich in overtones, as only those show the moving notches. One wave is as long as the window.
    const x = sine(100, 0.05, 3);
    for (let k = 2; k < 20; k++) sine(100 * k, 0.05 / k, 3).forEach((v, i) => (x[i] += v));
    const still = movement(play(rig('crystal', { mode: 0 }), x).l);
    expect(still).toBeLessThan(0.3);
    for (const id of ['chorus', 'phaser', 'flanger', 'tremolo']) expect(movement(play(pedalOnly(id, {}, 'loop'), x).l), id).toBeGreaterThan(still + 1);
  });
  it('the octave pedal adds the note an octave lower', () => {
    const x = sine(220, 0.2);
    const plain = play(rig('crystal', { mode: 0 }), x).l;
    const low = play(pedalOnly('octave', { one: 8, two: 0 }), x).l;
    expect(db(partial(low, 110, FS / 2, FS) / partial(plain, 220, FS / 2, FS))).toBeGreaterThan(-12);
    expect(db(partial(plain, 110, FS / 2, FS) / partial(plain, 220, FS / 2, FS))).toBeLessThan(-60);
  });
  it('the wah follows its position', () => {
    const at = (position: number, hz: number): number => rms(play(pedalOnly('wah', { mode: 1, position }), sine(hz, 0.05)).l, FS / 2);
    expect(at(0, 350) / at(10, 350)).toBeGreaterThan(3);
    expect(at(10, 2200) / at(0, 2200)).toBeGreaterThan(3);
  });
  it('the equalizer lifts the band you push up', () => {
    const at = (v: number, hz: number): number => db(rms(play(pedalOnly('eq', { b3: v }), sine(hz, 0.02)).l, FS / 2));
    expect(at(9, 800) - at(5, 800)).toBeCloseTo(12, 0);
    expect(Math.abs(at(9, 100) - at(5, 100))).toBeLessThan(1);
  });
  it('reverbs ring on and fade out', () => {
    const x = new Float32Array(FS * 4);
    x.set(sine(500, 0.3, 1).subarray(0, 2400));
    for (const type of [0, 1, 2]) {
      const y = play(pedalOnly('reverb', { type, mix: 6 }, 'loop'), x).l;
      const plain = play(rig('crystal', { mode: 0 }), x).l;
      expect(rms(y, 9600, 14400), `space ${type}`).toBeGreaterThan(20 * rms(plain, 9600, 14400));
      expect(rms(y, 3.8 * FS)).toBeLessThan(0.1 * rms(y, 9600, 14400));
    }
  });
});

describe('the whole rig', () => {
  const all = [...PRESETS.map((p) => ({ name: p.name, rig: readRig({ ...p.tone, on: true, volume: 10 }) })), ...AMPS.map((a) => ({ name: `${a.name}, everything on 10`, rig: rig(a.id, Object.fromEntries(a.controls.map((c) => [c.id, c.options ? c.options.length - 1 : 10])), { volume: 10 }) }))];
  it('stays within bounds when hit with full scale, and comes to rest afterwards', () => {
    let s = 1;
    const hard = new Float32Array(FS * 5);
    for (let i = 0; i < FS; i++) hard[i] = i < FS / 2 ? Math.sign(Math.sin((2 * Math.PI * 82.4 * i) / FS)) : ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
    for (const { name, rig: r } of all) {
      const y = play(r, hard);
      for (const x of [y.l, y.r]) {
        expect(x.every(Number.isFinite), name).toBe(true);
        expect(peak(x), name).toBeLessThanOrEqual(1);
        const dc = x.subarray(FS / 4, FS / 2).reduce((a, v) => a + v, 0) / (FS / 4);
        expect(Math.abs(dc), `${name}: DC`).toBeLessThan(0.02);
        expect(db(rms(x, 4.5 * FS) / rms(x, 0, FS)), `${name}: rest`).toBeLessThan(-18);
      }
    }
  });
  it('feedback turned all the way up does not run away', () => {
    for (const [id, values] of [['dark', { repeats: 10 }], ['mirror', { repeats: 10 }], ['tape', { repeats: 10, heads: 5 }], ['flanger', { color: 10 }], ['reverb', { decay: 10, mix: 10 }]] as const) {
      const y = play(pedalOnly(id, { mix: 10, ...values }, 'loop'), Float32Array.from({ length: FS * 6 }, (_, i) => (i < FS ? riff[i] : 0))).l;
      expect(y.every(Number.isFinite), id).toBe(true);
      expect(peak(y.subarray(5 * FS)), id).toBeLessThan(1);
    }
  });
  it('presets are about equally loud', () => {
    const levels = PRESETS.map((p) => db(rms(play(readRig({ ...p.tone, on: true, volume: 5 }), riff).l)));
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(9);
  });
  it('does not touch the dry signal', () => {
    const x = riff.slice();
    play(readRig({ ...PRESETS[14].tone, on: true }), x);
    expect(x).toEqual(riff);
  });
  it('is quick enough, also in silence', () => {
    const cost: string[] = [];
    const quiet = new Float32Array(FS * 2);
    play(all[0].rig, riff);
    for (const p of PRESETS) {
      const r = readRig({ ...p.tone, on: true });
      const time = (x: Float32Array): number => {
        const sound = new RigSound(FS);
        sound.apply(r);
        const out = new Float32Array(x.length);
        const t = performance.now();
        sound.process(x, out, out);
        return ((performance.now() - t) / 1000 / (x.length / FS)) * 100;
      };
      const [busy, idle] = [time(riff), time(quiet)];
      cost.push(`${p.name} ${busy.toFixed(1)}%/${idle.toFixed(1)}%`);
      expect(busy, p.name).toBeLessThan(50);
      // Numbers near zero would take far longer than ordinary ones.
      expect(idle, p.name).toBeLessThan(3 * busy + 5);
    }
    console.log(`Share of real time, playing/silent (one 128-sample block lasts 2.67 ms): ${cost.join(', ')}`);
  });
  it('changes amps, pedals and knobs without a click', () => {
    const x = sine(110, 0.2, 2);
    const sound = new RigSound(FS);
    const start = rig('twin', {}, { pedals: [newPedal('chorus', {}, true, 'c')], front: 0 });
    sound.apply(start);
    const y = new Float32Array(x.length);
    let k = 0;
    for (let at = 0; at < x.length; at += 128) {
      if (k === 200) sound.apply({ ...start, amp: { ...start.amp, values: { ...start.amp.values, volume: 4.5 } } });
      if (k === 300) sound.apply(rig('crystal', { mode: 0 }, { pedals: start.pedals, front: 0 }));
      if (k === 400) sound.apply(rig('crystal', { mode: 0 }, { pedals: [{ ...start.pedals[0], on: false }], front: 0 }));
      if (k === 500) sound.apply(rig('crystal', { mode: 0 }, { pedals: [{ ...start.pedals[0], on: false }, newPedal('reverb', {}, true, 'r')], front: 0 }));
      sound.process(x.subarray(at, at + 128), y.subarray(at, at + 128), null);
      k++;
    }
    let jump = 0;
    let usual = 0;
    for (let i = 4800; i < y.length; i++) {
      const d = Math.abs(y[i] - 2 * y[i - 1] + y[i - 2]);
      if (i < 24000) usual = Math.max(usual, d);
      jump = Math.max(jump, d);
    }
    expect(jump).toBeLessThan(8 * usual + 0.002);
  });
  it('makes sense of saved rigs that are broken, old or new', () => {
    expect(readRig(undefined)).toMatchObject({ on: false, amp: { id: 'twin' }, pedals: [], front: 0 });
    const odd = readRig({ on: 1, amp: { id: 'nope', values: { volume: 99 } }, pedals: [{ id: 'green', values: { drive: 99, tone: 'x' } }, { id: 'future' }, null, { id: 'reverb', key: 'a', on: false }], front: 2, mic: NaN });
    expect(odd.on).toBe(false);
    expect(odd.amp.values.volume).toBe(10);
    expect(odd.pedals.map((p: RigPedal) => [p.id, p.on])).toEqual([['green', true], ['reverb', false]]);
    expect(odd.pedals[0].values).toMatchObject({ drive: 10, tone: 5 });
    expect(odd.front).toBe(1);
  });
});
