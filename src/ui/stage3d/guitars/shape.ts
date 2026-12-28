/** Builds the solid parts of a guitar, sorted by material. Plain numbers: runs in tests too. */
import { Matrix4 } from 'three';
import { BOARD, backZ, boardEnd, boardWidth, boardZ, fretX, neckDepth, outlineOf, stringCount, stringY, stringZ, strapPoints, surfaceZ, topZ } from './layout';
import { HEADS, type Control, type GuitarChoice, type GuitarModel } from './models';
import { area, depth, trace, type Point } from './outline';
import { Mesh, body, box, circle, egg, join, moved, outward, pill, plate, rod, tube, turned } from './solid';

export const SLOTS = ['front', 'side', 'back', 'headFace', 'neck', 'board', 'metal', 'fret', 'string', 'wound', 'black', 'light', 'guard', 'inlay', 'hole', 'binding', 'knob', 'wood', 'foil'] as const;
export type Slot = (typeof SLOTS)[number];
export type Parts = Record<Slot, Mesh>;

/** Diameters of a normal set, low to high, mm. */
export const GAUGES = [1.17, 0.91, 0.66, 0.43, 0.33, 0.25];
const BASS_GAUGES = [2.67, 2.03, 1.52, 1.14];

export interface StringLine {
  /** Bridge, nut and post, from the tail to the tuner. */
  points: [number, number, number][];
  bridge: [number, number, number];
  nut: [number, number, number];
}
export interface GuitarShape {
  parts: Parts;
  strings: StringLine[];
  /** x, y, width and height of the area that the paint covers. */
  area: [number, number, number, number];
}

