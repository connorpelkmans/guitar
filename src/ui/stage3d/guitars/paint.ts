/** Paints wood and lacquer pixel by pixel. No DOM, so tests can paint too. */
export type RGB = readonly [number, number, number];
export type WoodKind = 'ash' | 'alder' | 'maple' | 'flame' | 'quilt' | 'mahogany' | 'walnut' | 'koa' | 'spruce' | 'cedar' | 'rosewood' | 'ebony' | 'neck' | 'okoume';

const rgb = (hex: string): RGB => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, lo = 0, hi = 1): number => (x < lo ? lo : x > hi ? hi : x);
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const blend = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function hash(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), u), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}
const fbm = (x: number, y: number): number => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.15;

const WOODS: Record<WoodKind, { light: RGB; dark: RGB }> = {
  ash: { light: rgb('#e6c793'), dark: rgb('#a97c46') },
  alder: { light: rgb('#d9ac77'), dark: rgb('#bd8c58') },
  maple: { light: rgb('#efd3a0'), dark: rgb('#d9b67d') },
  flame: { light: rgb('#f3d8a4'), dark: rgb('#c08f52') },
  quilt: { light: rgb('#f1d6a6'), dark: rgb('#bd9058') },
  mahogany: { light: rgb('#a2613a'), dark: rgb('#6f3b22') },
  okoume: { light: rgb('#bd8258'), dark: rgb('#97603b') },
  walnut: { light: rgb('#7d5535'), dark: rgb('#3f2817') },
  koa: { light: rgb('#b97a3e'), dark: rgb('#6b3d1b') },
  spruce: { light: rgb('#edcf97'), dark: rgb('#d3a968') },
  cedar: { light: rgb('#c98a55'), dark: rgb('#a56a3b') },
  rosewood: { light: rgb('#5d3b29'), dark: rgb('#2c1a13') },
  ebony: { light: rgb('#2a2523'), dark: rgb('#141110') },
  neck: { light: rgb('#e4ba7c'), dark: rgb('#cf9f5f') },
};

/** Colour of bare wood, grain along x. Millimetres. */
export function wood(kind: WoodKind, x: number, y: number): RGB {
  const { light, dark } = WOODS[kind];
  // Tops are cut open like a book: both halves mirror each other.
  const booked = kind === 'flame' || kind === 'quilt' || kind === 'spruce' || kind === 'cedar' || kind === 'koa';
  const yy = booked ? Math.abs(y) + 0.6 : y;
  const drift = (fbm(x * 0.006, yy * 0.02) - 0.5) * 26;
  const lines = fbm(x * 0.012, (yy + drift) * 0.42);
  let t = lines;
  if (kind === 'ash') {
    const ring = Math.abs(((yy * 0.075 + drift * 0.11 + 0.0011 * (x - 40) ** 2 * 0.06) % 1 + 1) % 1 - 0.5) * 2;
    t = 0.25 * lines + 0.75 * Math.pow(ring, 4) * (0.6 + 0.5 * noise(x * 0.08, yy * 1.4));
  } else if (kind === 'flame') {
    const wave = Math.sin(x * 0.6 + noise(x * 0.02, yy * 0.03) * 7 + yy * 0.045 + noise(x * 0.1, yy * 0.06) * 1.6);
    t = clamp(0.44 - 0.4 * wave * (0.55 + 0.6 * noise(x * 0.02 + 5, yy * 0.03)) + (lines - 0.5) * 0.22);
  } else if (kind === 'quilt') {
    const a = noise(x * 0.075 + fbm(x * 0.03, yy * 0.03) * 3, yy * 0.05 + 4);
    const b = noise(x * 0.11 + 9, yy * 0.07 + fbm(x * 0.02 + 3, yy * 0.05) * 3);
    t = clamp(0.5 + 1.7 * (Math.abs(a - 0.5) - Math.abs(b - 0.5)) + (lines - 0.5) * 0.15);
  } else if (kind === 'spruce' || kind === 'cedar') {
    const fine = 0.5 + 0.5 * Math.sin((yy + drift * 0.05) * (1.5 - 0.0035 * yy) + noise(x * 0.01, yy * 0.2) * 2);
    t = 0.42 * Math.pow(fine, 3) * (0.6 + 0.5 * noise(x * 0.01 + 4, yy * 0.3)) + 0.42 * lines;
  } else if (kind === 'mahogany' || kind === 'okoume' || kind === 'walnut' || kind === 'koa' || kind === 'rosewood') {
    const pores = noise(x * 0.09, yy * 2.6);
    const bands = fbm(x * 0.004 + 3, (yy + drift) * 0.085);
    t = clamp(0.62 * bands + 0.3 * lines + 0.3 * smooth(0.62, 0.95, pores) - 0.05 + (kind === 'koa' ? 0.16 * Math.sin(x * 0.2 + noise(yy * 0.06, x * 0.02) * 8) : 0));
  } else if (kind === 'maple' || kind === 'neck' || kind === 'alder') t = 0.75 * lines + 0.2 * noise(x * 0.05, yy * 0.9);
  return blend(light, dark, clamp(t * 1.25 - 0.12));
}

