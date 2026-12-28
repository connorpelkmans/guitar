/** Someone's own recording as the backing: plays any part of it on the audio clock, at any speed. */
import type { Chart } from '../engine/chart';
import type { Fit, TrackMap } from '../engine/track/fit';
import TrackWorker from './track.worker?worker';
import type { TrackAnswer, TrackJob } from './track.worker';

/** Seconds per piece while the recording is slowed down, and how far ahead pieces are made. */
const PIECE = 0.5;
const AHEAD = 2.5;
const FADE = 0.006;

interface Run {
  id: number;
  out: GainNode;
  sources: AudioBufferSourceNode[];
  /** When the next piece starts, in samples on the audio clock. */
  next: number;
  end: number;
  asked: boolean;
  timer?: ReturnType<typeof setInterval>;
}

export class Recording {
  readonly output: GainNode;
  readonly seconds: number;
  private readonly level: GainNode;
  private readonly worker = new TrackWorker();
  private readonly waiting = new Map<number, (a: TrackAnswer) => void>();
  private readonly runs = new Set<Run>();
  private ids = 1;

  private constructor(private readonly ctx: AudioContext, private readonly buffer: AudioBuffer) {
    this.seconds = buffer.duration;
    this.output = ctx.createGain();
    this.level = ctx.createGain();
    this.level.gain.value = loudness(buffer);
    this.level.connect(this.output);
    this.worker.onmessage = (e: MessageEvent<TrackAnswer>) => this.waiting.get(e.data.id)?.(e.data);
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice());
    this.tell({ type: 'load', channels, sampleRate: buffer.sampleRate }, channels.map((c) => c.buffer));
  }

  /** Throws when the browser can't read the file. */
  static async open(ctx: AudioContext, file: Blob): Promise<Recording> {
    return new Recording(ctx, await ctx.decodeAudioData(await file.arrayBuffer()));
  }

  private tell(job: TrackJob, give: Transferable[] = []): void {
    this.worker.postMessage(job, give);
  }

  private ask<T extends TrackAnswer>(make: (id: number) => TrackJob): Promise<T> {
    const id = this.ids++;
    return new Promise((resolve) => {
      this.waiting.set(id, (a) => {
        this.waiting.delete(id);
        resolve(a as T);
      });
      this.tell(make(id));
    });
  }

  fit(chart: Chart): Promise<{ fit: Fit | null; cents: number }> {
    return this.ask<{ id: number; fit: Fit | null; cents: number }>((id) => ({ type: 'fit', id, chart }));
  }

  async bars(chart: Chart, map: TrackMap): Promise<(number | null)[]> {
    return (await this.ask<{ id: number; bars: (number | null)[] }>((id) => ({ type: 'bars', id, chart, map }))).bars;
  }

  /** Loudest value in each of `n` equal parts, for a picture. */
  peaks(n: number): number[] {
    const x = this.buffer.getChannelData(0);
    const out = Array.from({ length: n }, (_, i) => {
      let top = 0;
      for (let k = Math.floor((i * x.length) / n), end = Math.floor(((i + 1) * x.length) / n); k < end; k += 7) top = Math.max(top, Math.abs(x[k]));
      return top;
    });
    const most = Math.max(...out, 1e-6);
    return out.map((v) => v / most);
  }

  /** Plays `from` to `to` (seconds in the recording) so that `from` sounds at `at` on the audio clock. */
  play(at: number, from: number, to: number, speed = 1, shift = 0): void {
    const { ctx } = this;
    if (from < 0) {
      at -= from / speed;
      from = 0;
    }
    const until = at + (Math.min(to, this.seconds) - from) / speed;
    if (until <= at) return;
    const out = ctx.createGain();
    out.connect(this.level);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(1, at + FADE);
    out.gain.setValueAtTime(1, until - FADE);
    out.gain.linearRampToValueAtTime(0, until);
    const run: Run = { id: this.ids++, out, sources: [], next: Math.round(at * ctx.sampleRate), end: until, asked: false };
    this.runs.add(run);
    if (speed === 1 && shift === 0) {
      const s = ctx.createBufferSource();
      s.buffer = this.buffer;
      s.connect(out);
      s.start(at, from);
      s.stop(until);
      s.onended = () => this.drop(run);
      run.sources.push(s);
      return;
    }
    const frames = Math.round(PIECE * ctx.sampleRate);
    this.tell({ type: 'begin', id: run.id, from: Math.round(from * this.buffer.sampleRate), speed, shift });
    const more = (): void => {
      if (ctx.currentTime > run.end + 0.1) return this.drop(run);
      if (run.asked || run.next / ctx.sampleRate > Math.min(run.end, ctx.currentTime + AHEAD)) return;
      run.asked = true;
      this.tell({ type: 'next', id: run.id, frames });
    };
    this.waiting.set(run.id, (a) => {
      if (!('samples' in a) || !this.runs.has(run)) return;
      const b = ctx.createBuffer(a.samples.length, frames, ctx.sampleRate);
      a.samples.forEach((x, i) => b.copyToChannel(x, i));
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(run.out);
      const start = run.next / ctx.sampleRate;
      // Late pieces join in where the music is by now.
      const late = Math.max(0, ctx.currentTime + 0.005 - start);
      if (late < PIECE) s.start(start + late, late);
      s.onended = () => run.sources.splice(run.sources.indexOf(s), 1);
      if (late < PIECE) run.sources.push(s);
      run.next += frames;
      run.asked = false;
      more();
    });
    run.timer = setInterval(more, 150);
    more();
  }

  private drop(run: Run): void {
    clearInterval(run.timer);
    this.waiting.delete(run.id);
    this.tell({ type: 'end', id: run.id });
    for (const s of run.sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        // Not started yet.
      }
    }
    run.out.disconnect();
    this.runs.delete(run);
  }

  stop(): void {
    for (const r of [...this.runs]) this.drop(r);
  }

  close(): void {
    this.stop();
    this.output.disconnect();
    this.worker.terminate();
  }
}

/** Brings quiet and loud recordings to about the level of the band. */
function loudness(b: AudioBuffer): number {
  const x = b.getChannelData(0);
  const size = Math.round(b.sampleRate * 0.4);
  const parts: number[] = [];
  for (let i = 0; i + size <= x.length; i += size) {
    let e = 0;
    for (let k = i; k < i + size; k += 5) e += x[k] * x[k];
    parts.push(Math.sqrt((e * 5) / size));
  }
  parts.sort((p, q) => p - q);
  const loud = parts[Math.floor(parts.length * 0.8)] ?? 0;
  return loud > 1e-4 ? Math.max(0.2, Math.min(4, 0.14 / loud)) : 1;
}