export function shapeGuitar(m: GuitarModel, choice: Pick<GuitarChoice, 'guard'>): GuitarShape {
  const parts = Object.fromEntries(SLOTS.map((s) => [s, new Mesh()])) as Parts;
  const add = (slot: Slot, ...mesh: Mesh[]): void => void join(parts[slot], ...mesh);
  const line = outlineOf(m);
  const xs = line.map((p) => p[0]);
  const ys = line.map((p) => p[1]);
  const x0 = Math.min(...xs) - 12;
  const y0 = Math.min(...ys) - 12;
  const w = Math.max(...xs) + 12 - x0;
  const h = Math.max(...ys) + 12 - y0;

  // ----- Body
  const curved = m.arch || m.contour || m.holes;
  const uv = (x: number, y: number): [number, number] => [(x - x0) / w, (y - y0) / h];
  const b = body(line, { z: (x, y, d) => topZ(m, x, y, d), edge: m.edge }, { z: (x, y, d) => backZ(m, x, y, d), edge: Math.max(m.edge * 0.8, 1.5) }, uv, curved ? 12 : 1e4);
  add('front', b.top);
  add('side', b.side);
  add('back', b.bottom);
  if (m.binding) {
    add('binding', trim(line, m.edge, (x, y) => topZ(m, x, y, 0)));
    if (m.holes) add('binding', trim(line, 1.5, (x, y) => backZ(m, x, y, 0), true));
  }
  const top = (x: number, y: number): number => surfaceZ(m, x, y);
  if (m.holes === 'round') {
    add('hole', plate(circle(146, 0, 49, 40), 0, 0.3, 0.05));
    for (const [r, width] of [[56, 1.6], [61, 4.2], [66.5, 1.2]] as const) add(width > 3 ? 'inlay' : 'binding', plate(circle(146, 0, r, 48), 0, 0.22, 0.05, undefined, [circle(146, 0, r - width, 48)]));
  } else if (m.holes) {
    for (const side of [1, -1]) {
      const cut = m.holes === 'f' ? fHole(m.body === 'semi' ? 14 : 8, side * (m.body === 'semi' ? 110 : 120), side) : side > 0 ? catHole() : [];
      if (!cut.length) continue;
      add('hole', plate(cut, 0.5, 0.25, 0.05, top));
      if (m.binding) add('binding', rim(cut, 1.3, top));
    }
  }

  // ----- Neck and fretboard
  const end = boardEnd(m);
  const nutX = m.scale;
  const flat = m.head !== 'none' && HEADS[m.head].angle === 0;
  const rings: number[][][] = [];
  const stations: number[] = [];
  for (let x = end; x < nutX; x += 14) stations.push(x);
  stations.push(nutX - 0.01, nutX + (flat ? 7 : 5), nutX + (flat ? 15 : 13));
  for (const x of stations) {
    const past = Math.max(0, x - nutX);
    const half = (past ? m.nut / 2 + past * 0.02 : boardWidth(m, x) / 2) - 0.05;
    const z = boardZ(m, Math.min(x, nutX), 0) - BOARD - past * Math.tan((m.lean * Math.PI) / 180) - (past ? (flat ? past * 0.35 : past * 0.3) : 0);
    const t = neckDepth(m, Math.min(x, nutX)) * (past ? 1 - past * 0.012 : 1);
    rings.push(Array.from({ length: 15 }, (_, i) => {
      const a = (i / 14) * Math.PI;
      const q = Math.sin(a);
      return [x, half * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.86, z - t * q ** 0.82];
    }));
  }
  const neck = new Mesh();
  const nuv = (p: readonly number[]): [number, number] => [(nutX - p[0]) / 480 + 0.2, p[1] / 70 + p[2] / 90 + 0.5];
  const ringNormals = rings.map((r, i) => r.map((p, k) => {
    const a = r[Math.max(0, k - 1)], c = r[Math.min(14, k + 1)];
    const e = rings[Math.max(0, i - 1)][k], f = rings[Math.min(rings.length - 1, i + 1)][k];
    const u = [f[0] - e[0], f[1] - e[1], f[2] - e[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const s = n[1] * p[1] + n[2] * -1 < 0 ? -1 : 1;
    return n.map((q) => (q / l) * s);
  }));
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < 14; k++) {
    const [p, q, r, s] = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
    neck.quad(s, r, q, p, ringNormals[i + 1][k], ringNormals[i + 1][k + 1], ringNormals[i][k + 1], ringNormals[i][k], nuv(s), nuv(r), nuv(q), nuv(p));
  }
  // The end that shows in the pocket, and the top past the nut.
  for (let k = 1; k < 13; k++) neck.tri(rings[0][0], rings[0][k], rings[0][k + 1]);
  for (let i = rings.length - 3; i + 1 < rings.length; i++) neck.quad(rings[i][14], rings[i + 1][14], rings[i + 1][0], rings[i][0], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], nuv(rings[i][14]), nuv(rings[i + 1][14]), nuv(rings[i + 1][0]), nuv(rings[i][0]));
  add('neck', neck);

  const board = new Mesh();
  const across = 10;
  const cut = (x: number): { y: number; z: number }[] => Array.from({ length: across + 1 }, (_, i) => {
    const y = boardWidth(m, x) * (0.5 - i / across);
    return { y, z: boardZ(m, x, y) };
  });
  const buv = (x: number, y: number): [number, number] => [(nutX - x) / 480, y / 64 + 0.5];
  const long = Array.from({ length: 13 }, (_, i) => end + ((nutX - end) * i) / 12);
  for (let i = 0; i < 12; i++) {
    const p = cut(long[i]);
    const q = cut(long[i + 1]);
    const [xa, xb] = [long[i], long[i + 1]];
    for (let k = 0; k < across; k++) {
      const n = (y: number): number[] => [0, y / 270, Math.sqrt(1 - (y / 270) ** 2)];
      board.quad([xa, p[k + 1].y, p[k + 1].z], [xb, q[k + 1].y, q[k + 1].z], [xb, q[k].y, q[k].z], [xa, p[k].y, p[k].z], n(p[k + 1].y), n(q[k + 1].y), n(q[k].y), n(p[k].y), buv(xa, p[k + 1].y), buv(xb, q[k + 1].y), buv(xb, q[k].y), buv(xa, p[k].y));
    }
    const edgeSlot = m.boardBinding ? parts.binding : board;
    for (const s of [0, across]) {
      const u = s === 0 ? 1 : -1;
      const za = boardZ(m, xa, 0) - BOARD, zb = boardZ(m, xb, 0) - BOARD;
      const A = [xa, p[s].y, za], B = [xb, q[s].y, zb], C = [xb, q[s].y, q[s].z], D = [xa, p[s].y, p[s].z];
      const N = [0, u, 0];
      if (u < 0) edgeSlot.quad(A, B, C, D, N, N, N, N, buv(xa, 20), buv(xb, 20), buv(xb, 24), buv(xa, 24));
      else edgeSlot.quad(D, C, B, A, N, N, N, N, buv(xa, 24), buv(xb, 24), buv(xb, 20), buv(xa, 20));
    }
  }
  const first = cut(end);
  for (let k = 0; k < across; k++) board.quad([end, first[k].y, boardZ(m, end, 0) - BOARD], [end, first[k + 1].y, boardZ(m, end, 0) - BOARD], [end, first[k + 1].y, first[k + 1].z], [end, first[k].y, first[k].z], undefined, undefined, undefined, undefined, buv(end, first[k].y), buv(end, first[k + 1].y), buv(end, first[k + 1].y), buv(end, first[k].y));
  add('board', board);

  // Frets: low rounded bars that follow the curve of the board.
  const wire = new Mesh();
  for (let f = 1; f <= m.frets; f++) {
    const x = fretX(m.scale, f);
    const half = boardWidth(m, x) / 2 - (m.boardBinding ? 1 : 0.2);
    const prof = [[-1.25, -0.1, -0.8, 0.6], [-0.75, 0.85, -0.5, 0.86], [0, 1.15, 0, 1], [0.75, 0.85, 0.5, 0.86], [1.25, -0.1, 0.8, 0.6]];
    for (let k = 0; k < 6; k++) {
      const ya = -half + (2 * half * k) / 6;
      const yb = -half + (2 * half * (k + 1)) / 6;
      for (let q = 0; q < 4; q++) {
        const [a, c] = [prof[q], prof[q + 1]];
        const P = (r: number[], y: number): number[] => [x + r[0], y, boardZ(m, x, y) + r[1]];
        wire.quad(P(a, ya), P(c, ya), P(c, yb), P(a, yb), [a[2], 0, a[3]], [c[2], 0, c[3]], [c[2], 0, c[3]], [a[2], 0, a[3]]);
      }
    }
  }
  add('fret', wire);
  add('inlay', inlays(m));
  const nutTop = stringZ(m, nutX) + 0.9;
  add(m.family === 'Solid Body' && m.bridge === 'locking' ? 'metal' : 'light', box(nutX, -m.nut / 2, boardZ(m, nutX, m.nut / 2) - 4, nutX + 4.2, m.nut / 2, nutTop, 0.5));

  // ----- Headstock
  const posts = headstock(m, parts, nutX, flat);

  // ----- Everything on the top
  const guard = m.guard && choice.guard !== 'none' ? trace(m.guard.outline) : null;
  const guardZ = m.guard?.float ? (m.arch ?? 0) + 4 : 0;
  if (guard) {
    if (m.guard!.float) {
      add('guard', plate(guard, guardZ, 2.2, 0.8));
      add('metal', rod([60, -66, 0], [60, -66, guardZ], 2.5));
    } else add('guard', plate(guard, 0.05, m.family === 'Acoustic' ? 0.5 : 2.3, m.family === 'Acoustic' ? 0.2 : 1.1, m.arch ? top : undefined));
  }
  const overGuard = (x: number, y: number): number => (guard && !m.guard!.float && m.family !== 'Acoustic' && depth(guard, x, y) > 0 ? 2.3 : 0) + top(x, y);
  for (const p of m.pickups) pickup(m, p, parts, overGuard, choice.guard);
  for (const c of m.controls) control(m, c, parts, overGuard);
  const tails = bridge(m, parts, top, x0 + 2);

  // ----- Strings
  const n = stringCount(m);
  const gauges = n === 4 ? BASS_GAUGES : GAUGES;
  const strings: StringLine[] = [];
  for (let s = 0; s < n; s++) {
    const at: [number, number, number] = [0, stringY(m, s, 0), stringZ(m, 0)];
    const nut: [number, number, number] = [nutX + 1, stringY(m, s, nutX), stringZ(m, nutX) + 0.05];
    const points = [tails(s), at, nut, ...posts(s)];
    strings.push({ points, bridge: at, nut });
    const wound = n === 4 || s < 3 || (m.family === 'Acoustic' && s === 3);
    for (let i = 0; i + 1 < points.length; i++) add(wound ? 'wound' : 'string', rod(points[i], points[i + 1], gauges[s] * 0.6, 6));
  }

  // ----- Strap buttons
  const strap = strapPoints(m);
  for (const [p, dir] of [[strap.horn, null], [strap.end, [-1, 0]]] as const) {
    const o = dir ?? towardOutside(line, p);
    const z = -m.thick / 2;
    const at = [p[0], p[1], z];
    const out = (d: number): number[] => [at[0] + o[0] * d, at[1] + o[1] * d, z];
    add('metal', rod(out(-2), out(5), 4, 12, 3), rod(out(5), out(8.5), 3, 12, 7.5), rod(out(8.5), out(10.5), 7.5, 12, 6.8));
  }
  return { parts, strings, area: [x0, y0, w, h] };
}