export interface Paint {
  id: string;
  name: string;
  /** What the swatch shows and says besides colour. */
  look: 'Solid' | 'Metallic' | 'Candy' | 'Sunburst' | 'Natural Wood' | 'Flame Maple' | 'Quilt Maple' | 'Worn' | 'Stripes' | 'Sparkle' | 'Matte' | 'See-Through';
  /** Wood under see-through paint. */
  wood?: WoodKind;
  /** From the middle to the edge. One colour = all over. */
  colors: readonly string[];
  /** How far from the edge the outer colours reach, mm. */
  reach?: number;
  /** Lacquer lets the wood show. */
  clear?: boolean;
  metal?: number;
  matte?: boolean;
  /** The back and sides are different: bare wood or one colour. */
  back?: { wood?: WoodKind; tint?: string };
  worn?: number;
  under?: string;
  stripes?: { colors: readonly string[]; kind: 'racing' | 'tape' | 'bars' };
}

export interface Shape {
  /** Distance to the edge at a point, mm, positive inside. */
  depth(x: number, y: number): number;
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/** Paints the front (or back) of a body into RGBA pixels, row 0 at the bottom. */
export function paintBody(paint: Paint, shape: Shape, w: number, h: number, back = false): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h * 4);
  // Distances change slowly: work them out on a coarse grid and fill in between.
  const gw = 97;
  const gh = 73;
  const grid = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) grid[j * gw + i] = shape.depth(shape.x0 + (shape.w * i) / (gw - 1), shape.y0 + (shape.h * j) / (gh - 1));
  const colors = paint.colors.map(rgb);
  const under = paint.under ? rgb(paint.under) : null;
  const other = back && paint.back;
  const tint = other && paint.back!.tint ? rgb(paint.back!.tint) : null;
  const stripes = paint.stripes?.colors.map(rgb) ?? [];
  const seed = paint.id.length * 31 + paint.id.charCodeAt(0);
  for (let j = 0; j < h; j++) {
    const y = shape.y0 + (shape.h * (j + 0.5)) / h;
    const gy = ((j + 0.5) / h) * (gh - 1);
    const j0 = Math.min(gh - 2, Math.floor(gy));
    for (let i = 0; i < w; i++) {
      const x = shape.x0 + (shape.w * (i + 0.5)) / w;
      const gx = ((i + 0.5) / w) * (gw - 1);
      const i0 = Math.min(gw - 2, Math.floor(gx));
      const g = j0 * gw + i0;
      const far = mix(mix(grid[g], grid[g + 1], gx - i0), mix(grid[g + gw], grid[g + gw + 1], gx - i0), gy - j0);
      const d = Math.max(0, far);
      let c: RGB;
      if (other) {
        c = paint.back!.wood ? wood(paint.back!.wood, x, y) : [1, 1, 1];
        if (tint) c = paint.back!.wood ? [c[0] * tint[0] * 1.35, c[1] * tint[1] * 1.35, c[2] * tint[2] * 1.35] : tint;
      } else {
        // The lacquer: one colour, or several running into each other toward the edge.
        let coat = colors[0];
        if (colors.length > 1) {
          const reach = paint.reach ?? 70;
          const e = d + (noise(x * 0.02 + seed, y * 0.02) - 0.5) * 9;
          if (colors.length === 2) coat = blend(colors[1], colors[0], smooth(reach * 0.12, reach, e));
          else {
            coat = blend(colors[2], colors[1], smooth(reach * 0.12, reach * 0.52, e));
            coat = blend(coat, colors[0], smooth(reach * 0.5, reach * 1.05, e));
          }
        }
        if (paint.wood && paint.clear) {
          const b = wood(paint.wood, x, y);
          // See-through colour darkens the wood; the darkest edges hide it.
          const thick = Math.max(coat[0], coat[1], coat[2]) < 0.2 ? 0.16 : 1;
          c = blend(coat, [b[0] * coat[0] * 1.12, b[1] * coat[1] * 1.12, b[2] * coat[2] * 1.12], thick);
        } else c = coat;
        if (paint.stripes) {
          const s = paint.stripes;
          if (s.kind === 'racing') {
            const k = Math.abs(y - 6);
            if (k > 9 && k < 40) c = stripes[0];
          } else if (s.kind === 'bars') {
            const k = ((x * 0.9 + y * 0.45) / 38) % 1;
            if ((k + 1) % 1 < 0.42) c = stripes[0];
          } else {
            for (let q = 0; q < 15; q++) {
              const a = hash(q, seed) * Math.PI;
              const off = (hash(q + 40, seed) - 0.5) * 380;
              const wide = 4 + hash(q + 80, seed) * 15;
              if (Math.abs(x * Math.sin(a) - y * Math.cos(a) - off) < wide) c = stripes[q % stripes.length];
            }
          }
        }
        if (paint.look === 'Sparkle') {
          const f = hash(i, j);
          const s = f > 0.86 ? 1 + (f - 0.86) * 6 : 0.72 + 0.3 * f;
          c = [c[0] * s, c[1] * s, c[2] * s];
        } else if (paint.metal) {
          const s = 0.94 + 0.12 * hash(i, j);
          c = [c[0] * s, c[1] * s, c[2] * s];
        }
        if (paint.worn) {
          // Lacquer goes first where arms and belts rub: the edges and the forearm spot.
          const rub = Math.min(1, paint.worn * (smooth(24, 0, d) * smooth(-7, 1, far) * 0.85 + smooth(64, 8, Math.hypot(x + 55, (y - 140) * 0.8)) * 0.6));
          const v = fbm(x * 0.045 + seed, y * 0.06) * 0.72 + noise(x * 0.32, y * 0.4) * 0.28;
          const bare = smooth(0.8 - rub * 0.4, 0.84 - rub * 0.4, v);
          const edge = smooth(0.76 - rub * 0.4, 0.79 - rub * 0.4, v);
          if (under) c = blend(c, under, edge);
          if (bare > 0) c = blend(c, blend(wood(paint.wood ?? 'alder', x, y), [0.36, 0.26, 0.17], 0.18), bare);
          // Fine checking across the grain.
          if (Math.abs(noise(x * 0.16 + 40, y * 0.012) - 0.5) < 0.006) c = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
        }
      }
      const o = (j * w + i) * 4;
      out[o] = clamp(c[0]) * 255;
      out[o + 1] = clamp(c[1]) * 255;
      out[o + 2] = clamp(c[2]) * 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** A plank of wood for necks, fretboards and headstocks. `long` and `wide` in mm. */
export function paintPlank(kind: WoodKind, w: number, h: number, long: number, wide: number, tint?: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h * 4);
  const t = tint ? rgb(tint) : [1, 1, 1];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = wood(kind, (i / w) * long, (j / h) * wide + 11);
    const o = (j * w + i) * 4;
    for (let k = 0; k < 3; k++) out[o + k] = clamp(c[k] * t[k]) * 255;
    out[o + 3] = 255;
  }
  return out;
}

