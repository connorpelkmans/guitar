/** Recording and keeping Test Lab takes. Audio stays in IndexedDB until the player exports it. */
import { click } from '../audio/sounds';
import { STRUM_SECONDS, labelFor, timingOf, type LabPrompt } from '../coach/testlab';
import { toDb } from '../engine/fft';
import type { TakeLabel } from '../engine/labels';
import { CHORDS } from '../engine/music';
import { scoreTake, type TakeScore } from '../engine/score';
import { encodeWav } from '../engine/wav';
import { writeZip } from '../engine/zip';
import { sim } from './sim';
import { audio, getState, timingOffset } from './state';
import { storage } from './storage';

export interface TakeNote {
  id: string;
  prompt: string;
  source: TakeLabel['source'];
  at: string;
}
const INDEX = 'lab:takes';

export interface Recorded {
  label: TakeLabel;
  samples: Float32Array;
  /** Something about the sound that makes the take useless. */
  problem: string | null;
}

export interface Recording {
  /** Audio-clock time of the first beat of the music, for the moving tab. Null for prompts without clicks. */
  zero: number | null;
  done: Promise<Recorded>;
}

/** Start recording a prompt. Rejects with an AbortError when `signal` fires. */
export function record(p: LabPrompt, signal: AbortSignal): Recording {
  const id = `${p.id}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
  const { profile } = getState();
  const simulated = audio.status.kind === 'sim';
  const finish = (samples: Float32Array, sampleRate: number, zero: number): Recorded => ({
    samples, problem: p.what.kind === 'silence' ? null : soundProblem(samples),
    label: labelFor(p, { id, zero, sampleRate, source: simulated ? 'simulated' : 'real', device: audio.status.label, profile, at: new Date() }),
  });
  const w = p.what;
  if (w.kind !== 'timed') {
    const strum = w.kind === 'strum';
    if (strum) sim.ask({ kind: 'strum', frets: CHORDS[w.chord].frets, name: w.chord, dead: w.dead });
    const done = audio.request({ type: 'capture', id, seconds: strum ? STRUM_SECONDS : w.seconds, trigger: strum ? 'onset' : 'now' }, 'captured', signal).then((r) => finish(r.samples, r.sampleRate, 0));
    return { zero: null, done };
  }
  const t = timingOf(w.chart);
  const start = audio.time + 0.35;
  const zero = start + t.lead;
  const beats = Math.round((t.seconds - t.lead) / t.beat);
  const clicks: number[] = [];
  for (let i = 0; i < 4 + beats; i++) clicks.push(start + i * t.beat);
  // Clicks are handed over a little ahead of time, so stopping a take also stops them.
  const timer = setInterval(() => {
    while (clicks.length && clicks[0] < audio.time + 0.3) {
      const at = clicks.shift()!;
      click(audio, at, Math.round((at - start) / t.beat) % 4 === 0);
    }
  }, 40);
  signal.addEventListener('abort', () => clearInterval(timer));
  const offset = timingOffset();
  sim.ask({ kind: 'piece', notes: t.notes, at: zero + audio.outputDelay, attack: p.attack === 'fingers' ? 'finger' : 'pick', plain: w.plain });
  const done = audio.request({ type: 'capture', id, seconds: 0.35 + t.seconds + offset, trigger: 'now' }, 'captured', signal)
    .then((r) => finish(r.samples, r.sampleRate, zero + offset - r.startTime))
    .finally(() => clearInterval(timer));
  return { zero, done };
}

function soundProblem(x: Float32Array): string | null {
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i]);
    if (v > peak) peak = v;
    if (v > 0.998) clipped++;
  }
  if (clipped > 3) return 'That was too loud and got cut off. Turn the gain on your interface down a little and record it again.';
  if (toDb(peak * peak) < -40) return 'I hardly heard anything. Check the gain and the volume knob on your guitar, then record it again.';
  return null;
}

export const lab = {
  async list(): Promise<TakeNote[]> {
    return (await storage.get<TakeNote[]>(INDEX)) ?? [];
  },
  async keep(r: Recorded, prompt: string): Promise<{ takes: TakeNote[]; score: TakeScore }> {
    await storage.saveTake({ id: r.label.id, label: r.label, samples: r.samples });
    const takes = [...(await lab.list()), { id: r.label.id, prompt, source: r.label.source, at: r.label.recordedAt }];
    await storage.set(INDEX, takes);
    return { takes, score: scoreTake(r.label, r.samples, r.label.sampleRate) };
  },
  async removeAll(): Promise<void> {
    for (const t of await lab.list()) await storage.removeTake(t.id);
    await storage.set(INDEX, []);
  },
  /** One ZIP with a WAV and a JSON file per take. */
  async export(): Promise<{ blob: Blob; name: string }> {
    const takes = await storage.takes();
    const files = takes.flatMap((t) => [
      { name: `${t.id}.wav`, data: encodeWav(t.samples, t.label.sampleRate, 24) },
      { name: `${t.id}.json`, data: new TextEncoder().encode(JSON.stringify(t.label, null, 1)) },
    ]);
    return { blob: new Blob(writeZip(files), { type: 'application/zip' }), name: `fretcoach-takes-${new Date().toISOString().slice(0, 10)}.zip` };
  },
};

/** Play a take back to check it. */
export function listen(r: Recorded): () => void {
  const ctx = audio.ctx!;
  const b = ctx.createBuffer(1, r.samples.length, r.label.sampleRate);
  b.getChannelData(0).set(r.samples);
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.connect(audio.master!);
  s.start();
  return () => s.stop();
}
