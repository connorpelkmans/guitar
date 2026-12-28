/** Turns outlines into solid shapes. Millimetres; only three's plain geometry classes, so it also runs in tests. */
import { BufferAttribute, BufferGeometry, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import { area, depth, type Point } from './outline';

/** Triangles being collected, three numbers per corner. */
export class Mesh {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];

  tri(a: readonly number[], b: readonly number[], c: readonly number[], na?: readonly number[], nb?: readonly number[], nc?: readonly number[], ua?: readonly number[], ub?: readonly number[], uc?: readonly number[]): void {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    let n = na;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      n = [x / l, y / l, z / l];
    }
    const n2 = nb ?? n;
    const n3 = nc ?? n;
    this.nor.push(n[0], n[1], n[2], n2[0], n2[1], n2[2], n3[0], n3[1], n3[2]);
    this.uv.push(...(ua ?? [a[0], a[1]]), ...(ub ?? [b[0], b[1]]), ...(uc ?? [c[0], c[1]]));
  }

  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], na?: readonly number[], nb?: readonly number[], nc?: readonly number[], nd?: readonly number[], ua?: readonly number[], ub?: readonly number[], uc?: readonly number[], ud?: readonly number[]): void {
    this.tri(a, b, c, na, nb, nc, ua, ub, uc);
    this.tri(a, c, d, na, nc, nd, ua, uc, ud);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    return g;
  }
}

/** Outward direction at each point of a counterclockwise outline. */
export function outward(p: readonly Point[]): Point[] {
  const n = p.length;
  return p.map((_, i) => {
    const a = p[(i - 1 + n) % n];
    const b = p[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  });
}

export interface Slab {
  /** Height of the finished surface at a point and its distance to the edge. */
  z: (x: number, y: number, d: number) => number;
  /** Radius of the rounded edge. */
  edge: number;
}

/**
 * A body: two faces that follow height functions, with rounded edges and a wall in between.
 * `top.z` looks up, `bottom.z` down.
 */
export function body(outline: readonly Point[], top: Slab, bottom: Slab, uv: (x: number, y: number) => [number, number], size = 9): { top: Mesh; side: Mesh; bottom: Mesh } {
  const line = area(outline) > 0 ? [...outline] : [...outline].reverse();
  const out = outward(line);
  const n = line.length;
  const face = (slab: Slab, up: 1 | -1): { mesh: Mesh; rim: number[][] } => {
    const mesh = new Mesh();
    const r = slab.edge;
    // Rings follow the rounding; inside the last one the surface is free.
    const steps = r > 0.6 ? [0, 0.08, 0.3, 0.62, 1] : [0, 1];
    const rings = steps.map((s) => {
      const d = s * r;
      const drop = r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2));
      const tilt = r > 0 ? (r - d) / Math.max(r, 1e-6) : 0;
      return line.map((p, i) => {
        const x = p[0] - out[i][0] * d;
        const y = p[1] - out[i][1] * d;
        const z = slab.z(x, y, d) - up * drop;
        const nz = Math.sqrt(Math.max(0, 1 - tilt * tilt));
        return { p: [x, y, z], n: s === 1 ? normalAt(slab, line, x, y, up) : [out[i][0] * tilt, out[i][1] * tilt, up * nz] };
      });
    });
    const put = (a: { p: number[]; n: number[] }, b: { p: number[]; n: number[] }, c: { p: number[]; n: number[] }): void => {
      const order = up > 0 ? [a, b, c] : [a, c, b];
      mesh.tri(order[0].p, order[1].p, order[2].p, order[0].n, order[1].n, order[2].n, uv(order[0].p[0], order[0].p[1]), uv(order[1].p[0], order[1].p[1]), uv(order[2].p[0], order[2].p[1]));
    };
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      put(rings[k][i], rings[k][j], rings[k + 1][j]);
      put(rings[k][i], rings[k + 1][j], rings[k + 1][i]);
    }
    const last = rings[rings.length - 1];
    const flat = last.map((v) => new Vector2(v.p[0], v.p[1]));
    const points = [...last];
    let tris: number[][];
    if (size > 1000) tris = ShapeUtils.triangulateShape(flat, []) as number[][];
    else {
      // A curved surface needs points in the middle: a honeycomb of them, joined up with the rim.
      const inner = line.map((_, i): Point => [last[i].p[0], last[i].p[1]]);
      const x0 = Math.min(...inner.map((p) => p[0]));
      const x1 = Math.max(...inner.map((p) => p[0]));
      const y0 = Math.min(...inner.map((p) => p[1]));
      const y1 = Math.max(...inner.map((p) => p[1]));
      const row = size * 0.866;
      for (let j = 1; y0 + j * row < y1; j++) for (let x = x0 + (j % 2 ? size / 2 : size); x < x1; x += size) {
        const y = y0 + j * row;
        if (depth(inner, x, y) < size * 0.55) continue;
        points.push({ p: [x, y, slab.z(x, y, depth(line, x, y))], n: normalAt(slab, line, x, y, up) });
      }
      tris = delaunay(points.map((v): Point => [v.p[0], v.p[1]])).filter(([a, b, c]) => {
        if (a >= n || b >= n || c >= n) return true;
        return depth(inner, (points[a].p[0] + points[b].p[0] + points[c].p[0]) / 3, (points[a].p[1] + points[b].p[1] + points[c].p[1]) / 3) > 0;
      });
    }
    for (const [a, b, c] of tris) put(points[a], points[b], points[c]);
    return { mesh, rim: rings[0].map((v) => v.p) };
  };
  const a = face(top, 1);
  const b = face(bottom, -1);
  const side = new Mesh();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ni = [out[i][0], out[i][1], 0];
    const nj = [out[j][0], out[j][1], 0];
    // The paint picture goes on a little outside the outline; the sides take their colour from there, so nothing at the edge is drawn out into stripes.
    const at = (k: number, off: number): [number, number] => uv(line[k][0] + out[k][0] * off, line[k][1] + out[k][1] * off);
    const up = (k: number, t: number): [number, number, number] => [a.rim[k][0], a.rim[k][1], b.rim[k][2] + (a.rim[k][2] - b.rim[k][2]) * t];
    const rows = [[0, 0], [0.16, 8], [0.84, 8], [1, 0]];
    for (let r = 0; r < 3; r++) {
      const [t0, o0] = rows[r];
      const [t1, o1] = rows[r + 1];
      side.quad(up(i, t0), up(j, t0), up(j, t1), up(i, t1), ni, nj, nj, ni, at(i, o0), at(j, o0), at(j, o1), at(i, o1));
    }
  }
  return { top: a.mesh, side, bottom: b.mesh };
}

