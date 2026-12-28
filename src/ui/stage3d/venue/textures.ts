/** Surfaces of the venue, painted in code. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three';
import { clamp, noise } from '../guitars/paint';

export function paint(w: number, h: number, color: (x: number, y: number) => readonly [number, number, number], srgb = true): DataTexture {
  const d = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = color(i, j);
    const o = (j * w + i) * 4;
    for (let k = 0; k < 3; k++) d[o + k] = clamp(c[k]) * 255;
    d[o + 3] = 255;
  }
  const t = new DataTexture(d, w, h, RGBAFormat, UnsignedByteType);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
const grey = (v: number): readonly [number, number, number] => [v, v, v];

/** Worn black-brown stage boards. */
export const boards = (): DataTexture => paint(512, 512, (x, y) => {
  const plank = Math.floor(y / 64);
  const joint = y % 64 < 1.6 || (x + plank * 197) % 512 < 1.6;
  const tone = 0.72 + 0.4 * noise(plank * 7.3, 2);
  const grain = noise(x * 0.02 + plank * 31, y * 0.5) * 0.5 + noise(x * 0.09, y * 1.1) * 0.2;
  const worn = clamp((noise(x * 0.012, y * 0.014) - 0.5) * 1.6);
  const v = joint ? 0.05 : (0.13 + 0.09 * grain) * tone + worn * 0.07;
  return [v * 1.12, v * 0.98, v * 0.84];
});
export const parquet = (): DataTexture => paint(512, 512, (x, y) => {
  const plank = Math.floor(y / 32);
  const joint = y % 32 < 1 || (x + plank * 197) % 256 < 1;
  const v = joint ? 0.12 : 0.3 + 0.12 * noise(x * 0.02 + plank * 31, y * 0.6) + 0.08 * noise(plank * 5.1, Math.floor((x + plank * 197) / 256));
  return [v * 1.15, v * 0.8, v * 0.52];
});
export const bricks = (): DataTexture => paint(512, 512, (x, y) => {
  const row = Math.floor(y / 32);
  const bx = (x + (row % 2) * 40) % 80;
  const joint = y % 32 < 3 || bx < 3;
  const id = Math.floor((x + (row % 2) * 40) / 80) + row * 13;
  const n = noise(x * 0.15, y * 0.15) * 0.3 + noise(x * 0.5, y * 0.5) * 0.15;
  if (joint) return grey(0.17 + n * 0.1);
  const t = 0.17 + 0.17 * noise(id * 3.7, 1) + n * 0.26;
  return [t * 1.06, t * 0.66, t * 0.52];
});
export const tolex = (): DataTexture => paint(128, 128, (x, y) => grey(0.32 + 0.68 * noise(x * 0.42, y * 0.42)), false);
export const grille = (kind: 'weave' | 'silver' | 'diamond' | 'mesh' | 'oxblood'): DataTexture => paint(64, 64, (x, y) => {
  if (kind === 'mesh') {
    const a = (x + (Math.floor(y / 8) % 2) * 4) % 8;
    return Math.hypot(a - 4, (y % 8) - 4) < 2.9 ? grey(0.02) : grey(0.26);
  }
  if (kind === 'diamond') {
    const d = Math.min((x + y) % 16, (x - y + 64) % 16);
    return d < 2 ? [0.55, 0.42, 0.2] : [0.2, 0.09, 0.07];
  }
  if (kind === 'silver') {
    const l = y % 8 < 2 ? 0.25 : x % 4 < 2 ? 0.62 : 0.5;
    return [l * 0.92, l, l * 1.04];
  }
  if (kind === 'oxblood') return x % 8 < 2 ? [0.5, 0.36, 0.18] : [0.28, 0.12, 0.08];
  const c = (Math.floor(x / 4) + Math.floor(y / 4)) % 2;
  return c ? grey(0.09) : grey(noise(x * 0.9, y * 0.9) > 0.62 ? 0.32 : 0.15);
});
/** Speaker cloth of any colour. */
export const cloth = (pattern: 'plain' | 'stripe' | 'check' | 'diamond' | 'basket', colour: string): DataTexture => {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(colour.slice(i, i + 2), 16) / 255));
  return paint(64, 64, (x, y) => {
    const thread = 0.82 + 0.3 * noise(x * 0.9, y * 0.9);
    let v = 1;
    if (pattern === 'stripe') v = x % 16 < 3 ? 1.6 : 0.85;
    else if (pattern === 'check') v = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 0.65 : 1.5;
    else if (pattern === 'diamond') v = Math.min((x + y) % 16, (x - y + 64) % 16) < 2 ? 1.9 : 0.75;
    else if (pattern === 'basket') v = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? (x % 4 < 1 ? 0.6 : 1.1) : y % 4 < 1 ? 0.5 : 0.9;
    return [clamp(r * v * thread), clamp(g * v * thread), clamp(b * v * thread)];
  });
};
export const rug = (): DataTexture => paint(256, 384, (x, y) => {
  const [w, h] = [256, 384];
  const e = Math.min(x, y, w - 1 - x, h - 1 - y);
  const thread = 0.86 + 0.24 * noise(x * 0.8, y * 0.8);
  let c: [number, number, number] = [0.34, 0.07, 0.07];
  if (e < 10) c = [0.1, 0.08, 0.13];
  else if (e < 34) c = Math.abs(((x + y) % 24) - 12) + Math.abs(((x - y + 384) % 24) - 12) < 11 ? [0.62, 0.5, 0.32] : [0.13, 0.13, 0.24];
  else if (e < 40) c = [0.62, 0.5, 0.32];
  else {
    const u = Math.abs(x - w / 2) / 78;
    const q = Math.abs(y - h / 2) / 135;
    const r = u + q;
    if (r < 1 && r > 0.9) c = [0.62, 0.5, 0.32];
    else if (r < 0.9) c = Math.sin(u * 26) * Math.sin(q * 34) > 0.3 ? [0.56, 0.42, 0.26] : [0.13, 0.12, 0.23];
    else if (Math.sin(x * 0.26) * Math.sin(y * 0.26) > 0.72) c = [0.56, 0.42, 0.26];
  }
  return [c[0] * thread, c[1] * thread, c[2] * thread];
});
