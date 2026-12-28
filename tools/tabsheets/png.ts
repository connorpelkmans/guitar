/** Just enough PNG for test sheets: 8-bit, not interlaced. */
import { deflateSync, inflateSync } from 'node:zlib';

export function readPng(file: Uint8Array): { w: number; h: number; rgba: Uint8Array } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let p = 8;
  let w = 0;
  let h = 0;
  let depth = 8;
  let type = 0;
  let palette = new Uint8Array();
  let alpha = new Uint8Array();
  const parts: Uint8Array[] = [];
  while (p < file.length) {
    const size = view.getUint32(p);
    const name = String.fromCharCode(...file.subarray(p + 4, p + 8));
    const body = file.subarray(p + 8, p + 8 + size);
    if (name === 'IHDR') {
      w = view.getUint32(p + 8);
      h = view.getUint32(p + 12);
      depth = body[8];
      type = body[9];
      if (body[12]) throw new Error('interlaced');
    } else if (name === 'PLTE') palette = new Uint8Array(body);
    else if (name === 'tRNS') alpha = new Uint8Array(body);
    else if (name === 'IDAT') parts.push(body);
    p += size + 12;
  }
  const channels = [1, 0, 3, 1, 2, 0, 4][type];
  const bits = channels * depth;
  const line = Math.ceil((w * bits) / 8);
  const step = Math.max(1, bits >> 3);
  const raw = inflateSync(Buffer.concat(parts));
  const px = new Uint8Array(line * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (line + 1)];
    for (let i = 0; i < line; i++) {
      const a = i >= step ? px[y * line + i - step] : 0;
      const b = y ? px[(y - 1) * line + i] : 0;
      const c = y && i >= step ? px[(y - 1) * line + i - step] : 0;
      const pa = Math.abs(b - c);
      const pb = Math.abs(a - c);
      const pc = Math.abs(a + b - 2 * c);
      const add = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      px[y * line + i] = raw[y * (line + 1) + 1 + i] + add;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const get = (c: number): number => {
      if (depth === 16) return px[y * line + (x * channels + c) * 2];
      if (depth === 8) return px[y * line + x * channels + c];
      const bit = x * depth;
      const v = (px[y * line + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
      return type === 3 ? v : (v * 255) / ((1 << depth) - 1);
    };
    const o = (y * w + x) * 4;
    if (type === 3) {
      const i = get(0);
      rgba.set([palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2], alpha[i] ?? 255], o);
    } else if (channels < 3) rgba.set([get(0), get(0), get(0), channels === 2 ? get(1) : 255], o);
    else rgba.set([get(0), get(1), get(2), channels === 4 ? get(3) : 255], o);
  }
  return { w, h, rgba };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function writePng(px: Uint8Array, w: number, h: number, channels: 1 | 3 = 1): Uint8Array {
  const raw = new Uint8Array((w * channels + 1) * h);
  for (let y = 0; y < h; y++) raw.set(px.subarray(y * w * channels, (y + 1) * w * channels), y * (w * channels + 1) + 1);
  const chunk = (name: string, body: Uint8Array): Buffer => {
    const b = Buffer.alloc(body.length + 12);
    b.writeUInt32BE(body.length, 0);
    b.write(name, 4, 'latin1');
    b.set(body, 8);
    let c = 0xffffffff;
    for (let i = 4; i < body.length + 8; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    b.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 8);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, channels === 1 ? 0 : 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]);
}
