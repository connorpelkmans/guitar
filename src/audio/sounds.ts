/** Sounds the app makes: clicks, demo notes and chords. All generated, no samples. */
import type { Chord } from '../engine/music';
import { chordStrings } from '../engine/music';
import { makeGuitar, type SimNote } from '../engine/sim/guitar';
import type { AudioEngine } from './engine';
import { renderAsync } from './render';

const demoGuitar = (() => {
  const g = makeGuitar(7);
  g.gainDb = -5;
  return g;
})();

let seed = 1;

export interface Playing {
  /** Audio-clock time when it ends. */
  end: number;
  stop: () => void;
}

/** Render notes with the demo guitar and play them. Times count from `at`, or from as soon as they are ready. */
export function playNotes(audio: AudioEngine, notes: readonly SimNote[], opts: { at?: number; gain?: number; tail?: number } = {}): Playing {
  const ctx = audio.ctx!;
  const last = notes.reduce((m, n) => Math.max(m, n.time + (n.duration ?? 1.6)), 0);
  const seconds = last + (opts.tail ?? 0.3);
  const playing: Playing = { end: (opts.at ?? ctx.currentTime + 0.1) + seconds, stop: () => (stopped = true) };
  let stopped = false;
  void renderAsync(demoGuitar, notes, { sampleRate: ctx.sampleRate, seconds, seed: seed++, noise: false }).then((x) => {
    if (stopped) return;
    const fade = Math.min(x.length, Math.round(ctx.sampleRate * 0.08));
    for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade;
    const buffer = ctx.createBuffer(1, x.length, ctx.sampleRate);
    buffer.copyToChannel(x, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = opts.gain ?? 1;
    source.connect(gain).connect(audio.demoGuitar);
    const now = ctx.currentTime;
    const at = opts.at ?? now + 0.03;
    if (at >= now) source.start(at);
    else source.start(now, now - at);
    playing.end = at + seconds;
    playing.stop = () => {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      source.stop(ctx.currentTime + 0.12);
    };
  });
  return playing;
}

export function chordNotes(chord: Pick<Chord, 'frets'>, time = 0, opts: { gap?: number; duration?: number; up?: boolean } = {}): SimNote[] {
  const strings = chordStrings(chord);
  return (opts.up ? [...strings].reverse() : strings).map((s, i) => ({
    time: time + i * (opts.gap ?? 0.016),
    string: s,
    fret: chord.frets[s]!,
    duration: opts.duration,
  }));
}

export function click(audio: AudioEngine, at: number, accent = false): void {
  const ctx = audio.ctx!;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1760 : 1320;
  osc.type = 'triangle';
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.35, at + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  osc.connect(gain).connect(audio.master!);
  osc.start(at);
  osc.stop(at + 0.06);
}