/** Joins points into triangles, counterclockwise, as even as possible (Bowyer and Watson's method). */
export function delaunay(p: readonly Point[]): [number, number, number][] {
  const n = p.length;
  const all: Point[] = [...p, [-1e5, -1e5], [1e5, -1e5], [0, 1e5]];
  interface T { v: [number, number, number]; x: number; y: number; r: number }
  const make = (a: number, b: number, c: number): T => {
    const [ax, ay] = all[a];
    const bx = all[b][0] - ax, by = all[b][1] - ay, cx = all[c][0] - ax, cy = all[c][1] - ay;
    const d = 2 * (bx * cy - by * cx) || 1e-12;
    const x = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d;
    const y = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
    return { v: [a, b, c], x: x + ax, y: y + ay, r: x * x + y * y };
  };
  let tris = [make(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const [x, y] = all[i];
    const edges = new Map<number, [number, number]>();
    const keep: T[] = [];
    for (const t of tris) {
      if ((x - t.x) ** 2 + (y - t.y) ** 2 >= t.r * (1 - 1e-12)) {
        keep.push(t);
        continue;
      }
      for (const [a, b] of [[t.v[0], t.v[1]], [t.v[1], t.v[2]], [t.v[2], t.v[0]]]) {
        const back = b * 1e5 + a;
        if (edges.has(back)) edges.delete(back);
        else edges.set(a * 1e5 + b, [a, b]);
      }
    }
    for (const [a, b] of edges.values()) keep.push(make(a, b, i));
    tris = keep;
  }
  return tris.filter((t) => t.v.every((k) => k < n)).map((t) => t.v);
}

function normalAt(slab: Slab, line: readonly Point[], x: number, y: number, up: 1 | -1): number[] {
  const e = 3;
  const h = (px: number, py: number): number => slab.z(px, py, Math.max(0, depth(line, px, py)));
  const dx = (h(x + e, y) - h(x - e, y)) / (2 * e);
  const dy = (h(x, y + e) - h(x, y - e)) / (2 * e);
  const l = Math.hypot(dx, dy, 1);
  return [(-dx / l) * up, (-dy / l) * up, up / l];
}

/** A flat plate with softened edges, lying on z = `z0`, `thick` high. Holes go through. */
export function plate(outline: readonly Point[], z0: number, thick: number, bevel = 0.8, lift?: (x: number, y: number) => number, holes: readonly (readonly Point[])[] = []): Mesh {
  const mesh = new Mesh();
  const line = area(outline) > 0 ? [...outline] : [...outline].reverse();
  const h = (x: number, y: number): number => (lift ? lift(x, y) : 0);
  const cuts = holes.map((q) => (area(q) > 0 ? [...q].reverse() : [...q]));
  const wall = (ring: readonly Point[], inset: number): Point[] => {
    const out = outward(ring);
    const b = bevel * inset;
    const inner = ring.map((p, i): Point => [p[0] - out[i][0] * b, p[1] - out[i][1] * b]);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      const ni = [out[i][0], out[i][1], 0];
      const nj = [out[j][0], out[j][1], 0];
      mesh.quad([ax, ay, z0 + h(ax, ay)], [bx, by, z0 + h(bx, by)], [bx, by, z0 + thick - bevel + h(bx, by)], [ax, ay, z0 + thick - bevel + h(ax, ay)], ni, nj, nj, ni);
      const s = Math.SQRT1_2;
      const mi = [out[i][0] * s, out[i][1] * s, s];
      const mj = [out[j][0] * s, out[j][1] * s, s];
      mesh.quad([ax, ay, z0 + thick - bevel + h(ax, ay)], [bx, by, z0 + thick - bevel + h(bx, by)], [inner[j][0], inner[j][1], z0 + thick + h(...inner[j])], [inner[i][0], inner[i][1], z0 + thick + h(...inner[i])], mi, mj, mj, mi);
    }
    return inner;
  };
  const face = wall(line, 1);
  const inside = cuts.map((q) => wall(q, 1));
  const all = [face, ...inside].flat();
  for (const t of ShapeUtils.triangulateShape(face.map((p) => new Vector2(p[0], p[1])), inside.map((q) => q.map((p) => new Vector2(p[0], p[1])))) as number[][]) {
    const [a, b, c] = t.map((i) => all[i]);
    mesh.tri([a[0], a[1], z0 + thick + h(...a)], [b[0], b[1], z0 + thick + h(...b)], [c[0], c[1], z0 + thick + h(...c)], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
  }
  return mesh;
}

/** Rectangle with round corners, turned by `angle`. */
export function pill(cx: number, cy: number, w: number, h: number, r: number, angle = 0, n = 5): Point[] {
  const out: Point[] = [];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rr = Math.min(r, w / 2, h / 2);
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, 1.5 * Math.PI]] as const) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * (Math.PI / 2);
    const x = sx * (w / 2 - rr) + Math.cos(a) * rr;
    const y = sy * (h / 2 - rr) + Math.sin(a) * rr;
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
}
export const circle = (cx: number, cy: number, r: number, n = 20): Point[] => Array.from({ length: n }, (_, i): Point => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);

