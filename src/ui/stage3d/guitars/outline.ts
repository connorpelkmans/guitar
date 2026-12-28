/**
 * Outlines in millimetres. x runs along the strings from the bridge (0) toward the headstock, y toward the low strings.
 * That is how a right-handed player's guitar looks from the front.
 */
export type Point = [x: number, y: number];
/** A point, with "c" where the line turns sharply. The number after it rounds that corner, in mm. */
export type Knot = [x: number, y: number, corner?: 'c', round?: number];

/** A smooth closed line through all knots, straight where two corners follow each other. */
export function trace(knots: readonly Knot[], step = 4): Point[] {
  const n = knots.length;
  const first = knots.findIndex((k) => k[2] === 'c');
  const out: Point[] = [];
  if (first < 0) {
    for (let i = 0; i < n; i++) curve(at(knots, i - 1), at(knots, i), at(knots, i + 1), at(knots, i + 2), step, out);
    return out;
  }
  const order = [...knots.slice(first), ...knots.slice(0, first + 1)];
  let run: Knot[] = [order[0]];
  const cornersAt: { i: number; r: number }[] = [];
  for (let k = 1; k < order.length; k++) {
    run.push(order[k]);
    if (order[k][2] !== 'c') continue;
    cornersAt.push({ i: out.length, r: run[0][3] ?? 0 });
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i];
      const b = run[i + 1];
      // Ends run on straight.
      const before: Knot = i > 0 ? run[i - 1] : run.length === 2 ? a : [2 * a[0] - b[0], 2 * a[1] - b[1]];
      const after: Knot = i + 2 < run.length ? run[i + 2] : run.length === 2 ? b : [2 * b[0] - a[0], 2 * b[1] - a[1]];
      curve(before, a, b, after, step, out);
    }
    run = [order[k]];
  }
  return roundCorners(out, cornersAt, step);
}

const at = (knots: readonly Knot[], i: number): Knot => knots[(i + knots.length) % knots.length];

/** Centripetal Catmull-Rom from b to c, without c itself. */
function curve(a: Knot, b: Knot, c: Knot, d: Knot, step: number, out: Point[]): void {
  const len = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const n = Math.max(1, Math.round(len / step));
  const gap = (p: Knot, q: Knot): number => Math.max(1e-4, Math.sqrt(Math.hypot(p[0] - q[0], p[1] - q[1])));
  const t1 = gap(a, b);
  const t2 = t1 + gap(b, c);
  const t3 = t2 + gap(c, d);
  for (let i = 0; i < n; i++) {
    const t = t1 + ((t2 - t1) * i) / n;
    const mix = (p: number, q: number, u: number, v: number): number => p + ((q - p) * (t - u)) / (v - u);
    const one = (k: 0 | 1): number => {
      const a1 = mix(a[k], b[k], 0, t1);
      const a2 = mix(b[k], c[k], t1, t2);
      const a3 = mix(c[k], d[k], t2, t3);
      return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
    };
    out.push([one(0), one(1)]);
  }
}

/** Replaces each corner by an arc-like curve that starts `r` before it and ends `r` after it. */
function roundCorners(line: Point[], corners: { i: number; r: number }[], step: number): Point[] {
  const n = line.length;
  const drop = new Uint8Array(n);
  const extra = new Map<number, Point[]>();
  for (const { i, r } of corners) {
    if (r <= 0) continue;
    const walk = (dir: 1 | -1): { p: Point; passed: number[] } => {
      let left = r;
      let k = i;
      const passed: number[] = [];
      for (let guard = 0; guard < n; guard++) {
        const next = (k + dir + n) % n;
        const d = Math.hypot(line[next][0] - line[k][0], line[next][1] - line[k][1]);
        if (d >= left) return { p: [line[k][0] + ((line[next][0] - line[k][0]) * left) / d, line[k][1] + ((line[next][1] - line[k][1]) * left) / d], passed };
        left -= d;
        k = next;
        passed.push(k);
      }
      return { p: line[k], passed };
    };
    const a = walk(-1);
    const b = walk(1);
    for (const k of [...a.passed, ...b.passed]) drop[k] = 1;
    const m = Math.max(3, Math.round((r * 1.6) / step));
    extra.set(i, Array.from({ length: m + 1 }, (_, k): Point => {
      const t = k / m;
      const u = 1 - t;
      return [u * u * a.p[0] + 2 * u * t * line[i][0] + t * t * b.p[0], u * u * a.p[1] + 2 * u * t * line[i][1] + t * t * b.p[1]];
    }));
  }
  const out: Point[] = [];
  for (let k = 0; k < n; k++) {
    const e = extra.get(k);
    if (e) out.push(...e);
    else if (!drop[k]) out.push(line[k]);
  }
  return out;
}

export const mirror = (half: readonly Knot[]): Knot[] => [...half, ...[...half].reverse().map(([x, y, c, r]): Knot => (c ? [x, -y, c, r] : [x, -y]))];

/** Positive for lines that run counterclockwise. */
export function area(p: readonly Point[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a / 2;
}

/** Distance from a point to the line, positive inside. */
export function depth(p: readonly Point[], x: number, y: number): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j];
    const [bx, by] = p[i];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
    if (d < best) best = d;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}