function towardOutside(line: readonly Point[], p: readonly number[]): [number, number] {
  let best = 0;
  let bd = Infinity;
  line.forEach((q, i) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) [bd, best] = [d, i];
  });
  const o = outward(area(line) > 0 ? line : [...line].reverse());
  const v = o[area(line) > 0 ? best : line.length - 1 - best];
  return [v[0], v[1]];
}

/** Light strip along the edge of the body. */
function trim(line: readonly Point[], r: number, z: (x: number, y: number) => number, below = false): Mesh {
  const mesh = new Mesh();
  const p = area(line) > 0 ? line : [...line].reverse();
  const out = outward(p);
  const e = 0.18;
  const up = below ? -1 : 1;
  const prof: [number, number, number, number][] = [[e, -r - 2.6, 1, 0], [e, -r, 1, 0]];
  for (let i = 1; i <= 4; i++) {
    const a = (i / 4) * 1.25;
    prof.push([-(r - (r + e) * Math.cos(a)), -(r - (r + e) * Math.sin(a)), Math.cos(a), Math.sin(a)]);
  }
  const at = (i: number, k: number): { p: number[]; n: number[] } => {
    const [o, dz, nr, nz] = prof[k];
    return { p: [p[i][0] + out[i][0] * o, p[i][1] + out[i][1] * o, z(p[i][0], p[i][1]) + up * dz], n: [out[i][0] * nr, out[i][1] * nr, up * nz] };
  };
  for (let i = 0; i < p.length; i++) for (let k = 0; k + 1 < prof.length; k++) {
    const j = (i + 1) % p.length;
    const [a, b, c, d] = [at(i, k), at(j, k), at(j, k + 1), at(i, k + 1)];
    if (below) mesh.quad(d.p, c.p, b.p, a.p, d.n, c.n, b.n, a.n);
    else mesh.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
  }
  return mesh;
}

/** Thin light line around a hole. */
function rim(cut: readonly Point[], width: number, lift: (x: number, y: number) => number): Mesh {
  const p = area(cut) > 0 ? cut : [...cut].reverse();
  const out = outward(p);
  const mesh = new Mesh();
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    const v = (k: number, o: number): number[] => {
      const x = p[k][0] + out[k][0] * o;
      const y = p[k][1] + out[k][1] * o;
      return [x, y, lift(x, y) + 0.8];
    };
    mesh.quad(v(i, 0), v(i, width), v(j, width), v(j, 0), [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
  }
  return mesh;
}

function fHole(cx: number, cy: number, side: number): Point[] {
  // A slim S with a round eye at each end, and the two small nicks in the middle.
  const spine: [number, number][] = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const t = i / n - 0.5;
    spine.push([t * 118, side * (-10 * Math.sin(t * Math.PI) - 7 * Math.sin(t * 3 * Math.PI) * 0.25)]);
  }
  const half = (t: number): number => 1.4 + 4.6 * Math.cos((t - 0.5) * Math.PI) ** 1.3;
  const a: Point[] = [];
  const b: Point[] = [];
  spine.forEach(([x, y], i) => {
    const t = i / n;
    let w = half(t);
    if (i === n / 2) w += 3;
    a.push([cx + x, cy + y + w]);
    b.push([cx + x, cy + y - w]);
  });
  const eye = (ex: number, ey: number, from: number): Point[] => Array.from({ length: 13 }, (_, i): Point => {
    const g = from + (i / 12) * Math.PI * 1.5;
    return [ex + 6.6 * Math.cos(g), ey + 6.6 * Math.sin(g)];
  });
  const [sx, sy] = spine[0];
  const [ex, ey] = spine[n];
  // Counterclockwise: along the low edge, around the right eye, back along the high edge, around the left eye.
  return [...b, ...eye(cx + ex + 3, cy + ey + side * 5, side > 0 ? -2.2 : -3), ...a.reverse(), ...eye(cx + sx - 3, cy + sy - side * 5, side > 0 ? 0.9 : 0.2)];
}
const catHole = (): Point[] => trace([[40, 92, 'c', 2], [12, 104], [-24, 124], [-66, 136], [-104, 128, 'c', 2], [-78, 116], [-44, 96], [-6, 84]]);

