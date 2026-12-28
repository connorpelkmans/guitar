/** Finds the beats of a recording: first how fast it goes, then every beat, so a drummer may speed up and slow down. */
import { onsetTime, type Features } from './features';

/** Beat lengths worth a try, in seconds, best first. `bpm` is what the tab says, which may be off or a guess. */
export function tempos(f: Features, bpm: number, compound = false, count = 3): number[] {
  const { onset, onsetRate: rate } = f;
  const most = Math.min(onset.length >> 1, Math.round(rate * 6.5));
  const auto = new Float64Array(most + 2);
  for (let lag = Math.floor(rate * 0.2); lag <= most; lag++) {
    let s = 0;
    for (let i = lag; i < onset.length; i++) s += onset[i] * onset[i - lag];
    auto[lag] = s / (onset.length - lag);
  }
  const at = (lag: number): number => {
    const i = Math.floor(lag);
    return i + 1 > most ? 0 : auto[i] + (auto[i + 1] - auto[i]) * (lag - i);
  };
  const found: { period: number; score: number }[] = [];
  // Slower beats are found by their halves. With two drum hits in every beat, a tracker loses its place between them.
  // Beats of three have no halves, so there it looks for the eighths.
  for (let period = compound ? 0.17 : 0.28; period <= (compound ? 0.5 : 0.58); period *= 1.004) {
    const p = period * rate;
    // Real beats repeat after two and four of them as well.
    const comb = at(p) + (compound ? 0.8 * at(3 * p) + 0.6 * at(6 * p) + 0.3 * at(2 * p) : 0.8 * at(2 * p) + 0.6 * at(4 * p) + 0.3 * at(3 * p));
    const usual = Math.exp(-0.5 * (Math.log2(period / (compound ? 0.3 : 0.42)) / 0.75) ** 2);
    const asked = Math.max(...(compound ? [0.5, 1.5] : [0.5, 1, 2]).map((k) => Math.exp(-0.5 * (Math.log2((period * bpm) / 60 / k) / 0.07) ** 2)));
    found.push({ period, score: comb * (usual + 0.35 * asked) });
  }
  const tops = found.filter((x, i) => x.score > (found[i - 1]?.score ?? -1) && x.score >= (found[i + 1]?.score ?? -1)).sort((a, b) => b.score - a.score);
  const out: number[] = [];
  for (const t of tops) if (out.length < count && out.every((o) => Math.abs(Math.log2(o / t.period)) > 0.06)) out.push(t.period);
  return out.length ? out : [60 / bpm];
}

/** Every beat in seconds, for a beat length that may drift. After Ellis, "Beat Tracking by Dynamic Programming" (2007). */
export function trackBeats(f: Features, period: number): number[] {
  const p = period * f.onsetRate;
  const n = f.onset.length;
  const soft = new Float32Array(n);
  // Two frames wide: beats of real players aren't exact.
  for (let i = 0; i < n; i++) soft[i] = Math.max(0, 0.25 * (f.onset[i - 1] ?? 0) + 0.5 * f.onset[i] + 0.25 * (f.onset[i + 1] ?? 0));
  const best = new Float64Array(n);
  const from = new Int32Array(n).fill(-1);
  const near = Math.round(p / 1.6);
  const far = Math.round(p * 1.6);
  const cost = Array.from({ length: far - near + 1 }, (_, i) => 70 * Math.log((near + i) / p) ** 2);
  for (let i = 0; i < n; i++) {
    let top = 0;
    for (let d = near; d <= far && d <= i; d++) {
      const v = best[i - d] - cost[d - near];
      if (v > top) {
        top = v;
        from[i] = i - d;
      }
    }
    best[i] = soft[i] + top;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - Math.round(p * 1.5)); i < n; i++) if (best[i] > best[end]) end = i;
  const at: number[] = [];
  for (let i = end; i >= 0; i = from[i]) at.push(i);
  at.reverse();
  return smooth(at.map((i) => onsetTime(f, i)));
}

/** Evens out what is measuring error and not the drummer: a line through the neighbours of every beat. */
export function smooth(beats: readonly number[]): number[] {
  const line = (i: number, list: readonly number[], trust: (j: number) => number): number => {
    let [w, x, y, xx, xy] = [0, 0, 0, 0, 0];
    for (let j = Math.max(0, i - 8); j <= Math.min(list.length - 1, i + 8); j++) {
      const k = Math.exp(-0.5 * ((j - i) / 3.2) ** 2) * trust(j);
      w += k; x += k * (j - i); y += k * list[j]; xx += k * (j - i) ** 2; xy += k * (j - i) * list[j];
    }
    const d = w * xx - x * x;
    return d > 1e-9 ? (y * xx - x * xy) / d : list[i];
  };
  if (beats.length < 4) return [...beats];
  const first = beats.map((_, i) => line(i, beats, () => 1));
  return beats.map((_, i) => line(i, beats, (j) => 1 / (1 + ((beats[j] - first[j]) / 0.02) ** 2)));
}
