/** Makes a clean sheet look like a phone photo of it: tilted, a little bent, unevenly lit, blurred, noisy. */
import type { Rng } from '../../src/engine/rng';

export interface Rgba {
  w: number;
  h: number;
  rgba: Uint8Array;
}

export function photo(src: Rgba, rng: Rng): Rgba {
  const u = (a: number, b: number): number => a + (b - a) * rng.next();
  // A phone gives a page far more pixels than a small screenshot of it has.
  const zoom = Math.max(1, 2200 / src.w);
  const w = Math.round(src.w * zoom * 1.12);
  const h = Math.round(src.h * zoom * 1.12);
  const angle = u(-0.07, 0.07);
  const tilt = [u(-0.05, 0.05), u(-0.05, 0.05)];
  const curl = u(-0.006, 0.006) * src.w;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const light = [u(0.55, 1), u(-0.3, 0.3), u(-0.3, 0.3)];
  const noise = u(2, 9);
  const soft = u(0.3, 1.1);
  const gray = new Float32Array(w * h);
  const at = (x: number, y: number): number => {
    if (zoom === 1) return dot(Math.floor(x), Math.floor(y));
    const u0 = Math.floor(x - 0.5);
    const v0 = Math.floor(y - 0.5);
    const a = x - 0.5 - u0;
    const b = y - 0.5 - v0;
    const c4 = [dot(u0, v0), dot(u0 + 1, v0), dot(u0, v0 + 1), dot(u0 + 1, v0 + 1)];
    return Math.min(...c4) < 0 ? -1 : (c4[0] * (1 - a) + c4[1] * a) * (1 - b) + (c4[2] * (1 - a) + c4[3] * a) * b;
  };
  const dot = (xi: number, yi: number): number => {
    if (xi < 0 || yi < 0 || xi >= src.w || yi >= src.h) return -1;
    const p = (yi * src.w + xi) * 4;
    const a = src.rgba[p + 3] / 255;
    return (0.3 * src.rgba[p] + 0.59 * src.rgba[p + 1] + 0.11 * src.rgba[p + 2]) * a + 255 * (1 - a);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - w / 2) / (src.w * zoom);
    const dy = (y - h / 2) / (src.h * zoom);
    const k = 1 + tilt[0] * dx + tilt[1] * dy;
    const px = (dx / k) * src.w;
    const py = (dy / k) * src.h;
    const sx = px * c + py * s + src.w / 2;
    const sy = -px * s + py * c + src.h / 2 + curl * Math.sin((px / src.w) * Math.PI * 2);
    let v = 0;
    let n = 0;
    for (const [a, b] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
      const g = at(sx + a + 0.5, sy + b + 0.5);
      v += g < 0 ? 96 : g;
      n++;
    }
    gray[y * w + x] = (v / n) * (light[0] + light[1] * dx + light[2] * dy);
  }
  // Out of focus: a small blur, weighted from centre outwards.
  const out = new Uint8Array(w * h * 4);
  const side = Math.exp(-1 / (2 * soft * soft));
  const corner = side * side;
  const total = 1 + 4 * side + 4 * corner;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = (a: number, b: number): number => gray[Math.min(h - 1, Math.max(0, y + b)) * w + Math.min(w - 1, Math.max(0, x + a))];
    const v = (g(0, 0) + side * (g(1, 0) + g(-1, 0) + g(0, 1) + g(0, -1)) + corner * (g(1, 1) + g(-1, 1) + g(1, -1) + g(-1, -1))) / total;
    const z = Math.sqrt(-2 * Math.log(rng.next() + 1e-12)) * Math.cos(2 * Math.PI * rng.next());
    const q = Math.max(0, Math.min(255, v + z * noise));
    const p = (y * w + x) * 4;
    out[p] = Math.min(255, q * 1.02);
    out[p + 1] = q;
    out[p + 2] = q * 0.94;
    out[p + 3] = 255;
  }
  return { w, h, rgba: out };
}

/** The same picture in fewer pixels, as when a full page is saved small: staves of a few pixels, soft edges. */
export function shrink(src: Rgba, by: number): Rgba {
  const w = Math.round(src.w * by);
  const h = Math.round(src.h * by);
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = x / by;
    const y0 = y / by;
    const x1 = Math.min(src.w, (x + 1) / by);
    const y1 = Math.min(src.h, (y + 1) / by);
    const sum = [0, 0, 0];
    let all = 0;
    for (let sy = Math.floor(y0); sy < y1; sy++) for (let sx = Math.floor(x0); sx < x1; sx++) {
      const part = (Math.min(sx + 1, x1) - Math.max(sx, x0)) * (Math.min(sy + 1, y1) - Math.max(sy, y0));
      const o = (sy * src.w + sx) * 4;
      // See-through paper is white.
      const a = src.rgba[o + 3] / 255;
      for (let c = 0; c < 3; c++) sum[c] += part * (src.rgba[o + c] * a + 255 * (1 - a));
      all += part;
    }
    for (let c = 0; c < 3; c++) rgba[(y * w + x) * 4 + c] = Math.round(sum[c] / all);
    rgba[(y * w + x) * 4 + 3] = 255;
  }
  return { w, h, rgba };
}