/** Turned shape around the z axis: pairs of radius and height, from the bottom up. */
export function turned(cx: number, cy: number, z: number, profile: readonly (readonly [r: number, h: number])[], n = 20, m?: Matrix4): Mesh {
  const mesh = new Mesh();
  const v = new Vector3();
  const place = (p: number[], isNormal: boolean): number[] => {
    if (!m) return isNormal ? p : [p[0] + cx, p[1] + cy, p[2] + z];
    v.set(p[0], p[1], p[2]);
    if (isNormal) v.transformDirection(m);
    else v.applyMatrix4(m);
    return [v.x, v.y, v.z];
  };
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, h0] = profile[k];
    const [r1, h1] = profile[k + 1];
    const l = Math.hypot(h1 - h0, r0 - r1) || 1;
    const nr = (h1 - h0) / l;
    const nz = (r0 - r1) / l;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      const b = (2 * Math.PI * (i + 1)) / n;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const na = place([ca * nr, sa * nr, nz], true);
      const nb = place([cb * nr, sb * nr, nz], true);
      mesh.quad(place([ca * r0, sa * r0, h0], false), place([cb * r0, sb * r0, h0], false), place([cb * r1, sb * r1, h1], false), place([ca * r1, sa * r1, h1], false), na, nb, nb, na);
    }
  }
  return mesh;
}

