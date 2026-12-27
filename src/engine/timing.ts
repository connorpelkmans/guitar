/** Latency calibration: the player plays along to clicks; the median difference is the offset. */
import { median } from './fft';

export interface OffsetResult {
  offsetMs: number;
  /** Median absolute deviation, ms: how steady the playing was. */
  spreadMs: number;
  used: number;
  /** False when there were too few or too scattered taps to trust. */
  steady: boolean;
}

/** Pair each click with the nearest onset. Times in seconds on the same clock. */
export function matchTaps(clicks: readonly number[], onsets: readonly number[], reach = 0.28): number[] {
  const out: number[] = [];
  const used = new Set<number>();
  for (const c of clicks) {
    let best = -1;
    for (let i = 0; i < onsets.length; i++) {
      if (used.has(i) || Math.abs(onsets[i] - c) > reach) continue;
      if (best < 0 || Math.abs(onsets[i] - c) < Math.abs(onsets[best] - c)) best = i;
    }
    if (best >= 0) {
      used.add(best);
      out.push((onsets[best] - c) * 1000);
    }
  }
  return out;
}

export function estimateOffset(clicks: readonly number[], onsets: readonly number[]): OffsetResult {
  const d = matchTaps(clicks, onsets);
  if (d.length === 0) return { offsetMs: 0, spreadMs: 0, used: 0, steady: false };
  const offsetMs = median(d);
  const spreadMs = median(d.map((x) => Math.abs(x - offsetMs)));
  return { offsetMs, spreadMs, used: d.length, steady: d.length >= Math.max(5, clicks.length * 0.6) && spreadMs < 30 };
}
