/** Runs the small networks trained by tools/glyphs. Three convolutions, two dense layers, 8-bit weights. */
export interface NetFile {
  h: number;
  w: number;
  classes: string[];
  layers: { shape: number[]; scale: number[]; bias: number[]; data: string }[];
}

interface Layer {
  shape: number[];
  weights: Float32Array;
  bias: Float32Array;
}

const decode = (text: string): Int8Array => {
  const raw = atob(text);
  const out = new Int8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

export class Net {
  readonly h: number;
  readonly w: number;
  readonly classes: string[];
  private readonly layers: Layer[];
  private readonly maps: Float32Array[] = [];
  private readonly hidden: Float32Array;
  readonly out: Float32Array;

  constructor(file: NetFile) {
    this.h = file.h;
    this.w = file.w;
    this.classes = file.classes;
    this.layers = file.layers.map((l) => {
      const bytes = decode(l.data);
      const each = bytes.length / l.shape[0];
      const weights = new Float32Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) weights[i] = bytes[i] * l.scale[Math.floor(i / each)];
      return { shape: l.shape, weights, bias: Float32Array.from(l.bias) };
    });
    let h = file.h;
    let w = file.w;
    this.maps.push(new Float32Array(h * w));
    for (const l of this.layers.slice(0, 3)) {
      h >>= 1;
      w >>= 1;
      this.maps.push(new Float32Array(l.shape[0] * h * w));
    }
    this.hidden = new Float32Array(this.layers[3].shape[0]);
    this.out = new Float32Array(this.classes.length);
  }

  /** `input` holds h × w values from 0 to 255. Result: one probability per class, in `out`. */
  run(input: ArrayLike<number>): Float32Array {
    const first = this.maps[0];
    for (let i = 0; i < first.length; i++) first[i] = input[i] / 255;
    let h = this.h;
    let w = this.w;
    for (let k = 0; k < 3; k++) {
      convolve(this.maps[k], h, w, this.layers[k], this.maps[k + 1]);
      h >>= 1;
      w >>= 1;
    }
    dense(this.maps[3], this.layers[3], this.hidden, true);
    dense(this.hidden, this.layers[4], this.out, false);
    let top = -Infinity;
    for (const v of this.out) if (v > top) top = v;
    let sum = 0;
    for (let i = 0; i < this.out.length; i++) sum += this.out[i] = Math.exp(this.out[i] - top);
    for (let i = 0; i < this.out.length; i++) this.out[i] /= sum;
    return this.out;
  }
}

/**
 * 3 × 3 convolution with a border of zeros, ReLU, then the largest of each 2 × 2 block. The source is copied into a
 * padded buffer once, so the inner loop can add up all nine weights in one go: this is where nearly all the time goes.
 */
function convolve(src: Float32Array, h: number, w: number, layer: Layer, dst: Float32Array): void {
  const [outs, ins] = layer.shape;
  const { weights, bias } = layer;
  const h2 = h >> 1;
  const w2 = w >> 1;
  const W = w + 2;
  const plane = W * (h + 2);
  if (padded.length < plane * ins) padded = new Float32Array(plane * ins);
  if (sums.length < h * w) sums = new Float32Array(h * w);
  const pad = padded;
  const row = sums;
  const empty = new Uint8Array(ins);
  for (let c = 0; c < ins; c++) {
    let any = 0;
    for (let y = 0; y < h; y++) {
      const to = c * plane + (y + 1) * W + 1;
      const from = (c * h + y) * w;
      pad[to - 1] = pad[to + w] = 0;
      for (let x = 0; x < w; x++) {
        const v = src[from + x];
        pad[to + x] = v;
        if (v !== 0) any = 1;
      }
    }
    pad.fill(0, c * plane, c * plane + W);
    pad.fill(0, c * plane + (h + 1) * W, (c + 1) * plane);
    empty[c] = any ? 0 : 1;
  }
  for (let o = 0; o < outs; o++) {
    row.fill(bias[o], 0, h * w);
    for (let c = 0; c < ins; c++) {
      if (empty[c]) continue;
      const k = (o * ins + c) * 9;
      const a = weights[k], b = weights[k + 1], d = weights[k + 2];
      const e = weights[k + 3], f = weights[k + 4], g = weights[k + 5];
      const p = weights[k + 6], q = weights[k + 7], r = weights[k + 8];
      const base = c * plane;
      for (let y = 0; y < h; y++) {
        const to = y * w;
        const u = base + y * W;
        const m = u + W;
        const l = m + W;
        for (let x = 0; x < w; x++) {
          row[to + x] +=
            a * pad[u + x] + b * pad[u + x + 1] + d * pad[u + x + 2] +
            e * pad[m + x] + f * pad[m + x + 1] + g * pad[m + x + 2] +
            p * pad[l + x] + q * pad[l + x + 1] + r * pad[l + x + 2];
        }
      }
    }
    const at = o * h2 * w2;
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
      const i = y * 2 * w + x * 2;
      let v = row[i];
      if (row[i + 1] > v) v = row[i + 1];
      if (row[i + w] > v) v = row[i + w];
      if (row[i + w + 1] > v) v = row[i + w + 1];
      dst[at + y * w2 + x] = v > 0 ? v : 0;
    }
  }
}

let padded = new Float32Array(0);
let sums = new Float32Array(0);

function dense(src: Float32Array, layer: Layer, dst: Float32Array, relu: boolean): void {
  const [outs, ins] = layer.shape;
  const { weights, bias } = layer;
  for (let o = 0; o < outs; o++) {
    let sum = bias[o];
    const base = o * ins;
    for (let i = 0; i < ins; i++) sum += weights[base + i] * src[i];
    dst[o] = relu && sum < 0 ? 0 : sum;
  }
}
