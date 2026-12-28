/** Makes a clean sheet look like a phone photo of it: tilted, a little bent, unevenly lit, blurred, noisy. */
import type { Rng } from '../../src/engine/rng';

export interface Rgba {
  w: number;
  h: number;
  rgba: Uint8Array;
}

export function photo(src: Rgba, rng: Rng): Rgba {
  const u = (a: number, b: number): number => a + (b - a) * rng.next();
  const w = Math.round(src.w * 1.12);
  const h = Math.round(src.h * 1.12);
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
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= src.w || yi >= src.h) return -1;
    const p = (yi * src.w + xi) * 4;
    const a = src.rgba[p + 3] / 255;
    return (0.3 * src.rgba[p] + 0.59 * src.rgba[p + 1] + 0.11 * src.rgba[p + 2]) * a + 255 * (1 - a);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - w / 2) / src.w;
    const dy = (y - h / 2) / src.h;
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
