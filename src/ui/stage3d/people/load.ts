/** Reads the people made by tools/people/convert.ts. The file layout is described there. */
import { Bone, BufferAttribute, BufferGeometry, DoubleSide, Matrix4, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, SRGBColorSpace, TextureLoader, Vector2, Vector3, type Texture } from 'three';
import type { RestBone } from './rig';

export interface PersonInfo { id: string; name: string; about: string; hair: boolean; height: number }
export const PEOPLE: readonly PersonInfo[] = [
  { id: 'kai', name: 'Kai', about: 'Long dark hair, black T-shirt, jeans', hair: true, height: 1.82 },
  { id: 'mara', name: 'Mara', about: 'Grey printed T-shirt, ripped jeans', hair: true, height: 1.73 },
  { id: 'theo', name: 'Theo', about: 'Denim jacket, short hair', hair: false, height: 1.81 },
  { id: 'robin', name: 'Robin', about: 'Short blond hair, vest, jeans', hair: true, height: 1.75 },
  { id: 'luca', name: 'Luca', about: 'Red henley shirt, jeans', hair: true, height: 1.83 },
  { id: 'dre', name: 'Dre', about: 'Black jacket, big curls', hair: true, height: 1.87 },
  { id: 'finn', name: 'Finn', about: 'Dark shirt, jeans', hair: false, height: 1.8 },
  { id: 'zoe', name: 'Zoe', about: 'Curly hair, short dress', hair: true, height: 1.79 },
];
/** Who you can be on stage. The others stay in the band. */
export const PLAYERS = ['kai', 'mara', 'theo', 'robin'] as const;
export const personOf = (id: string): PersonInfo => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];

export interface PersonFile { bones: RestBone[]; geometry: BufferGeometry }

export function readPerson(buffer: ArrayBuffer): PersonFile {
  const length = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as { vertices: number; indices: number; parts: number[]; min: number[]; max: number[]; bones: RestBone[] };
  const n = head.vertices;
  let at = 4 + length;
  const packed = new Uint16Array(buffer, at, n * 3);
  at += n * 6;
  at += (4 - (at % 4)) % 4;
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) position[i] = head.min[i % 3] + ((head.max[i % 3] - head.min[i % 3]) * packed[i]) / 65535;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  const n8 = new Int8Array(buffer, at, n * 4);
  const normal = new Int8Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) normal[i * 3 + k] = n8[i * 4 + k];
  geometry.setAttribute('normal', new BufferAttribute(normal, 3, true));
  at += n * 4;
  geometry.setAttribute('uv', new BufferAttribute(new Uint16Array(buffer, at, n * 2), 2, true));
  at += n * 4;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(buffer, at, n * 4), 4));
  at += n * 4;
  geometry.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(buffer, at, n * 4), 4, true));
  at += n * 4;
  geometry.setIndex(new BufferAttribute(new Uint16Array(buffer, at, head.indices), 1));
  let from = 0;
  head.parts.forEach((count, i) => {
    if (count) geometry.addGroup(from, count, i);
    from += count;
  });
  return { bones: head.bones, geometry };
}

export interface Person {
  info: PersonInfo;
  mesh: SkinnedMesh;
  bones: Bone[];
  rest: RestBone[];
  dispose(): void;
}

const folder = (): string => `${import.meta.env.BASE_URL}people/`;

export async function loadPerson(id: string): Promise<Person> {
  const info = personOf(id);
  const response = await fetch(`${folder()}${info.id}.bin`);
  if (!response.ok) throw new Error(`Could not load ${info.name}.`);
  const { bones: rest, geometry } = readPerson(await response.arrayBuffer());
  const loader = new TextureLoader();
  const picture = async (part: string, color: boolean): Promise<Texture> => {
    const t = await loader.loadAsync(`${folder()}${info.id}-${part}.webp`);
    // The coordinates were written for pictures that start at the bottom.
    t.flipY = true;
    if (color) t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const [body, bodyN, face, faceN, hair] = await Promise.all([picture('body', true), picture('body-n', false), picture('head', true), picture('head-n', false), info.hair ? picture('hair', true) : null]);
  const materials = [
    new MeshStandardMaterial({ map: body, normalMap: bodyN, roughness: 0.82, metalness: 0 }),
    new MeshStandardMaterial({ map: face, normalMap: faceN, normalScale: new Vector2(0.8, 0.8), roughness: 0.56, metalness: 0 }),
    new MeshStandardMaterial({ map: hair, roughness: 0.62, alphaTest: 0.36, side: DoubleSide, alphaToCoverage: true }),
  ];
  const bones = rest.map((r) => {
    const b = new Bone();
    b.name = r.name;
    return b;
  });
  const world = rest.map((r) => new Matrix4().compose(new Vector3(...r.p), new Quaternion(...r.q), new Vector3(1, 1, 1)));
  const roots: Bone[] = [];
  rest.forEach((r, i) => {
    const m = r.parent < 0 ? world[i].clone() : world[r.parent].clone().invert().multiply(world[i]);
    m.decompose(bones[i].position, bones[i].quaternion, bones[i].scale);
    if (r.parent < 0) roots.push(bones[i]);
    else bones[r.parent].add(bones[i]);
  });
  const mesh = new SkinnedMesh(geometry, materials);
  mesh.name = info.id;
  mesh.add(...roots);
  mesh.bind(new Skeleton(bones, world.map((m) => m.clone().invert())), new Matrix4());
  mesh.castShadow = mesh.receiveShadow = true;
  // The pose can reach outside the resting box.
  mesh.frustumCulled = false;
  return {
    info, mesh, bones, rest,
    dispose() {
      geometry.dispose();
      mesh.skeleton.dispose();
      for (const m of materials) m.dispose();
      for (const t of [body, bodyN, face, faceN, hair]) t?.dispose();
    },
  };
}
