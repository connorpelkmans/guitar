/** Keeps the stage from ever getting in the way: steps the picture down when frames come late, and gives up in the end. */
export interface Level { ratio: number; shadows: boolean; beams: boolean; fps: number }
export const LEVELS: readonly Level[] = [
  { ratio: 1.5, shadows: true, beams: true, fps: 30 },
  { ratio: 1, shadows: true, beams: true, fps: 30 },
  { ratio: 0.8, shadows: false, beams: true, fps: 30 },
  { ratio: 0.6, shadows: false, beams: false, fps: 24 },
];

export type Verdict = 'keep' | 'lower' | 'hide';

export class Governor {
  level: number;
  private late = 0;
  private seen = 0;
  private sum = 0;
  constructor(start = 0) { this.level = start; }
  /**
   * Call once per drawn frame with the time since the last one and the time spent drawing, ms.
   * Judges stretches of 40 frames, so a single hiccup changes nothing.
   */
  frame(gap: number, work: number): Verdict {
    if (gap > 1000) return 'keep';
    const goal = 1000 / LEVELS[this.level].fps;
    this.seen++;
    this.sum += work;
    if (gap > goal * 1.45) this.late++;
    if (this.seen < 40) return 'keep';
    const bad = this.late / this.seen > 0.3 || this.sum / this.seen > 14;
    const awful = this.late / this.seen > 0.8 && this.sum / this.seen > 40;
    this.seen = this.late = this.sum = 0;
    if (!bad) return 'keep';
    if (awful || this.level === LEVELS.length - 1) return 'hide';
    this.level++;
    return 'lower';
  }
}

/** Programs that draw without a graphics card. Too slow for this, and they would take time from the music. */
export const isSoftware = (renderer: string): boolean => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
