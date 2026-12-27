import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { powerSpectrum, toDb } from '../src/engine/fft';
import { parseLabel } from '../src/engine/labels';
import { CHORDS, chordShape, fretMidi, hzToMidi, midiToHz, noteName } from '../src/engine/music';
import { estimatePitch } from '../src/engine/pitch';
import { RingBuffer } from '../src/engine/ring';
import { makeGuitar, renderGuitar } from '../src/engine/sim/guitar';
import { decodeWav, encodeWav } from '../src/engine/wav';

const sine = (hz: number, rate: number, seconds: number, amp = 0.5): Float32Array =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe('engine purity', () => {
  it('src/engine and src/coach import nothing outside themselves and touch no browser globals', () => {
    for (const path of [...files('src/engine'), ...files('src/coach')]) {
      const text = readFileSync(path, 'utf8');
      for (const [, from] of text.matchAll(/from '([^']+)'/g)) {
        expect(from.startsWith('.'), `${path} imports ${from}`).toBe(true);
        expect(/\/(ui|audio)\//.test(from), `${path} imports ${from}`).toBe(false);
      }
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(/\b(window|document|navigator|AudioContext|indexedDB|process)\./.test(code), path).toBe(false);
    }
  });
});

describe('music', () => {
  it('uses standard tuning at A4 = 440', () => {
    expect(midiToHz(69)).toBe(440);
    expect([0, 1, 2, 3, 4, 5].map((s) => noteName(fretMidi(s, 0)))).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(midiToHz(fretMidi(0, 0))).toBeCloseTo(82.41, 2);
    expect(hzToMidi(82.41)).toBeCloseTo(40, 2);
  });
  it('has the five chord shapes from the brief', () => {
    expect(Object.fromEntries(Object.values(CHORDS).map((c) => [c.id, chordShape(c)]))).toEqual({
      Em: '022000', Am: 'x02210', C: 'x32010', G: '320003', D: 'xx0232',
    });
  });
});

describe('signal basics', () => {
  it('spectrum level is independent of window length', () => {
    for (const seconds of [0.1, 0.4]) {
      const x = sine(440, 48000, seconds);
      const s = powerSpectrum(x, 0, x.length, 48000, 65536);
      expect(toDb(Math.max(...s.power))).toBeCloseTo(toDb(0.25 / 4), 0);
    }
  });
  it('ring buffer keeps absolute positions across wrap-around', () => {
    const r = new RingBuffer(10);
    r.write(Float32Array.from({ length: 7 }, (_, i) => i));
    r.write(Float32Array.from({ length: 7 }, (_, i) => i + 7));
    expect([...r.read(8, 4)]).toEqual([8, 9, 10, 11]);
    expect([...r.read(2, 3)]).toEqual([0, 0, 4]);
  });
  it.each([44100, 48000, 96000])('finds pitch within 3 cents at %i Hz sample rate', (rate) => {
    for (const midi of [40, 45, 52, 64, 76]) {
      const x = sine(midiToHz(midi), rate, 0.1);
      const p = estimatePitch(x, 0, x.length, rate)!;
      expect(Math.abs(1200 * Math.log2(p.hz / midiToHz(midi)))).toBeLessThan(3);
      expect(p.clarity).toBeGreaterThan(0.95);
    }
  });
  it('reports no pitch in silence', () => {
    expect(estimatePitch(new Float32Array(4096), 0, 4096, 48000)).toBeNull();
  });
});

describe('files', () => {
  it.each([16, 24, 32] as const)('round-trips %i-bit WAV', (bits) => {
    const x = sine(100, 44100, 0.05);
    const w = decodeWav(encodeWav(x, 44100, bits));
    expect(w.sampleRate).toBe(44100);
    expect(w.channels[0].length).toBe(x.length);
    for (let i = 0; i < x.length; i += 97) expect(Math.abs(w.channels[0][i] - x[i])).toBeLessThan(1e-4);
  });
  it('rejects junk', () => {
    expect(() => decodeWav(new Uint8Array(100))).toThrow('Not a WAV');
    expect(() => parseLabel({ format: 'other' })).toThrow('Not a FretCoach');
    expect(() => parseLabel({ format: 'fretcoach-take', version: 99 })).toThrow('not supported');
  });
});

describe('simulated guitar', () => {
  it('is reproducible from its seed and differs between seeds', () => {
    const make = (g: number, seed: number): Float32Array =>
      renderGuitar(makeGuitar(g), [{ time: 0, string: 2, fret: 2 }], { sampleRate: 48000, seconds: 0.2, seed });
    expect(make(3, 5)).toEqual(make(3, 5));
    expect(make(3, 5)).not.toEqual(make(4, 5));
    expect(make(3, 5)).not.toEqual(make(3, 6));
  });
});