const P = (id: string, name: string, look: Paint['look'], colors: string[], more: Partial<Paint> = {}): Paint => ({ id, name, look, colors, ...more });
const burst = (id: string, name: string, w: WoodKind, colors: string[], more: Partial<Paint> = {}): Paint => P(id, name, 'Sunburst', colors, { wood: w, clear: true, ...more });

export const PAINTS: readonly Paint[] = [
  // Solid
  P('black', 'Midnight Black', 'Solid', ['#0b0b0c']),
  P('white', 'Aged White', 'Solid', ['#ece3c8']),
  P('snow', 'Snow White', 'Solid', ['#eff0ee']),
  P('cream', 'Vanilla Cream', 'Solid', ['#e9d9a6']),
  P('red', 'Fire Red', 'Solid', ['#b3130f']),
  P('coral', 'Faded Coral', 'Solid', ['#dd5a45']),
  P('pink', 'Shell Pink', 'Solid', ['#e8b5ab']),
  P('mint', 'Surf Mint', 'Solid', ['#a9cdb0']),
  P('seafoam', 'Sea Foam', 'Solid', ['#7fae94']),
  P('sky', 'Powder Blue', 'Solid', ['#8fb8c6']),
  P('navy', 'Deep Navy', 'Solid', ['#16233f']),
  P('grey', 'Slate Grey', 'Solid', ['#5b6367']),
  P('yellow', 'Dusty Yellow', 'Solid', ['#d9b24a']),
  P('orange', 'Safety Orange', 'Solid', ['#e2661b']),
  P('green', 'British Green', 'Solid', ['#153a29']),
  // Metal flakes
  P('silver', 'Silver Metallic', 'Metallic', ['#a9adb0'], { metal: 0.75 }),
  P('gunmetal', 'Gunmetal', 'Metallic', ['#3d4449'], { metal: 0.75 }),
  P('lake', 'Lake Blue Metallic', 'Metallic', ['#3f7391'], { metal: 0.7 }),
  P('burgundy', 'Burgundy Mist', 'Metallic', ['#8a5a62'], { metal: 0.65 }),
  P('emerald', 'Emerald Metallic', 'Metallic', ['#14614a'], { metal: 0.7 }),
  P('copper', 'Copper Metallic', 'Metallic', ['#a45c37'], { metal: 0.75 }),
  P('gold', 'Gold Metallic', 'Metallic', ['#b98f43'], { metal: 0.75 }),
  P('goldtop', 'Gold Top', 'Metallic', ['#b98f43'], { metal: 0.75, back: { wood: 'mahogany' } }),
  P('purple', 'Violet Metallic', 'Metallic', ['#4b2f74'], { metal: 0.7 }),
  P('candy-red', 'Candy Apple Red', 'Candy', ['#a30f1c'], { metal: 0.6 }),
  P('candy-blue', 'Candy Blue', 'Candy', ['#0f3f9c'], { metal: 0.6 }),
  P('candy-orange', 'Candy Tangerine', 'Candy', ['#c4480e'], { metal: 0.6 }),
  P('candy-green', 'Candy Lime', 'Candy', ['#4d8b1c'], { metal: 0.6 }),
  // Sunbursts
  burst('burst3', 'Three-Tone Sunburst', 'alder', ['#ffd073', '#a8331a', '#120b08'], { reach: 78 }),
  burst('burst2', 'Two-Tone Sunburst', 'ash', ['#ffce6b', '#160d08'], { reach: 62 }),
  burst('cherryburst', 'Cherry Burst', 'flame', ['#ffcf62', '#c03a1c'], { reach: 74, back: { wood: 'mahogany', tint: '#c9402c' } }),
  burst('honeyburst', 'Honey Burst', 'flame', ['#ffcd6a', '#9a4c1c'], { reach: 74, back: { wood: 'mahogany', tint: '#b97a4c' } }),
  burst('lemonburst', 'Lemon Burst', 'flame', ['#ffdf78', '#d28a36'], { reach: 52, back: { wood: 'mahogany', tint: '#c98a5a' } }),
  burst('tobaccoburst', 'Tobacco Burst', 'flame', ['#f4b04e', '#5a2a10', '#170c07'], { reach: 72, back: { wood: 'mahogany', tint: '#5b3520' } }),
  burst('oceanburst', 'Ocean Burst', 'quilt', ['#4aa9cc', '#0c2c66'], { reach: 70, back: { wood: 'mahogany', tint: '#30456e' } }),
  burst('charcoalburst', 'Charcoal Burst', 'flame', ['#8d8a87', '#0f0f11'], { reach: 78, back: { wood: 'mahogany', tint: '#4b4645' } }),
  burst('violetburst', 'Violet Burst', 'quilt', ['#9b6bc4', '#241042'], { reach: 72, back: { wood: 'mahogany', tint: '#4b2f60' } }),
  burst('vintageburst', 'Vintage Sunburst', 'spruce', ['#f3b65a', '#7a3a16', '#1b0e08'], { reach: 88, back: { wood: 'maple', tint: '#8a4b20' } }),
  // Wood you can see
  P('ash', 'Natural Ash', 'Natural Wood', ['#ffffff'], { wood: 'ash', clear: true }),
  P('butterscotch', 'Butterscotch', 'See-Through', ['#ffc766'], { wood: 'ash', clear: true }),
  P('white-clear', 'White Blonde', 'See-Through', ['#fff3dd'], { wood: 'ash', clear: true, under: '#fff' }),
  P('cherry', 'Heritage Cherry', 'See-Through', ['#e0452e'], { wood: 'mahogany', clear: true }),
  P('walnut', 'Walnut', 'Natural Wood', ['#ffffff'], { wood: 'walnut', clear: true }),
  P('mahogany', 'Natural Mahogany', 'Natural Wood', ['#ffffff'], { wood: 'mahogany', clear: true }),
  P('koa', 'Hawaiian Koa', 'Natural Wood', ['#ffffff'], { wood: 'koa', clear: true }),
  P('spruce', 'Natural Spruce', 'Natural Wood', ['#ffffff'], { wood: 'spruce', clear: true, back: { wood: 'rosewood', tint: '#f0c0a0' } }),
  P('cedar', 'Red Cedar', 'Natural Wood', ['#ffffff'], { wood: 'cedar', clear: true, back: { wood: 'mahogany' } }),
  P('maple', 'Blonde Maple', 'Natural Wood', ['#ffffff'], { wood: 'maple', clear: true }),
  P('flame-natural', 'Natural Flame', 'Flame Maple', ['#fff0cf'], { wood: 'flame', clear: true, back: { wood: 'mahogany' } }),
  P('flame-amber', 'Amber Flame', 'Flame Maple', ['#f5a63c'], { wood: 'flame', clear: true, back: { wood: 'mahogany' } }),
  P('flame-red', 'Blood Red Flame', 'Flame Maple', ['#c4201c'], { wood: 'flame', clear: true, back: { wood: 'mahogany', tint: '#7a2a22' } }),
  P('flame-blue', 'Whale Blue Flame', 'Flame Maple', ['#2e7ba0'], { wood: 'flame', clear: true, back: { wood: 'mahogany' } }),
  P('flame-black', 'Black Ice Flame', 'Flame Maple', ['#4b4a4d'], { wood: 'flame', clear: true, back: { wood: 'mahogany', tint: '#4a403c' } }),
  P('quilt-green', 'Emerald Quilt', 'Quilt Maple', ['#2f8f5b'], { wood: 'quilt', clear: true, back: { wood: 'mahogany' } }),
  P('quilt-purple', 'Violet Quilt', 'Quilt Maple', ['#7b46a5'], { wood: 'quilt', clear: true, back: { wood: 'mahogany' } }),
  P('quilt-amber', 'Honey Quilt', 'Quilt Maple', ['#e0962f'], { wood: 'quilt', clear: true, back: { wood: 'mahogany' } }),
  // Lived-in
  P('worn-burst', 'Road-Worn Sunburst', 'Worn', ['#ffd073', '#a8331a', '#120b08'], { wood: 'alder', clear: true, reach: 78, worn: 1 }),
  P('worn-black', 'Road-Worn Black', 'Worn', ['#101011'], { worn: 1, under: '#7c2a18' }),
  P('worn-white', 'Road-Worn White', 'Worn', ['#e6dbb9'], { worn: 0.95 }),
  P('worn-mint', 'Road-Worn Mint', 'Worn', ['#a3c6aa'], { worn: 1, under: '#e8e1cd' }),
  P('worn-blonde', 'Road-Worn Blonde', 'Worn', ['#f1c169'], { wood: 'ash', clear: true, worn: 0.9 }),
  P('worn-cherry', 'Road-Worn Cherry', 'Worn', ['#c43a26'], { wood: 'mahogany', clear: true, worn: 0.9 }),
  // Loud
  P('racing-blue', 'Blue Racing Stripe', 'Stripes', ['#17408b'], { metal: 0.45, stripes: { kind: 'racing', colors: ['#e9eadf'] } }),
  P('racing-red', 'Red Racing Stripe', 'Stripes', ['#a01613'], { stripes: { kind: 'racing', colors: ['#efe7cf'] } }),
  P('tape', 'Garage Tape', 'Stripes', ['#b01a14'], { stripes: { kind: 'tape', colors: ['#efeee8', '#0d0d0e', '#efeee8'] } }),
  P('tape-dark', 'Night Tape', 'Stripes', ['#0e0e10'], { stripes: { kind: 'tape', colors: ['#e7c62e', '#e7c62e', '#5b5b5e'] } }),
  P('bars', 'Hazard Bars', 'Stripes', ['#0f0f10'], { stripes: { kind: 'bars', colors: ['#dfaa1d'] } }),
  P('sparkle-silver', 'Silver Sparkle', 'Sparkle', ['#b9bec4'], { metal: 0.8 }),
  P('sparkle-gold', 'Champagne Sparkle', 'Sparkle', ['#c9a869'], { metal: 0.8 }),
  P('sparkle-red', 'Red Sparkle', 'Sparkle', ['#b31727'], { metal: 0.8 }),
  P('sparkle-blue', 'Blue Sparkle', 'Sparkle', ['#1f5fb8'], { metal: 0.8 }),
  P('sparkle-green', 'Green Sparkle', 'Sparkle', ['#1c8a58'], { metal: 0.8 }),
  P('matte-black', 'Matte Black', 'Matte', ['#161617'], { matte: true }),
  P('matte-army', 'Matte Army Green', 'Matte', ['#4a5138'], { matte: true }),
  P('matte-white', 'Matte White', 'Matte', ['#e4e2dc'], { matte: true }),
  P('matte-walnut', 'Oiled Walnut', 'Matte', ['#ffffff'], { wood: 'walnut', clear: true, matte: true }),
];
export const paintOf = (id: string): Paint => PAINTS.find((p) => p.id === id) ?? PAINTS[0];