/** A rounded block, between a ball and a brick. */
export function egg(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, n = 14): Mesh {
  const mesh = new Mesh();
  const soft = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.72;
  const at = (i: number, k: number): { p: number[]; n: number[] } => {
    const a = (i / n) * 2 * Math.PI;
    const b = (k / 8 - 0.5) * Math.PI;
    const d = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)];
    const m = [d[0] / rx, d[1] / ry, d[2] / rz];
    const l = Math.hypot(...m);
    return { p: [cx + soft(d[0]) * rx, cy + soft(d[1]) * ry, cz + soft(d[2]) * rz], n: m.map((v) => v / l) };
  };
  for (let i = 0; i < n; i++) for (let k = 0; k < 8; k++) {
    const [a, b, c, d] = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
    mesh.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
  }
  return mesh;
}

/** A rod from a to b. */
export function rod(a: readonly number[], b: readonly number[], r: number, n = 8, r2 = r): Mesh {
  const from = new Vector3(a[0], a[1], a[2]);
  const dir = new Vector3(b[0], b[1], b[2]).sub(from);
  const len = dir.length();
  dir.normalize();
  const side = new Vector3(Math.abs(dir.z) > 0.9 ? 1 : 0, 0, Math.abs(dir.z) > 0.9 ? 0 : 1).cross(dir).normalize();
  const m = new Matrix4().makeBasis(side, dir.clone().cross(side), dir).setPosition(from);
  return turned(0, 0, 0, [[0, 0], [r, 0], [r2, len], [0, len]], n, m);
}

/** A tube through points. */
export function tube(points: readonly (readonly number[])[], r: number, n = 8): Mesh {
  const mesh = new Mesh();
  const up = new Vector3(0, 0, 1);
  const rings = points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const t = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const s = up.clone().cross(t);
    if (s.lengthSq() < 1e-4) s.set(1, 0, 0);
    s.normalize();
    const q = t.clone().cross(s);
    return Array.from({ length: n }, (_, k) => {
      const c = Math.cos((2 * Math.PI * k) / n);
      const d = Math.sin((2 * Math.PI * k) / n);
      const o = [s.x * c + q.x * d, s.y * c + q.y * d, s.z * c + q.z * d];
      return { p: [p[0] + o[0] * r, p[1] + o[1] * r, p[2] + o[2] * r], n: o };
    });
  });
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const [a, b, c, d] = [rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]];
    mesh.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
  }
  return mesh;
}

/** A box between two corners, all edges softened a little by its normals. */
export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bevel = 0.6): Mesh {
  return plate([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1 - z0, Math.min(bevel, (z1 - z0) / 2));
}

export function join(target: Mesh, ...parts: readonly Mesh[]): Mesh {
  for (const p of parts) {
    for (const v of p.pos) target.pos.push(v);
    for (const v of p.nor) target.nor.push(v);
    for (const v of p.uv) target.uv.push(v);
  }
  return target;
}

/** Moves a mesh. */
export function moved(mesh: Mesh, m: Matrix4): Mesh {
  const v = new Vector3();
  for (let i = 0; i < mesh.pos.length; i += 3) {
    v.set(mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]).applyMatrix4(m).toArray(mesh.pos, i);
    v.set(mesh.nor[i], mesh.nor[i + 1], mesh.nor[i + 2]).transformDirection(m).toArray(mesh.nor, i);
  }
  return mesh;
}