function inlays(m: GuitarModel): Mesh {
  const mesh = new Mesh();
  if (m.inlay === 'none') return mesh;
  const lift = (x: number, y: number): number => boardZ(m, x, y) + 0.06;
  const strip = (y0: number, y1: number, xa: (t: number) => number, xb: (t: number) => number): void => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const [s, t] = [i / n, (i + 1) / n];
      const [ya, yb] = [y0 + (y1 - y0) * s, y0 + (y1 - y0) * t];
      const p = [[xa(s), ya], [xb(s), ya], [xb(t), yb], [xa(t), yb]].map(([x, y]) => [x, y, lift(x, y)]);
      mesh.quad(p[0], p[1], p[2], p[3], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
    }
  };
  const marks = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24].filter((f) => f <= m.frets);
  for (const f of m.inlay === 'blocks' || m.inlay === 'trapezoids' ? marks.filter((q) => q !== 24) : marks) {
    const a = fretX(m.scale, f);
    const b = fretX(m.scale, f - 1);
    const c = (a + b) / 2;
    const gap = b - a;
    const w = boardWidth(m, c);
    const twice = f % 12 === 0;
    if (m.inlay === 'dots' || m.inlay === 'black-dots') {
      const r = m.family === 'Acoustic' ? 2.6 : 3.2;
      for (const y of twice ? [w * 0.27, -w * 0.27] : [0]) join(mesh, plate(circle(c, y, r, 18), 0, 0.06, 0.02, lift));
    } else if (m.inlay === 'offset-dots') {
      for (const y of twice ? [w * 0.36, w * 0.2] : [w * 0.36]) join(mesh, plate(circle(c, y, 2.8, 18), 0, 0.06, 0.02, lift));
    } else if (m.inlay === 'blocks') strip(-w * 0.36, w * 0.36, () => a + gap * 0.17, () => b - gap * 0.17);
    else if (m.inlay === 'trapezoids') strip(-w * 0.36, w * 0.36, (t) => a + gap * (0.12 + 0.1 * (1 - t)), (t) => b - gap * (0.12 + 0.1 * (1 - t)));
    else if (m.inlay === 'halves') {
      const r = Math.min(gap * 0.38, 9);
      strip(w * 0.5 - 1.6 - r, w * 0.5 - 1.6, (t) => c - r * Math.sqrt(1 - (1 - t) ** 2), (t) => c + r * Math.sqrt(1 - (1 - t) ** 2));
      if (twice) strip(-w * 0.5 + 1.6, -w * 0.5 + 1.6 + r, (t) => c - r * Math.sqrt(1 - t * t), (t) => c + r * Math.sqrt(1 - t * t));
    } else if (m.inlay === 'triangles') {
      strip(-w * 0.34, w * 0.34, (t) => c - gap * 0.3 * (1 - t), (t) => c + gap * 0.3 * (1 - t) + 0.01);
      if (twice) strip(w * 0.02, w * 0.36, (t) => c + gap * 0.36 * (1 - t * 0.9), () => c + gap * 0.36 + 0.01);
    } else strip(-w * 0.38, w * 0.38, () => a + gap * 0.14, (t) => a + gap * (0.16 + 0.66 * (1 - t) ** 1.5));
  }
  return mesh;
}

