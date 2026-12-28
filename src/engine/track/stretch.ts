/**
 * Plays a recording slower or in another key: short overlapping pieces, each taken from where it continues the one
 * before it best (WSOLA). Slower keeps the pitch; another key keeps the speed. Pure, runs in a worker.
 */
export class Stretcher {
  private readonly size: number;
  private readonly hop: number;
  private readonly search: number;
  private readonly window: Float32Array;
  private readonly mono: Float32Array;
  /** Source samples per stretched sample. */
  private pace = 1;
  /** Stretched samples per sample that comes out. */
  private pitch = 1;
  private from = 0;
  private piece = 0;
  private last = 0;
  private made: Float32Array[] = [];
  /** How many stretched samples are finished, and which one `made` starts with. */
  private ready = 0;
  private base = 0;
  private out = 0;

  constructor(private readonly channels: readonly Float32Array[], sampleRate: number, mono?: Float32Array) {
    this.hop = Math.round(sampleRate * 0.03);
    this.size = this.hop * 2;
    this.search = Math.round(sampleRate * 0.01);
    this.window = Float32Array.from({ length: this.size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.size));
    this.mono = mono ?? monoOf(channels);
  }

  /** `from` is a sample of the recording; `shift` in semitones. */
  begin(from: number, speed: number, shift = 0): void {
    this.pitch = 2 ** (shift / 12);
    this.pace = speed / this.pitch;
    this.from = from;
    this.piece = -1;
    this.last = NaN;
    this.base = -this.hop;
    this.ready = -this.hop;
    this.out = 0;
    this.made = this.channels.map(() => new Float32Array(this.size * 64));
  }

  private add(): void {
    const { size, hop, window, mono } = this;
    // The middle of a piece belongs to the moment it stands for, so attacks come neither early nor late.
    const ideal = Math.round(this.from + (this.piece * hop + hop) * this.pace - hop);
    let at = ideal;
    if (!Number.isNaN(this.last) && ideal !== this.last + hop) {
      const next = this.last + hop;
      const match = (pos: number, step: number): number => {
        let xy = 0;
        let yy = 1e-9;
        for (let i = 0; i < size; i += step) {
          const y = mono[pos + i] ?? 0;
          xy += (mono[next + i] ?? 0) * y;
          yy += y * y;
        }
        return xy / Math.sqrt(yy);
      };
      let best = -Infinity;
      const look = (a: number, b: number, by: number, step: number): void => {
        for (let p = a; p <= b; p += by) {
          const m = match(p, step);
          if (m > best) [best, at] = [m, p];
        }
      };
      look(ideal - this.search, ideal + this.search, 6, 5);
      best = -Infinity;
      look(at - 6, at + 6, 1, 3);
    }
    this.last = at;
    const start = this.piece * hop - this.base;
    if (start + size > this.made[0].length) this.grow(start + size);
    this.channels.forEach((c, k) => {
      const m = this.made[k];
      for (let i = 0; i < size; i++) m[start + i] += (c[at + i] ?? 0) * window[i];
    });
    this.piece++;
    this.ready = this.piece * hop;
  }

  private grow(length: number): void {
    this.made = this.made.map((m) => {
      const bigger = new Float32Array(Math.max(length, m.length * 2));
      bigger.set(m);
      return bigger;
    });
  }

  /** The next samples of every channel. */
  next(frames: number): Float32Array<ArrayBuffer>[] {
    const need = Math.ceil((this.out + frames) * this.pitch) + 3;
    while (this.ready < need) this.add();
    const out = this.made.map((m) => {
      const y = new Float32Array(frames);
      for (let n = 0; n < frames; n++) {
        const p = (this.out + n) * this.pitch - this.base;
        const i = Math.floor(p);
        const t = p - i;
        if (t < 1e-9) {
          y[n] = m[i];
          continue;
        }
        const [a, b, c, d] = [m[i - 1] ?? 0, m[i], m[i + 1], m[i + 2]];
        y[n] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      }
      return y;
    });
    this.out += frames;
    // Forget what has been played.
    const old = Math.floor(this.out * this.pitch) - 4 - this.base;
    if (old > this.size * 32) {
      for (const m of this.made) {
        m.copyWithin(0, old);
        m.fill(0, m.length - old);
      }
      this.base += old;
    }
    return out;
  }
}

export function monoOf(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const x = new Float32Array(channels[0].length);
  for (const c of channels) for (let i = 0; i < x.length; i++) x[i] += c[i] / channels.length;
  return x;
}
