/**
 * Screenshots of a player often catch its playback line: a thin coloured stroke from above the tab to below it, which
 * looks just like a bar line once the colours are gone. This takes it out while there are still colours to go by.
 */

interface Stroke {
  /** First and last column, with its soft edges. */
  from: number;
  to: number;
  y0: number;
  y1: number;
  /** Its colour as shares of the paper's, one for red, green and blue. */
  tint: [number, number, number];
}

/** How far to the side the paper is looked at. Playback lines are thinner than this. */
const SIDE = 12;
const COLOURED = 0.1;
const SHORTEST = 60;

/** Grey ink takes the same from red, green and blue. */
const isColour = (share: readonly [number, number, number]): boolean => {
  const least = Math.min(...share);
  const apart = Math.max(...share) - least;
  return apart > COLOURED && apart > (1 - least) * 0.35;
};
const spread = (a: number, b: number, c: number): number => Math.max(a, b, c) - Math.min(a, b, c);
const median = (xs: number[]): number => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** The picture without playback lines, or the very same pixels when there are none. */
export function withoutCursor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8ClampedArray | Uint8Array {
  if (w < SIDE * 4 || h < SHORTEST) return rgba;
  let bright = 0;
  let n = 0;
  let colours = 0;
  for (let i = 0; i < rgba.length; i += 4 * 7) {
    n++;
    if (rgba[i + 1] > 110) bright++;
    if (spread(rgba[i], rgba[i + 1], rgba[i + 2]) > 20) colours++;
  }
  if (colours === 0) return rgba;
  // On a dark screen the ink is bright, so everything is looked at the other way round.
  const dark = bright < n / 2;
  const strokes = findStrokes(rgba, w, h, dark);
  // A player has one line, two at most. More of them are the bar lines of a coloured print.
  if (strokes.length === 0 || strokes.length > 2 || colouredPrint(rgba, w, dark, strokes)) return rgba;
  const out = new Uint8ClampedArray(rgba);
  for (const s of strokes) erase(out, w, dark, s);
  return out;
}

function findStrokes(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, dark: boolean): Stroke[] {
  const at = (x: number, y: number, c: number): number => (dark ? 255 - rgba[(y * w + x) * 4 + c] : rgba[(y * w + x) * 4 + c]);
  const PAPER = 0;
  const COLOUR = 1;
  const INK = 2;
  /** What one pixel is, next to the paper on both sides of it. A marked bar can end right there, so each side counts. */
  const kind = (x: number, y: number): number => {
    let sides = 0;
    let coloured = 0;
    let paper = 0;
    for (const side of [x - SIDE, x + SIDE]) {
      const [r, g, b] = [at(side, y, 0), at(side, y, 1), at(side, y, 2)];
      if (Math.min(r, g, b) < 140) continue;
      const share = [at(x, y, 0) / r, at(x, y, 1) / g, at(x, y, 2) / b] as const;
      sides++;
      if (isColour(share)) coloured++;
      else if (share[1] > 0.93) paper++;
    }
    return sides === 0 ? INK : coloured === sides ? COLOUR : paper > 0 ? PAPER : INK;
  };
  interface Run { x: number; y0: number; y1: number }
  const runs: Run[] = [];
  for (let x = SIDE; x < w - SIDE; x++) {
    let start = -1;
    let last = 0;
    let coloured = 0;
    const end = (): void => {
      // Staff lines and numbers interrupt it, paper doesn't.
      if (start >= 0 && last - start >= SHORTEST && coloured > (last - start) * 0.55) runs.push({ x, y0: start, y1: last });
      start = -1;
      coloured = 0;
    };
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      const plain = spread(rgba[i], rgba[i + 1], rgba[i + 2]) < 6;
      const k = plain && start < 0 ? PAPER : kind(x, y);
      if (k === COLOUR) {
        if (start < 0) start = y;
        last = y;
        coloured++;
      } else if (start >= 0 && ((k === PAPER && y - last > 3) || y - last > 60)) end();
    }
    end();
  }
  const groups: Run[][] = [];
  for (const r of runs) {
    const g = groups.find((q) => r.x - q[q.length - 1].x <= 2 && r.y0 < q[0].y1 && r.y1 > q[0].y0);
    if (g) g.push(r);
    else groups.push([r]);
  }
  return groups.flatMap((g): Stroke[] => {
    const from = g[0].x;
    const to = g[g.length - 1].x;
    const y0 = median(g.map((r) => r.y0));
    const y1 = median(g.map((r) => r.y1));
    if (to - from >= SIDE || y1 - y0 < (to - from + 1) * 12) return [];
    // The coloured seams some screens put beside black lines don't count: its darkest column has to be coloured itself.
    let best: { sum: number; tint: [number, number, number] } | null = null;
    for (let x = Math.max(SIDE, from - 3); x <= Math.min(w - SIDE - 1, to + 3); x++) {
      const tint = shares(at, x, y0, y1);
      const sum = tint[0] + tint[1] + tint[2];
      if (!best || sum < best.sum) best = { sum, tint };
    }
    if (!best || !isColour(best.tint)) return [];
    return [{ from: Math.max(0, from - 3), to: Math.min(w - 1, to + 3), y0: Math.max(0, y0 - 2), y1: Math.min(h - 1, y1 + 2), tint: best.tint }];
  });
}