/** Returns where each string goes after the nut. */
function headstock(m: GuitarModel, parts: Parts, nutX: number, flat: boolean): (s: number) => [number, number, number][] {
  const n = stringCount(m);
  const zb = boardZ(m, nutX, 0);
  if (m.head === 'none') {
    // A clamp in place of a headstock.
    join(parts.metal, moved(box(0, -m.nut / 2 - 1, -14, 24, m.nut / 2 + 1, 3.5, 1.4), new Matrix4().makeTranslation(nutX + 4, 0, zb)));
    for (let s = 0; s < n; s++) join(parts.metal, turned(nutX + 15, stringY(m, s, nutX), zb + 3.5, [[0, 0], [2.7, 0], [2.7, 2], [0, 2]], 10));
    return (s) => [[nutX + 12, stringY(m, s, nutX), zb + 2.5]];
  }
  const h = HEADS[m.head];
  const at = new Matrix4().makeRotationY(((h.angle + m.lean) * Math.PI) / 180).setPosition(nutX, 0, zb - (flat ? 8 : 2.6));
  const line = trace(h.outline, 3);
  const uv = (x: number, y: number): [number, number] => [(x + 10) / 240, y / 140 + 0.5];
  const plateBody = body(line, { z: () => 0, edge: 1.2 }, { z: () => -h.thick, edge: 2 }, uv, 1e4);
  join(parts.headFace, moved(plateBody.top, at));
  join(parts[m.headFace === 'paint' ? 'side' : 'neck'], moved(plateBody.side, at));
  join(parts.neck, moved(plateBody.bottom, at));
  if (m.boardBinding) join(parts.binding, moved(trim(line, 1.2, () => 0), at));
  const local = (x: number, y: number, z: number): [number, number, number] => {
    const e = at.elements;
    return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
  };
  if (m.head === 'slotted') for (const s of [1, -1]) join(parts.hole, moved(plate(pill(84, s * 17, 104, 14, 6), 0.02, 0.2, 0.05), at));
  for (const p of h.posts) {
    const parts2: Mesh[] = [];
    if (m.head === 'slotted') parts2.push(rod([p.u, p.y - p.side * 9, -6], [p.u, p.y + p.side * 24, -6], 3.2, 12));
    else parts2.push(turned(p.u, p.y, 0, [[8, 0], [8, 0.9], [5.4, 1.9], [5.4, 2], [3.1, 2.4], [3, 7], [3.4, 9.6], [2.9, 10.4], [0, 10.4]], 18));
    // Out to the button, behind the headstock.
    let edge = p.y;
    while (depth(line, p.u, edge) > -0.5 && Math.abs(edge) < 90) edge += p.side;
    const z = m.head === 'slotted' ? -6 : -h.thick - 5;
    if (m.head !== 'slotted') parts2.push(plate(pill(p.u, p.y + p.side * 2, 15, 20, 4), -h.thick - 9, 9, 1.5), moved(plate(pill(p.u, -(p.y + p.side * 2), 15, 20, 4), 0, 9.5, 1.5), new Matrix4().makeRotationX(Math.PI).setPosition(0, 0, -h.thick)));
    parts2.push(rod([p.u, p.y, z], [p.u, edge + p.side * 5, z], 2.2, 8));
    const button = egg(p.u, edge + p.side * 11, z, 8.6, 6.4, 3.6);
    if (m.head === 'slotted') join(parts.light, moved(button, at));
    else parts2.push(button);
    for (const q of parts2) join(parts.metal, moved(q, at));
  }
  if (h.angle > 0 && n === 6 && m.head !== 'slotted') {
    join(parts.black, moved(plate(trace([[9, 11, 'c', 3], [12, 11], [26, 8], [36, 0], [26, -8], [12, -11], [9, -11, 'c', 3]]), 0, 1.4, 0.4), at));
    if (m.headFace !== 'neck' && !flat && h.posts.some((p) => p.side < 0)) join(parts.inlay, moved(plate([[h.posts[1].u + 34, 0], [h.posts[1].u + 40, 8], [h.posts[1].u + 60, 0], [h.posts[1].u + 40, -8]], 0, 0.15, 0.05), at));
  }
  if (flat) join(parts.metal, moved(turned(n === 4 ? 116 : 96, n === 4 ? -24 : -14, 0, [[2, 0], [2, 3.4], [6, 3.6], [5.4, 5], [0, 5.2]], 12), at));
  return (s) => {
    const p = h.posts[m.head === 'six-reverse' ? 5 - s : s];
    const z = m.head === 'slotted' ? -3 : flat ? 4 : 5;
    const o = m.head === 'slotted' ? 0 : p.side * -3;
    return [local(p.u, p.y + o, z)];
  };
}

function pickup(m: GuitarModel, p: GuitarModel['pickups'][number], parts: Parts, top: (x: number, y: number) => number, guard: GuitarChoice['guard']): void {
  const turn = ((p.turn ?? 0) * Math.PI) / 180;
  const n = stringCount(m);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const face = stringZ(m, p.x) - (n === 4 ? 5 : 4);
  const base = Math.min(top(p.x, 0), top(p.x, 38), top(p.x, -38)) - 1;
  const at = (dx: number, dy: number): Point => [p.x + dx * c - dy * s, dx * s + dy * c];
  const cover = guard === 'black' || guard === 'none' ? 'black' : 'light';
  const block = (slot: Slot, dx: number, w: number, h: number, r: number, topAt = face, from = base, dy = 0): void => {
    const [x, y] = at(dx, dy);
    join(parts[slot], plate(pill(x, y, w, h, r, turn), from, topAt - from, Math.min(1.6, (topAt - from) / 2)));
  };
  const poles = (slot: Slot, dx: number, r: number, rise = 0.7, dy = 0, only?: [number, number], each = 0): void => {
    for (let k = only?.[0] ?? 0; k < (only?.[1] ?? n); k++) for (const e of each ? [-each, each] : [0]) {
      const [x, y] = at(dx, stringY(m, k, p.x) + dy * 0 + e);
      join(parts[slot], turned(x, y, face - 0.4, [[r, 0], [r, 0.4 + rise * 0.7], [r * 0.7, 0.4 + rise], [0, 0.4 + rise]], 12));
    }
  };
  const ring = (w: number, h: number): void => {
    const high = Math.max(base + 3.5, Math.min(face - 2, base + 9));
    block(guard === 'cream' ? 'light' : 'black', 0, w, h, 4, high);
  };
  switch (p.kind) {
    case 'single': block(cover, 0, 17.5, 83, 8.7); poles('fret', 0, 2.4); break;
    case 'chrome-single': block('metal', 0, 19, 71, 9.4); break;
    case 'plate-single': block('black', 0, 25, 84, 8); poles('fret', 0, 2.4); break;
    case 'humbucker': case 'zebra':
      if (m.guard && depth(trace(m.guard.outline), p.x, 0) > 0) block('black', 0, 40, 72, 3, face - 2.5); else ring(45, 90);
      block(p.kind === 'zebra' ? 'light' : 'black', -9.2, 17.6, 68, 8.6); block('black', 9.2, 17.6, 68, 8.6);
      poles('fret', -9.2, 2.3); poles('fret', 9.2, 2.3, 0.3); break;
    case 'covered': ring(45, 90); block('metal', 0, 37, 69, 3); poles('fret', -9.4, 2.3, 0.5); break;
    case 'p90':
      block('black', 0, 40, 88, 6); block('black', 0, 20, 112, 9, base + 7); poles('fret', 0, 2.5, 0.6); break;
    case 'soap': block('light', 0, 36, 84, 5); poles('fret', 0, 2.5, 0.6); break;
    case 'mini': ring(36, 84); block('metal', 0, 28.5, 66, 2.5); block('black', 0, 9, 56, 2, face + 0.25, face - 1); poles('fret', 9.4, 2, 0.4); break;
    case 'wide': block(guard === 'black' ? 'black' : 'light', 0, 36, 90, 8); poles('fret', 0, 2.4); break;
    case 'lipstick': block('metal', 0, 15, 78, 7.5); break;
    case 'foil': ring(44, 90); block('metal', 0, 35, 72, 3); block('foil', 0, 24, 58, 2, face + 0.3, face - 1); poles('fret', 0, 2.3, 0.7); break;
    case 'active': block('black', 0, 38, 71, 4); break;
    case 'split-bass':
      block('black', 12, 27, 56, 5, face, base, 19); block('black', -14, 27, 56, 5, face, base, -19);
      poles('fret', 12, 2.6, 0.6, 0, [0, 2], 4.4); poles('fret', -14, 2.6, 0.6, 0, [2, 4], 4.4); break;
    case 'jazz-bass': block('black', 0, 19, 94, 5); poles('fret', 0, 2.4, 0.6, 0, undefined, 4.4); break;
    case 'big-bass': block('black', 0, 48, 90, 5); poles('fret', -12, 4.6, 0.4); poles('fret', 12, 4.6, 0.4); break;
  }
}