/** A colour that stands for the paint, for swatches and labels. */
export const swatch = (p: Paint): string => {
  const at = (hex: string, t: number): string => `${hex} ${t}%`;
  const woodTone = p.wood && p.clear ? { flame: '#e0b878', quilt: '#dcb47a', ash: '#d3ac73', alder: '#d0a06c', maple: '#ecd09b', mahogany: '#8b4f2e', walnut: '#65432a', koa: '#965c2b', spruce: '#e4c287', cedar: '#b97a48', okoume: '#a8704a', rosewood: '#4a2e20', ebony: '#1f1b19', neck: '#dcae6c' }[p.wood] : null;
  const seen = (hex: string): string => {
    if (!woodTone) return hex;
    const a = rgb(hex);
    const b = rgb(woodTone);
    return `#${a.map((v, i) => Math.round(clamp(v * b[i] * 1.12) * 255).toString(16).padStart(2, '0')).join('')}`;
  };
  if (p.stripes) return `repeating-linear-gradient(115deg, ${p.colors[0]} 0 22%, ${p.stripes.colors[0]} 22% 36%)`;
  if (p.colors.length > 1) return `radial-gradient(ellipse at 50% 50%, ${at(seen(p.colors[0]), 18)}, ${p.colors.length > 2 ? `${at(seen(p.colors[1]), 58)}, ` : ''}${at(seen(p.colors[p.colors.length - 1]), 88)})`;
  return seen(p.colors[0]);
};
