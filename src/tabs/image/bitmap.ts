import { withoutCursor } from './cursor';

/** Grey pictures and the little arithmetic the tab reader needs on them. Ink is bright here: 0 = paper, 255 = black ink. */
export interface Ink {
  w: number;
  h: number;
  data: Uint8Array;
  /** A playback line was taken out. */
  player?: boolean;
}

const clamp = (x: number): number => (x < 0 ? 0 : x > 255 ? 255 : x);

/** RGBA pixels, as a canvas gives them, to ink on paper. Dark screens are turned round, shadows on photos evened out. */
export function inkOf(pixels: Uint8ClampedArray | Uint8Array, w: number, h: number): Ink {
  const rgba = withoutCursor(pixels, w, h);
  const light = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < light.length; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    light[i] = clamp((0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) * a + 255 * (1 - a));
  }
  return { ...inkFromLight(light, w, h), ...(rgba !== pixels ? { player: true } : {}) };
}

export function inkFromLight(light: Uint8Array, w: number, h: number): Ink {
  const count = new Uint32Array(256);
  for (const v of light) count[v]++;
  const at = (q: number): number => {
    let left = q * light.length;
    for (let v = 0; v < 256; v++) if ((left -= count[v]) <= 0) return v;
    return 255;
  };
  if (at(0.5) < 110) for (let i = 0; i < light.length; i++) light[i] = 255 - light[i];

  // Paper brightness, block by block: the bright part of each block.
  const size = Math.max(12, Math.round(Math.max(w, h) / 60));
  const bw = Math.ceil(w / size);
  const bh = Math.ceil(h / size);
  let paper = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hist.fill(0);
    let n = 0;
    for (let y = by * size; y < Math.min(h, (by + 1) * size); y++) for (let x = bx * size; x < Math.min(w, (bx + 1) * size); x++) {
      hist[light[y * w + x]]++;
      n++;
    }
    let left = n * 0.2;
    let v = 255;
    while (v > 0 && (left -= hist[v]) > 0) v--;
    paper[by * bw + bx] = Math.max(30, v);
  }
  // A block full of ink isn't dark paper: look at the neighbours too.
  const next = new Float32Array(paper.length);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const near: number[] = [];
    for (let y = Math.max(0, by - 1); y <= Math.min(bh - 1, by + 1); y++) for (let x = Math.max(0, bx - 1); x <= Math.min(bw - 1, bx + 1); x++) near.push(paper[y * bw + x]);
    near.sort((a, b) => a - b);
    next[by * bw + bx] = near[Math.floor(near.length * 0.7)];
  }
  paper = next;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / size - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(bh - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / size - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(bw - 1, x0 + 1);
      const top = paper[y0 * bw + x0] * (1 - fx + x0) + paper[y0 * bw + x1] * (fx - x0);
      const low = paper[y1 * bw + x0] * (1 - fx + x0) + paper[y1 * bw + x1] * (fx - x0);
      const white = top * (1 - fy + y0) + low * (fy - y0);
      out[y * w + x] = clamp(255 - (255 * light[y * w + x]) / white);
    }
  }
  // Pale prints and grey pencils: make the darkest ink black.
  count.fill(0);
  let inked = 0;
  for (const v of out) if (v > 40) {
    count[v]++;
    inked++;
  }
  let left = inked * 0.1;
  let dark = 255;
  while (dark > 60 && (left -= count[dark]) > 0) dark--;
  if (dark < 225) for (let i = 0; i < out.length; i++) out[i] = clamp((out[i] * 235) / dark);
  return { w, h, data: out };
}

/** Value between pixels. Outside the picture there is only paper. */
export function sample(g: Ink, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : g.data[j * g.w + i]);
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

/** Average over a box around every pixel, for shrinking without losing thin lines. */
export function blur(g: Ink, radius: number): Ink {
  if (radius < 1) return g;
  const { w, h } = g;
  const pass = (src: Uint8Array, n: number, m: number, step: number, line: number): Uint8Array => {
    const out = new Uint8Array(src.length);
    for (let j = 0; j < m; j++) {
      let sum = 0;
      const base = j * line;
      for (let i = -radius; i <= radius; i++) sum += i >= 0 && i < n ? src[base + i * step] : 0;
      for (let i = 0; i < n; i++) {
        out[base + i * step] = sum / (2 * radius + 1);
        const gone = i - radius;
        const come = i + radius + 1;
        sum += (come < n ? src[base + come * step] : 0) - (gone >= 0 ? src[base + gone * step] : 0);
      }
    }
    return out;
  };
  return { w, h, data: pass(pass(g.data, w, h, 1, w), h, w, w, 1) };
}

/** Turned by `angle` (radians, clockwise on screen) about its middle, scaled by `scale`. */
export function turn(g: Ink, angle: number, scale = 1): Ink {
  if (Math.abs(angle) < 1e-4 && scale === 1) return g;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const w = Math.round((Math.abs(c) * g.w + Math.abs(s) * g.h) * scale);
  const h = Math.round((Math.abs(s) * g.w + Math.abs(c) * g.h) * scale);
  const from = scale < 0.7 ? blur(g, Math.round(0.4 / scale)) : g;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - (w - 1) / 2) / scale;
    const dy = (y - (h - 1) / 2) / scale;
    data[y * w + x] = sample(from, dx * c + dy * s + (g.w - 1) / 2, -dx * s + dy * c + (g.h - 1) / 2);
  }
  return { w, h, data };
}

/** A quarter turn, exact. */
export function quarter(g: Ink, clockwise: boolean): Ink {
  const out = new Uint8Array(g.data.length);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const nx = clockwise ? g.h - 1 - y : y;
    const ny = clockwise ? x : g.w - 1 - x;
    out[ny * g.h + nx] = g.data[y * g.w + x];
  }
  return { w: g.h, h: g.w, data: out };
}