const KNOBS: Record<GuitarModel['knob'], (readonly [number, number])[]> = {
  dome: [[0, 0], [9.4, 0], [9.6, 1], [9.4, 14], [8.4, 16.4], [5, 17.6], [0, 18]],
  speed: [[0, 0], [12.4, 0], [12.6, 1], [11.6, 12.5], [10.8, 13.4], [0, 13.6]],
  hat: [[0, 0], [13.6, 0], [13.8, 1.6], [10.6, 4.4], [9.4, 13], [8.6, 14], [0, 14.2]],
  skirt: [[0, 0], [12.8, 0], [12.9, 1.6], [9.6, 4.4], [8.9, 13], [8, 14], [0, 14.1]],
  bell: [[0, 0], [12, 0], [12.4, 2], [10.4, 5], [9.6, 12], [9.2, 12.6], [0, 12.7]],
};

function knob(m: GuitarModel, x: number, y: number, z: number, parts: Parts): void {
  join(parts.metal, turned(x, y, z, [[7, 0], [6.4, 1.6], [0, 1.6]], 6));
  const metal = m.knob === 'dome';
  join(parts[metal ? 'metal' : 'knob'], turned(x, y, z + 1.6, KNOBS[m.knob], 26));
  if (!metal) join(parts.light, box(x - 0.5, y + 2, z + 1.6 + KNOBS[m.knob][KNOBS[m.knob].length - 1][1], x + 0.5, y + 7.6, z + 1.8 + KNOBS[m.knob][KNOBS[m.knob].length - 1][1], 0.05));
  if (m.knob === 'bell' || m.knob === 'speed') join(parts.metal, turned(x, y, z + 1.6 + (m.knob === 'bell' ? 12.7 : 13.6), [[7.4, 0], [7.2, 0.3], [0, 0.35]], 20));
}

function control(m: GuitarModel, c: Control, parts: Parts, top: (x: number, y: number) => number): void {
  const z = top(c.x, c.y);
  const a = ((c.turn ?? 0) * Math.PI) / 180;
  const at = (dx: number, dy: number): [number, number] => [c.x + dx * Math.cos(a) - dy * Math.sin(a), c.y + dx * Math.sin(a) + dy * Math.cos(a)];
  const blade = (x: number, y: number, h: number, turn: number): void => {
    join(parts.black, plate(pill(x, y, 32, 3.4, 1, turn), h, 0.3, 0.1));
    const tip = [x + 7 * Math.cos(turn), y + 7 * Math.sin(turn)];
    join(parts.metal, rod([x + 3 * Math.cos(turn), y + 3 * Math.sin(turn), h - 2], [tip[0], tip[1], h + 11], 1.5, 6));
    join(parts[m.knob === 'skirt' ? 'light' : 'black'], turned(tip[0], tip[1], h + 9, [[0, 0], [3.4, 0], [4.4, 5], [3.6, 9], [0, 10]], 12));
  };
  switch (c.kind) {
    case 'knob': knob(m, c.x, c.y, z, parts); break;
    case 'blade': blade(c.x, c.y, z, a); break;
    case 'toggle': {
      join(parts[m.guard && m.family !== 'Solid Body' ? 'metal' : 'light'], turned(c.x, c.y, z, [[0, 0], [12, 0], [11.6, 1], [0, 1.1]], 24));
      join(parts.metal, turned(c.x, c.y, z + 1, [[6, 0], [5.6, 2.6], [3, 2.8], [0, 2.8]], 14), rod([c.x, c.y, z + 2], [c.x + 5, c.y + 3, z + 13], 1.3, 8));
      join(parts.light, moved(turned(0, 0, 0, [[0, 0], [2.6, 0], [3.6, 5], [3.2, 9], [0, 10.4]], 12), new Matrix4().makeRotationY(0.42).setPosition(c.x + 4.4, c.y + 2.6, z + 11)));
      break;
    }
    case 'jack': join(parts.metal, turned(c.x, c.y, z, [[0, 0], [11, 0], [10.6, 1.2], [6, 1.3], [5.6, 3.4], [4.4, 3.4], [4.2, 1.4]], 22)); join(parts.hole, turned(c.x, c.y, z + 1.3, [[4.2, 0], [0, 0.1]], 14)); break;
    case 'cup': {
      const p = pill(c.x, c.y, 64, 27, 13, a, 8);
      join(parts.metal, plate(p, z - 5, 7.4, 2.6, undefined));
      const [hx, hy] = at(-4, 0);
      join(parts.hole, plate(pill(hx, hy, 30, 15, 7.4, a, 6), z + 2.3, 0.3, 0.1));
      break;
    }
    case 'slide': {
      const long = m.body === 't' ? 158 : 84;
      join(parts.metal, plate(pill(c.x, c.y, long, m.body === 't' ? 33 : 30, m.body === 't' ? 16 : 7, a, 8), z - 0.5, 2.4, 0.6));
      const spots = m.body === 't' ? [-46, 2] : m.body === 'offset' ? [] : [-22, 12];
      for (const s of spots) knob(m, ...at(s, 0), z + 1.9, parts);
      if (m.body === 't') blade(...at(50, 0), z + 1.9, a);
      if (m.body === 'offset') for (const s of [-18, 14]) join(parts.black, plate(pill(...at(s, 0), 10, 14, 4, a), z + 1.8, 4, 1));
      break;
    }
  }
}