/** The colour of a column on bare paper, as shares of the paper beside it. */
function shares(at: (x: number, y: number, c: number) => number, x: number, y0: number, y1: number): [number, number, number] {
  const all: number[][] = [[], [], []];
  for (let y = y0; y <= y1; y++) {
    const paper = [0, 1, 2].map((c) => (at(x - SIDE, y, c) + at(x + SIDE, y, c)) / 2);
    if (Math.min(...paper) < 140) continue;
    for (let c = 0; c < 3; c++) all[c].push(at(x, y, c) / paper[c]);
  }
  return all.map((a) => (a.length ? median(a) : 1)) as [number, number, number];
}

/** Is the rest of the ink coloured as well? Then a coloured stroke may be a bar line like any other. */
function colouredPrint(rgba: Uint8ClampedArray | Uint8Array, w: number, dark: boolean, strokes: readonly Stroke[]): boolean {
  let ink = 0;
  let coloured = 0;
  for (const s of strokes) for (let y = s.y0; y <= s.y1; y++) for (let x = Math.max(0, s.from - 400); x < Math.min(w, s.to + 400); x += 3) {
    if (strokes.some((q) => x >= q.from - 2 && x <= q.to + 2)) continue;
    const i = (y * w + x) * 4;
    const [r, g, b] = [0, 1, 2].map((c) => (dark ? 255 - rgba[i + c] : rgba[i + c]));
    if (r + g + b > 360) continue;
    ink++;
    if (spread(r, g, b) > 45) coloured++;
  }
  return ink > 0 && coloured > ink * 0.3;
}

function erase(out: Uint8ClampedArray, w: number, dark: boolean, s: Stroke): void {
  const before = new Uint8ClampedArray(out);
  const seen = (x: number, y: number, c: number): number => (dark ? 255 - before[(y * w + x) * 4 + c] : before[(y * w + x) * 4 + c]);
  const left = Math.max(0, s.from - 2);
  const right = Math.min(w - 1, s.to + 2);
  for (let x = s.from; x <= s.to; x++) {
    const tint = shares(seen, Math.min(w - SIDE - 1, Math.max(SIDE, x)), s.y0, s.y1);
    for (let y = s.y0; y <= s.y1; y++) for (let c = 0; c < 3; c++) {
      // Whatever shines through it stays, and a line that goes on at both sides also goes on under it.
      const cleared = Math.min(255, seen(x, y, c) / Math.max(0.05, Math.min(1, tint[c])));
      const beside = Math.max(seen(left, y, c), seen(right, y, c));
      const v = Math.min(cleared, beside);
      out[(y * w + x) * 4 + c] = dark ? 255 - v : v;
    }
  }
}
