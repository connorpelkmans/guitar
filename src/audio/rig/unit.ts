/** What every amp and pedal has in common: knobs that glide, one or two channels, a block at a time. */
import type { Control } from './catalog';
import { Oversampler } from './filters';

/** Longest block a unit is ever given. */
export const BLOCK = 128;

export interface Bus {
  readonly l: Float32Array;
  readonly r: Float32Array;
  /** Left and right differ. Otherwise only `l` counts. */
  wide: boolean;
  /** After the amp there is room for two channels, before it there isn't. */
  readonly stereo: boolean;
}

export abstract class Unit {
  private readonly names: Map<string, number>;
  private readonly glide: Uint8Array;
  private readonly now: Float64Array;
  private readonly want: Float64Array;
  /** Follows `want`, and `now` follows it: an eased start and end. */
  private readonly lead: Float64Array;
  private fresh = true;

  constructor(protected readonly fs: number, controls: readonly Control[]) {
    this.names = new Map(controls.map((c, i) => [c.id, i]));
    this.glide = Uint8Array.from(controls, (c) => (c.options ? 0 : 1));
    this.now = Float64Array.from(controls, (c) => c.def);
    this.want = Float64Array.from(this.now);
    this.lead = Float64Array.from(this.now);
  }

  set(values: Readonly<Record<string, number>>): void {
    for (const [id, v] of Object.entries(values)) {
      const i = this.names.get(id);
      if (i !== undefined && Number.isFinite(v)) this.want[i] = v;
    }
  }

  /** A knob as 0 to 1. */
  protected knob(id: string): number {
    return this.now[this.names.get(id)!] / 10;
  }
  /** A switch as the number of its position. */
  protected pick(id: string): number {
    return Math.round(this.now[this.names.get(id)!]);
  }

  /** Moves the knobs a little closer to where they were turned: there within about a tenth of a second. */
  private follow(): void {
    let moved = this.fresh;
    for (let i = 0; i < this.now.length; i++) {
      const { want, lead, now } = this;
      if (now[i] === want[i]) {
        lead[i] = want[i];
        continue;
      }
      if (this.fresh || !this.glide[i] || Math.abs(want[i] - now[i]) + Math.abs(want[i] - lead[i]) < 0.005) lead[i] = now[i] = want[i];
      else {
        lead[i] += (want[i] - lead[i]) * 0.2;
        now[i] += (lead[i] - now[i]) * 0.2;
      }
      moved = true;
    }
    if (moved) this.turned();
    this.fresh = false;
  }

  run(bus: Bus, n: number): void {
    this.follow();
    this.process(bus, n);
  }

  /** Forget what sounded before. */
  clear(): void {
    this.fresh = true;
    this.reset();
  }

  /** Samples this unit needs before its sound comes out. */
  get delay(): number {
    return 0;
  }

  protected abstract turned(): void;
  protected abstract process(bus: Bus, n: number): void;
  protected abstract reset(): void;
}

/** One channel in, one out. A stereo signal is mixed together first. */
export abstract class MonoUnit extends Unit {
  protected process(bus: Bus, n: number): void {
    if (bus.wide) {
      for (let i = 0; i < n; i++) bus.l[i] = 0.5 * (bus.l[i] + bus.r[i]);
      bus.wide = false;
    }
    this.mono(bus.l, n);
  }
  protected abstract mono(x: Float32Array, n: number): void;
}

/** Anything that distorts: works at four times the rate. */
export abstract class DriveUnit extends MonoUnit {
  protected readonly over = new Oversampler(BLOCK);
  protected readonly fast: number;
  constructor(fs: number, controls: readonly Control[]) {
    super(fs, controls);
    this.fast = fs * Oversampler.TIMES;
  }
  override get delay(): number {
    return this.over.delay;
  }
  protected mono(x: Float32Array, n: number): void {
    const y = this.over.up(x, n);
    this.drive(y, n * Oversampler.TIMES);
    this.over.down(x, n);
  }
  protected reset(): void {
    this.over.reset();
    this.quiet();
  }
  protected abstract drive(y: Float64Array, n: number): void;
  protected abstract quiet(): void;
}