/** The bridge; returns where each string ends behind it. */
function bridge(m: GuitarModel, parts: Parts, top: (x: number, y: number) => number, edgeX: number): (s: number) => [number, number, number] {
  const n = stringCount(m);
  const H = m.height;
  const z0 = top(0, 0);
  const y = (s: number): number => stringY(m, s, 0);
  const metal = (...q: Mesh[]): void => void join(parts.metal, ...q);
  const arm = (x: number, yy: number, z: number): void => {
    // Down past the controls, where the hand finds it.
    const p = [[x, yy, z - 4], [x, yy, z + 7], [x + 4, yy - 3, z + 14], [x + 18, yy - 9, z + 20], [x + 60, yy - 22, z + 25], [x + 104, yy - 34, z + 26]];
    metal(tube(p, 2.6, 8));
    join(parts[m.guard && m.knob === 'skirt' ? 'light' : 'black'], rod([x + 100, yy - 32.8, z + 26], [x + 126, yy - 40.5, z + 26], 4, 12, 3.4), turned(x + 126, yy - 40.5, z + 26, [[0, -3.4], [3.2, -1], [3.2, 1], [0, 3.4]], 10));
  };
  const saddles = (front: number, back: number, width: number): void => {
    for (let s = 0; s < n; s++) metal(box(-back, y(s) - width / 2, z0 + 2.6, front, y(s) + width / 2, H - 0.7, 1.1));
  };
  const posts = (x: number, half: number, z: number, r: number): void => {
    for (const q of [half, -half]) metal(turned(x, q, top(x, q) - 1, [[r, 0], [r, 2], [r * 0.55, 2.2], [r * 0.55, z - top(x, q)], [r * 0.95, z - top(x, q) + 0.6], [r * 0.9, z - top(x, q) + 3], [0, z - top(x, q) + 3.2]], 16));
  };
  const rail = (): void => {
    metal(plate(pill(-1, 0, 14, 76, 5), H - 8.5, 7, 1.6));
    for (let s = 0; s < n; s++) metal(plate([[-5, y(s) - 3.4], [3, y(s) - 3.4], [1.5, y(s)], [3, y(s) + 3.4], [-5, y(s) + 3.4]], H - 2, 1.8, 0.4));
    posts(-1, 37.5, H - 6, 6);
  };
  switch (m.bridge) {
    case 'tremolo': case 'hardtail':
      metal(plate(pill(-9, 0, 42, n === 6 ? 80 : 90, 3), z0, 3, 0.8));
      saddles(3, 15, 9.6);
      for (let s = 0; s < 6; s++) metal(rod([-30, y(s), z0 + 5.5], [-14, y(s), z0 + 5.5], 1.5, 8));
      metal(box(-30.5, -40, z0 + 1, -28, 40, z0 + 9, 0.6));
      for (let s = 0; s < 6; s++) metal(turned(10, y(s), z0 + 2.9, [[2.4, 0], [2.2, 1.2], [0, 1.6]], 10));
      if (m.bridge === 'tremolo') arm(-4, -36, z0 + 3);
      return (s) => [-17, y(s), z0 + 3];
    case 'ashtray':
      metal(plate([[-26, -43], [58, -43], [58, 43], [-26, 43]], z0, 2, 0.6));
      metal(box(-26, -43, z0, 46, -41, z0 + 9, 0.4), box(-26, 41, z0, 46, 43, z0 + 9, 0.4), box(-26, -43, z0, -24, 43, z0 + 9, 0.4));
      for (const k of [0, 1, 2]) metal(rod([0, (y(2 * k) + y(2 * k + 1)) / 2 - 9.6, H - 4.6], [0, (y(2 * k) + y(2 * k + 1)) / 2 + 9.6, H - 4.6], 4.6, 14));
      for (const k of [0, 1, 2]) metal(rod([-25, (y(2 * k) + y(2 * k + 1)) / 2, z0 + 5], [0, (y(2 * k) + y(2 * k + 1)) / 2, z0 + 5], 1.6, 8));
      return (s) => [-17, y(s), z0 + 2];
    case 'stop': {
      rail();
      const x = -42;
      const z = Math.max(top(x, 0), top(x, 45)) + 5;
      metal(plate(pill(x, 0, 15, 97, 7), z, 9.5, 3.6));
      posts(x, 41.5, z + 6, 8);
      return (s) => [x + 4, y(s), z + 5];
    }
    case 'wrap':
      metal(plate(pill(-3, 0, 16, 97, 7), H - 11, 10, 4));
      posts(-3, 41.5, H - 5, 8);
      return (s) => [-8, y(s), H - 4];
    case 'trapeze': case 'roller': {
      if (m.body === 'archtop') {
        join(parts.wood, plate(trace([[-6, 70, 'c', 4], [-9, 24], [-9, -24], [-6, -70, 'c', 4], [5, -70, 'c', 4], [9, -24], [9, 24], [5, 70, 'c', 4]]), z0 - 3.5, 9, 2));
        join(parts.wood, plate(pill(0, 0, 9, 70, 3), H - 9, 8.6, 1.6));
        posts(0, 27, H - 12, 5);
      } else rail();
      const x = m.bridge === 'roller' ? -78 : -96;
      const z = top(x, 0) + (m.bridge === 'roller' ? 9 : 7);
      if (m.bridge === 'roller') {
        metal(plate(trace([[x + 14, 40, 'c', 6], [x - 14, 40, 'c', 6], [x - 30, 24], [edgeX + 6, 18, 'c', 6], [edgeX + 6, -18, 'c', 6], [x - 30, -24], [x - 14, -40, 'c', 6], [x + 14, -40, 'c', 6], [x + 14, -28, 'c', 4], [x - 6, -22, 'c', 8], [x - 6, 22, 'c', 8], [x + 14, 28, 'c', 4]]), z - 8, 5, 1.6, (px, py) => (px < x - 34 ? (top(px, py) - top(x, 0)) * 0.9 : 0)));
        metal(rod([x + 4, 38, z], [x + 4, -46, z], 5, 16));
        metal(tube([[x + 4, -48, z + 2], [x + 18, -56, z + 14], [x + 60, -62, z + 20], [x + 112, -62, z + 20], [x + 128, -61, z + 19]], 3.4, 8), plate(pill(x + 126, -61, 26, 11, 5), z + 17, 4, 1.6));
        return (s) => [x + 5, y(s), z + 5];
      }
      for (const q of [16, -16]) metal(tube([[edgeX - 1, q * 0.5, -m.thick * 0.35], [edgeX, q * 0.6, top(edgeX + 8, 0) + 1.5], [edgeX + 14, q * 0.8, top(edgeX + 16, 0) + 5], [x, q * 1.7, z]], 2.4, 8));
      metal(plate(pill(x, 0, 11, 66, 4), z - 4, 7, 2));
      return (s) => [x + 5, y(s), z];
    }
    case 'floating': {
      metal(plate(pill(-2, 0, 26, 82, 5), z0, 2, 0.6));
      for (let s = 0; s < 6; s++) metal(rod([0, y(s) - 4.4, H - 3], [0, y(s) + 4.4, H - 3], 2.8, 12));
      metal(box(-9, -37, z0 + 1, -7.6, 37, z0 + 9, 0.3), box(6.6, -37, z0 + 1, 8, 37, z0 + 9, 0.3));
      const x = -70;
      metal(plate(trace([[x + 24, 34, 'c', 8], [x - 40, 22, 'c', 10], [x - 40, -22, 'c', 10], [x + 24, -34, 'c', 8]]), top(x, 0), 2.4, 0.8));
      metal(plate(pill(x + 14, 0, 12, 66, 3), top(x, 0) + 1, 5, 1.6));
      arm(x + 20, -26, top(x, 0) + 2);
      return (s) => [x + 18, y(s) * 0.98, top(x, 0) + 5];
    }
    case 'locking':
      metal(plate(trace([[20, 38, 'c', 3], [-30, 36, 'c', 5], [-46, 30, 'c', 5], [-46, -30, 'c', 5], [-30, -36, 'c', 5], [20, -38, 'c', 3]]), z0 + 1.5, 3.4, 1));
      saddles(6, 19, 9.8);
      for (let s = 0; s < 6; s++) {
        metal(turned(-41, y(s) * 0.95, z0 + 4, [[4.2, 0], [4.2, 8], [3.4, 9.4], [0, 9.6]], 12));
        metal(rod([-20, y(s), z0 + 7], [-40, y(s) * 0.97, z0 + 7], 2, 8));
      }
      posts(18, 37, z0 + 3, 6);
      arm(-8, -38, z0 + 4);
      return (s) => [-16, y(s), z0 + 6];
    case 'headless':
      metal(plate(pill(-16, 0, 52, 66, 3), z0, 4, 1));
      saddles(5, 16, 9.4);
      for (let s = 0; s < 6; s++) metal(rod([-26, y(s), z0 + 8], [-54, y(s), z0 + 8], 4.5, 14), rod([-28, y(s), z0 + 8], [-30, y(s), z0 + 8], 5, 14));
      metal(box(-28, -33, z0 + 2, -18, 33, z0 + 14, 1.4));
      return (s) => [-20, y(s), z0 + 9];
    case 'pins': {
      join(parts.wood, plate(trace([[13, 76, 'c', 6], [14, 40], [10, 0], [14, -40], [13, -76, 'c', 6], [-15, -76, 'c', 6], [-20, -38], [-27, 0], [-20, 38], [-15, 76, 'c', 6]]), z0, 8.4, 2.4));
      join(parts.light, box(-1.4, -36, z0 + 7, 1.4, 36, H - 0.2, 0.5));
      for (let s = 0; s < 6; s++) join(parts.light, turned(-13, y(s) * 1.01, z0 + 8, [[2, 0], [3, 0.8], [3.2, 2], [2, 3.4], [0, 3.6]], 12));
      return (s) => [-11, y(s), z0 + 8];
    }
    case 'bass':
      metal(plate(pill(-18, 0, 54, 80, 3), z0, 2.6, 0.7));
      metal(box(-45, -40, z0, -42.5, 40, z0 + 13, 0.5));
      for (let s = 0; s < 4; s++) metal(rod([0, y(s) - 7, H - 5], [0, y(s) + 7, H - 5], 4.8, 14), rod([-43, y(s), z0 + 6.5], [0, y(s), z0 + 6.5], 1.7, 8));
      return (s) => [-42, y(s), z0 + 9];
  }
}
