/** Collects shapes that share a material into one mesh, so the graphics card has little to switch. Metres. */
import { BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, Quaternion, TubeGeometry, Vector2, Vector3, type Material } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type P3 = readonly [number, number, number];
const UP = new Vector3(0, 1, 0);
export const place = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): Matrix4 => new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationY(ry)).multiply(new Matrix4().makeRotationX(rx)).multiply(new Matrix4().makeRotationZ(rz));

export class Batch {
  private readonly sets = new Map<Material, BufferGeometry[]>();
  constructor(private readonly base = new Matrix4()) {}
  /** The same batch, seen from another place. */
  at(m: Matrix4): Batch {
    const b = new Batch(this.base.clone().multiply(m));
    Object.assign(b, { sets: this.sets });
    return b;
  }
  add(material: Material, g: BufferGeometry, m?: Matrix4): this {
    const q = g.index ? g.toNonIndexed() : g;
    if (q !== g) g.dispose();
    for (const name of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(name)) q.deleteAttribute(name);
    q.applyMatrix4(m ? this.base.clone().multiply(m) : this.base);
    const list = this.sets.get(material);
    if (list) list.push(q);
    else this.sets.set(material, [q]);
    return this;
  }
  box(mat: Material, w: number, h: number, d: number, m?: Matrix4, round = 0): this {
    return this.add(mat, round > 0 ? new RoundedBoxGeometry(w, h, d, 2, round) : new BoxGeometry(w, h, d), m);
  }
  rod(mat: Material, a: P3, b: P3, r: number, n = 10, r2 = r): this {
    const from = new Vector3(...a);
    const way = new Vector3(...b).sub(from);
    const len = way.length();
    const m = new Matrix4().compose(from.addScaledVector(way, 0.5), new Quaternion().setFromUnitVectors(UP, way.normalize()), new Vector3(1, 1, 1));
    return this.add(mat, new CylinderGeometry(r2, r, len, n), m);
  }
  /** Turned around the vertical axis: pairs of radius and height. */
  lathe(mat: Material, profile: readonly (readonly [number, number])[], m?: Matrix4, n = 28): this {
    return this.add(mat, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), n), m);
  }
  tube(mat: Material, points: readonly P3[], r: number, n = 6, steps = points.length * 6): this {
    return this.add(mat, new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), steps, r, n), undefined);
  }
  build(shadows: 'cast' | 'receive' | 'both' | 'none' = 'both'): Group {
    const group = new Group();
    for (const [mat, list] of this.sets) {
      const g = mergeGeometries(list);
      for (const q of list) q.dispose();
      const mesh = new Mesh(g, mat);
      mesh.castShadow = shadows === 'cast' || shadows === 'both';
      mesh.receiveShadow = shadows === 'receive' || shadows === 'both';
      group.add(mesh);
    }
    return group;
  }
}

/** Frees everything below a node: shapes, materials and the pictures on them. */
export function free(node: { traverse(f: (o: object) => void): void }): void {
  node.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const t of Object.values(m as Record<string, unknown>)) if (t && typeof t === 'object' && 'isTexture' in t) (t as unknown as { dispose(): void }).dispose();
      m.dispose();
    }
  });
}
