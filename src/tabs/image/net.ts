/** Runs the small networks trained by tools/glyphs. Three convolutions, two dense layers, 8-bit weights. */
export interface NetFile {
  h: number;
  w: number;
  classes: string[];
  /** Trained with this much of the picture around the window, so that `Spread` can be used. */
  around?: number;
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
  readonly around: number;
  readonly layers: Layer[];
  private readonly maps: Float32Array[] = [];
  private readonly hidden: Float32Array;
  readonly out: Float32Array;

  constructor(file: NetFile) {
    this.h = file.h;
    this.w = file.w;
    this.classes = file.classes;
    this.around = file.around ?? 0;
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
    return this.decide(this.maps[3]);
  }

  /** The dense layers: from what the convolutions found to one probability per class. */
  decide(found: Float32Array): Float32Array {
    dense(found, this.layers[3], this.hidden, true);
    dense(this.hidden, this.layers[4], this.out, false);
    let top = -Infinity;
    for (const v of this.out) if (v > top) top = v;
    let sum = 0;
    for (let i = 0; i < this.out.length; i++) sum += this.out[i] = Math.exp(this.out[i] - top);
    for (let i = 0; i < this.out.length; i++) this.out[i] /= sum;
    return this.out;
  }
}

const TILE = 128;

/**
 * The same network looking at many places of one picture. The convolutions run once over a whole piece of the picture
 * and all places share them, which is many times faster than looking at each place by itself. Places are four pixels
 * apart; each of the four ways to start counting has its own maps, made when they are first needed.
 */
export class Spread {
  private readonly tiles = new Map<number, Float32Array>();
  private readonly found: Float32Array;
  private readonly cells: number;
  private readonly high: number;

  /** Windows can begin at row `top` and any multiple of four below that, up to `bottom`. */
  constructor(private readonly net: Net, private readonly picture: Uint8Array, private readonly w: number, private readonly h: number, private readonly top: number, bottom: number) {
    if (net.around !== 8) throw new Error('These weights were trained without surroundings');
    this.cells = (TILE + net.w + 16) >> 2;
    this.high = (Math.ceil((bottom - top) / 4) * 4 + net.h + 16) >> 2;
    this.found = new Float32Array(net.layers[3].shape[1]);
  }

  /** One probability per class for the window with this top left corner. */
  at(left: number, top: number): Float32Array {
    const phase = ((left % 4) + 4) % 4;
    const steps = (left - phase) / 4;
    const tile = Math.floor(steps / (TILE / 4));
    const key = tile * 4 + phase;
    let map = this.tiles.get(key);
    if (!map) this.tiles.set(key, (map = this.make(tile * TILE + phase, this.top, this.cells, this.high)));
    const cx = steps - tile * (TILE / 4) + 2;
    const cy = (top - this.top) / 4 + 2;
    return this.pick(map, this.cells, this.high, cx, cy);
  }

  /** The same for one place only: quicker where nothing around it is asked for. */
  once(left: number, top: number): Float32Array {
    const cells = (this.net.w + 16) >> 2;
    const high = (this.net.h + 16) >> 2;
    return this.pick(this.make(left, top, cells, high), cells, high, 2, 2);
  }

  private pick(map: Float32Array, cells: number, high: number, cx: number, cy: number): Float32Array {
    const { found } = this;
    const nx = this.net.w >> 3;
    const ny = this.net.h >> 3;
    const outs = this.net.layers[2].shape[0];
    let i = 0;
    for (let c = 0; c < outs; c++) for (let y = 0; y < ny; y++) {
      const a = (c * high + cy + 2 * y) * cells + cx;
      for (let x = 0; x < nx; x++) {
        const p = a + 2 * x;
        found[i++] = Math.max(0, map[p], map[p + 1], map[p + cells], map[p + cells + 1]);
      }
    }
    return this.net.decide(found);
  }

  private make(left: number, top: number, cells: number, high: number): Float32Array {
    const W = cells * 4;
    const H = high * 4;
    const { layers } = this.net;
    let src = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const py = top - 8 + y;
      if (py < 0 || py >= this.h) continue;
      const from = Math.max(0, 8 - left);
      const to = Math.min(W, this.w - left + 8);
      for (let x = from; x < to; x++) src[y * W + x] = this.picture[py * this.w + left - 8 + x] / 255;
    }
    for (let k = 0; k < 2; k++) {
      const dst = new Float32Array(layers[k].shape[0] * (H >> (k + 1)) * (W >> (k + 1)));
      convolve(src, H >> k, W >> k, layers[k], dst);
      src = dst;
    }
    const out = new Float32Array(layers[2].shape[0] * high * cells);
    convolve(src, high, cells, layers[2], out, false);
    return out;
  }
}

/**
 * 3 × 3 convolution with a border of zeros, then the largest of each 2 × 2 block, ReLU. Without `pool`: only the convolution. The source is copied into a
 * padded buffer once, so the inner loop can add up all nine weights in one go: this is where nearly all the time goes.
 */
function convolve(src: Float32Array, h: number, w: number, layer: Layer, dst: Float32Array, pool = true): void {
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
    if (!pool) {
      dst.set(row.subarray(0, h * w), o * h * w);
      continue;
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
