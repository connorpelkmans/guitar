/**
 * Where everything on a guitar is. Shared by the builder and by the hands that play it.
 * Millimetres. x: 0 at the bridge, toward the headstock. y: toward the low strings. z: out of the front, 0 at the rim of the top.
 */
import { BODIES } from './bodies';
import { depth, trace, type Point } from './outline';
import type { GuitarModel } from './models';

/** Distance of a fret from the bridge. Fret 0 is the nut. */
export const fretX = (scale: number, fret: number): number => scale * 2 ** (-fret / 12);

const lines = new Map<string, Point[]>();
export function outlineOf(m: GuitarModel): Point[] {
  let line = lines.get(m.body);
  if (!line) lines.set(m.body, (line = trace(BODIES[m.body])));
  return line;
}

export const stringCount = (m: GuitarModel): number => m.strings ?? 6;
/** Height of the strings. They run straight from the bridge to the nut. */
export const stringZ = (m: GuitarModel, x: number): number => m.height - x * Math.tan((m.lean * Math.PI) / 180);
/** Sideways place of a string, 0 = lowest. */
export function stringY(m: GuitarModel, string: number, x: number): number {
  const n = stringCount(m);
  const atNut = m.nut - (n === 4 ? 9 : 7);
  const atBridge = n === 4 ? 57 : m.family === 'Acoustic' ? 54 : m.bridge === 'stop' || m.bridge === 'wrap' ? 50.5 : 52.5;
  const spread = atBridge + ((atNut - atBridge) * x) / m.scale;
  return spread * (0.5 - string / (n - 1));
}
export const boardEnd = (m: GuitarModel): number => fretX(m.scale, m.frets) - (m.family === 'Acoustic' ? 7 : 9);
export function boardWidth(m: GuitarModel, x: number): number {
  const atEnd = stringCount(m) === 4 ? 62 : 56.5;
  const t = (m.scale - x) / (m.scale - boardEnd(m));
  return m.nut + (atEnd - m.nut) * t;
}
const RADIUS = 270;
/** Fret height plus the gap under the string: a little more toward the body. */
const action = (m: GuitarModel, x: number): number => 1.5 + (1.9 * (m.scale - x)) / (m.scale - boardEnd(m));
export const boardZ = (m: GuitarModel, x: number, y: number): number => stringZ(m, x) - action(m, x) - (RADIUS - Math.sqrt(RADIUS * RADIUS - y * y));
export const BOARD = 6;
/** Wood under the fretboard. */
export function neckDepth(m: GuitarModel, x: number): number {
  const body = Math.min(outlineOf(m)[0][0], BODIES[m.body][BODIES[m.body].length - 1][0]);
  const base = 14 + (3.5 * (m.scale - x)) / (m.scale - boardEnd(m));
  const s = Math.max(0, Math.min(1, (body + (m.family === 'Acoustic' ? 62 : 48) - x) / (m.family === 'Acoustic' ? 58 : 46)));
  const heel = m.family === 'Acoustic' ? m.thick * 0.88 : m.neck === 'mahogany' ? m.thick * 0.72 : Math.min(24, m.thick * 0.6);
  return base + Math.max(0, heel - base) * (m.family === 'Acoustic' ? s ** 2.4 : s * s * (3 - 2 * s));
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * Distance to the edge without the creases it has along the middle: near the edge exact, further in blurred.
 * Carved tops follow it.
 */
const fields = new Map<string, { x0: number; y0: number; w: number; h: number; v: Float32Array }>();
const CELL = 6;
function softDepth(m: GuitarModel, x: number, y: number, d: number): number {
  let f = fields.get(m.body);
  if (!f) {
    const line = outlineOf(m);
    const x0 = Math.min(...line.map((p) => p[0])) - 12;
    const y0 = Math.min(...line.map((p) => p[1])) - 12;
    const w = Math.ceil((Math.max(...line.map((p) => p[0])) + 12 - x0) / CELL) + 1;
    const h = Math.ceil((Math.max(...line.map((p) => p[1])) + 12 - y0) / CELL) + 1;
    let v = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = depth(line, x0 + i * CELL, y0 + j * CELL);
    for (let pass = 0; pass < 8; pass++) {
      const next = new Float32Array(v);
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
        const k = j * w + i;
        next[k] = (4 * v[k] + 2 * (v[k - 1] + v[k + 1] + v[k - w] + v[k + w]) + v[k - w - 1] + v[k - w + 1] + v[k + w - 1] + v[k + w + 1]) / 16;
      }
      v = next;
    }
    fields.set(m.body, (f = { x0, y0, w, h, v }));
  }
  const gx = (x - f.x0) / CELL;
  const gy = (y - f.y0) / CELL;
  const i = Math.max(0, Math.min(f.w - 2, Math.floor(gx)));
  const j = Math.max(0, Math.min(f.h - 2, Math.floor(gy)));
  const k = j * f.w + i;
  const u = gx - i;
  const t = gy - j;
  const soft = (f.v[k] * (1 - u) + f.v[k + 1] * u) * (1 - t) + (f.v[k + f.w] * (1 - u) + f.v[k + f.w + 1] * u) * t;
  return d + (soft - d) * smooth(6, 26, d);
}
/** Height of the top at a point `d` mm from the edge. */
export function topZ(m: GuitarModel, x: number, y: number, d: number): number {
  let z = 0;
  if (m.arch) {
    const e = softDepth(m, x, y, d);
    // A shallow dish along the edge, then up to the middle.
    z += m.arch * smooth(4, 82, e) - Math.min(1.6, m.arch * 0.12) * Math.sin(Math.PI * Math.min(1, e / 26));
  }
  if (m.contour) z -= 15 * smooth(62, 0, softDepth(m, x, y, d)) ** 1.4 * smooth(66, 118, y) * smooth(-150, -80, x) * smooth(58, -12, x);
  return z;
}
export function backZ(m: GuitarModel, x: number, y: number, d: number): number {
  let z = -m.thick;
  if (m.contour) z += 17 * smooth(70, 0, softDepth(m, x, y, d)) ** 1.3 * smooth(48, 104, y) * smooth(-70, 20, x) * smooth(200, 110, x);
  // Hollow bodies have a gently rounded back.
  if (m.holes) z -= (m.family === 'Acoustic' ? 5 : 8) * smooth(0, 120, softDepth(m, x, y, d));
  return z;
}
export const surfaceZ = (m: GuitarModel, x: number, y: number): number => topZ(m, x, y, Math.max(0, depth(outlineOf(m), x, y)));

/** Strap buttons: at the horn (or heel) and at the end of the body. */
export function strapPoints(m: GuitarModel): { horn: [number, number]; end: [number, number] } {
  const line = outlineOf(m);
  let horn: Point = [-1e9, 0];
  let end: Point = [1e9, 0];
  for (const p of line) {
    if (p[1] > 40 && p[0] > horn[0]) horn = p;
    if (Math.abs(p[1]) < 60 && p[0] < end[0]) end = p;
  }
  return { horn: m.strap ?? [horn[0] - 1, horn[1] + 1], end: [end[0], end[1]] };
}
