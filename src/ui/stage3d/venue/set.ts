/** The room: stage, back wall, lamps with their beams, microphones, monitors, cables and the crowd. Metres. */
import { AdditiveBlending, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, FogExp2, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, Scene, ShaderMaterial, SphereGeometry, SpotLight, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dice } from '../perform/camera';
import type { Moment } from '../people/players';
import { Batch, place, type P3 } from './batch';
import { boards, bricks, grille, parquet, rug, tolex } from './textures';

export interface Look { front: string; fill: string; rimL: string; rimR: string; beam: [string, string, string] }
/** Light by style: always white-ish from the front so that skin and wood look real, colour only from behind. */
export const LOOKS: Record<string, Look> = {
  rock: { front: '#ffe2bd', fill: '#5a6b96', rimL: '#4d7dff', rimR: '#ff9548', beam: ['#ffcf94', '#7f9dff', '#ffb070'] },
  metal: { front: '#f3ecff', fill: '#48506e', rimL: '#7fa0ff', rimR: '#ff4a38', beam: ['#cfdcff', '#8fa8ff', '#ff6a58'] },
  punk: { front: '#fff0d8', fill: '#4f6a5c', rimL: '#54d08a', rimR: '#ffb24a', beam: ['#fff0c8', '#7fe0a8', '#ffc070'] },
  pop: { front: '#ffe8d8', fill: '#6a5a96', rimL: '#b06cff', rimR: '#46b8ff', beam: ['#ffd8f0', '#b890ff', '#80ccff'] },
  funk: { front: '#ffe0b8', fill: '#6b5080', rimL: '#ff5aa0', rimR: '#ffb040', beam: ['#ffd8a0', '#ff90c0', '#ffc878'] },
  blues: { front: '#ffdcae', fill: '#3d5580', rimL: '#3f74ff', rimR: '#4aa0ff', beam: ['#ffdcae', '#6f98ff', '#88b8ff'] },
  synthwave: { front: '#ffdcee', fill: '#4a4a9a', rimL: '#ff3fa8', rimR: '#2fd0ff', beam: ['#ff8ad0', '#8a7dff', '#6fe0ff'] },
  dance: { front: '#ffe6f0', fill: '#5a5aa6', rimL: '#8a5cff', rimR: '#ff4f9a', beam: ['#c8b0ff', '#ff9ccc', '#90c8ff'] },
  tropical: { front: '#ffe4c0', fill: '#3f7a80', rimL: '#20c8b8', rimR: '#ff8a4a', beam: ['#ffe0a0', '#80f0e0', '#ffb888'] },
  disco: { front: '#ffe2c8', fill: '#6a4a80', rimL: '#ff4fa0', rimR: '#ffc040', beam: ['#ffd890', '#ff98c8', '#c8a0ff'] },
  ballad: { front: '#ffdcb8', fill: '#4a5488', rimL: '#5a78ff', rimR: '#d890ff', beam: ['#ffe0c0', '#a0b0ff', '#e0b8ff'] },
  indie: { front: '#ffe6c4', fill: '#5c6a6e', rimL: '#5ab0a0', rimR: '#ffa860', beam: ['#ffe8c0', '#a8d8c8', '#ffc890'] },
  trap: { front: '#f0e4ff', fill: '#3a3f78', rimL: '#6a4cff', rimR: '#38c0ff', beam: ['#c0a8ff', '#80a0ff', '#90e0ff'] },
  small: { front: '#ffd9a6', fill: '#6b5648', rimL: '#ffb066', rimR: '#ff9c50', beam: ['#ffd9a6', '#ffcc90', '#ffc080'] },
};

const beamMaterial = (color: string): ShaderMaterial => new ShaderMaterial({
  uniforms: { tint: { value: new Color(color) }, power: { value: 1 } },
  vertexShader: `varying vec3 vN; varying vec3 vP; varying float vL;
    void main(){ vL = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform vec3 tint; uniform float power; varying vec3 vN; varying vec3 vP; varying float vL;
    void main(){ float edge = abs(dot(normalize(vN), normalize(-vP))); float a = pow(edge, 2.4) * pow(vL, 1.15) * smoothstep(0.0, 0.3, vL) * smoothstep(0.35, 1.6, -vP.z);
      gl_FragColor = vec4(tint * a * power, 1.0); }`,
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false,
});

export interface Lamp { light: SpotLight | null; beam: Mesh<BufferGeometry, ShaderMaterial>; base: number; group: 'front' | 'back' }

export class Room {
  readonly group = new Group();
  readonly lamps: Lamp[] = [];
  readonly key: SpotLight;
  private readonly rims: { light: SpotLight; base: number }[] = [];
  private readonly crowd: InstancedMesh[];
  private readonly people: { x: number; y: number; z: number; turn: number; size: number; beat: number; arms: number }[] = [];
  private readonly fill: HemisphereLight;

  constructor(scene: Scene, readonly small: boolean, look: Look) {
    scene.background = new Color(small ? '#0a0706' : '#060608');
    scene.fog = new FogExp2(small ? '#120b07' : '#0b0c12', small ? 0.03 : 0.036);
    const metal = new MeshStandardMaterial({ color: '#b6b9bd', roughness: 0.34, metalness: 1 });
    const black = new MeshStandardMaterial({ color: '#151517', roughness: 0.6 });
    const b = new Batch();

    // ----- Floor and walls
    const wood = small ? parquet() : boards();
    wood.repeat.set(small ? 4 : 5, small ? 4 : 5);
    const floor = new MeshStandardMaterial({ map: wood, roughness: small ? 0.42 : 0.5, metalness: 0, envMapIntensity: 0.6 });
    const deck = new Mesh(new PlaneGeometry(12, 7.2), floor);
    deck.rotation.x = -Math.PI / 2;
    deck.position.set(0, 0, -1.1);
    deck.receiveShadow = true;
    this.group.add(deck);
    b.box(black, 12, 1, 0.1, place(0, -0.5, 2.55));
    b.box(metal, 12, 0.045, 0.05, place(0, -0.015, 2.53));
    if (small) {
      const map = bricks();
      map.repeat.set(9, 4);
      const wall = new Mesh(new PlaneGeometry(14, 6), new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.5, roughness: 0.95 }));
      wall.position.set(0, 3, -3.1);
      wall.receiveShadow = true;
      this.group.add(wall);
      for (const q of [-1, 1]) {
        const side = wall.clone();
        side.position.set(q * 4.9, 3, 1.8);
        side.rotation.y = -q * 1.32;
        this.group.add(side);
      }
      this.strings();
      const carpet = new Mesh(new PlaneGeometry(4.6, 3), new MeshStandardMaterial({ map: rug(), roughness: 1 }));
      carpet.material.map!.repeat.set(1, 1);
      carpet.rotation.set(-Math.PI / 2, 0, 0);
      carpet.position.set(0.25, 0.006, 0.4);
      carpet.receiveShadow = true;
      this.group.add(carpet);
    } else {
      this.group.add(this.curtain());
      // Loudspeaker towers and dark drapes at the sides.
      const box = new MeshStandardMaterial({ color: '#131316', roughness: 0.8 });
      const cloth = grille('mesh');
      cloth.repeat.set(10, 10);
      const mesh = new MeshStandardMaterial({ map: cloth, roughness: 0.6, metalness: 0.4 });
      for (const s of [-1, 1]) {
        for (const [y, h] of [[0.4, 0.8], [1.22, 0.8], [1.95, 0.62], [2.59, 0.62]]) {
          b.box(box, y > 1.5 ? 0.6 : 0.78, h - 0.02, 0.6, place(s * 4.75, y, 1.35, 0, s * -0.12), 0.015);
          b.box(mesh, y > 1.5 ? 0.54 : 0.72, h - 0.08, 0.01, place(s * 4.75 + s * -0.036, y, 1.65, 0, s * -0.12));
        }
        const side = this.curtain(5);
        side.position.set(s * 5.4, 2.6, -1.2);
        side.rotation.y = -s * Math.PI * 0.42;
        this.group.add(side);
      }
      // Riser for the drums.
      const felt = new MeshStandardMaterial({ color: '#1a1a1d', roughness: 1 });
      b.box(felt, 2.9, 0.4, 2.4, place(0.15, 0.2, -1.95));
      b.box(metal, 2.92, 0.03, 0.03, place(0.15, 0.395, -0.75));
      const carpet = new Mesh(new PlaneGeometry(2.3, 1.9), new MeshStandardMaterial({ map: rug(), roughness: 1 }));
      carpet.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      carpet.position.set(0.15, 0.406, -1.9);
      carpet.receiveShadow = true;
      this.group.add(carpet);
      for (const [z, y] of [[2.1, 4.25], [-2.7, 3.75]] as const) this.truss(b, metal, y, z);
    }

    // ----- Light
    this.fill = new HemisphereLight(look.fill, '#1b120c', small ? 0.5 : 0.55);
    this.group.add(this.fill);
    this.key = new SpotLight(look.front, small ? 30 : 34, 16, small ? 0.62 : 0.62, 0.7, 1.35);
    this.key.position.set(small ? -1.8 : -1.5, small ? 3.4 : 4.15, small ? 3.6 : 4.4);
    this.key.target.position.set(0.4, 0.8, -0.3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 1024);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.camera.near = 1.5;
    this.key.shadow.camera.far = 11;
    this.group.add(this.key, this.key.target);
    const second = new SpotLight(look.front, small ? 11 : 17, 16, 0.72, 0.8, 1.35);
    second.position.set(2.8, small ? 3.2 : 4.1, 3.9);
    second.target.position.set(0.2, 1, -0.4);
    this.group.add(second, second.target);
    this.rims.push({ light: this.key, base: this.key.intensity }, { light: second, base: second.intensity });
    for (const [x, color] of [[-3.1, look.rimL], [3.3, look.rimR]] as const) {
      const rim = new SpotLight(color, small ? 26 : 95, 12, 0.75, 0.8, 1.7);
      rim.position.set(x, small ? 2.9 : 3.7, -2.6);
      rim.target.position.set(x * -0.12, 0.9, 0.9);
      this.group.add(rim, rim.target);
      this.rims.push({ light: rim, base: rim.intensity });
    }
    if (small) {
      const warm = new PointLight('#ffb35c', 5, 6, 1.6);
      warm.position.set(-2.3, 1.55, -1.6);
      this.group.add(warm);
      this.floorLamp(b);
    } else {
      const bounce = new DirectionalLight('#8090b8', 0.25);
      bounce.position.set(0, -1, 4);
      this.group.add(bounce);
      const cans: [number, number, number, P3, string, boolean][] = [
        [-3.6, 4.1, 2.1, [-1.8, 0, 0.2], look.beam[0], true], [-1.2, 4.1, 2.1, [0, 0, 0.6], look.beam[0], true], [1.4, 4.1, 2.1, [1.4, 0, 0.8], look.beam[0], true], [3.7, 4.1, 2.1, [2.6, 0, 0], look.beam[0], true],
        [-3.7, 3.6, -2.7, [-2.4, 0, 1.4], look.beam[1], false], [-2.2, 3.6, -2.7, [-0.8, 0, 1.9], look.beam[1], false], [-0.75, 3.6, -2.7, [-1.3, 0, 1.6], look.beam[1], false],
        [0.95, 3.6, -2.7, [1.6, 0, 1.6], look.beam[2], false], [2.4, 3.6, -2.7, [1.1, 0, 1.9], look.beam[2], false], [3.9, 3.6, -2.7, [2.9, 0, 1.4], look.beam[2], false],
      ];
      for (const [x, y, z, at, color, front] of cans) this.can(b, black, [x, y, z], at, color, front);
    }
    this.group.add(b.build());

    // ----- Crowd
    this.crowd = this.makeCrowd(small);
    scene.add(this.group);
  }

  private curtain(w = 13): Mesh {
    const g = new PlaneGeometry(w, 5.2, w * 20, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, 0.075 * Math.sin(x * 15 + Math.sin(x * 3.1) * 1.4) + 0.04 * Math.sin(x * 6.3));
    }
    g.computeVertexNormals();
    const m = new Mesh(g, new MeshStandardMaterial({ color: '#23181b', roughness: 0.95, side: DoubleSide }));
    m.position.set(0, 2.6, -3.35);
    m.receiveShadow = true;
    return m;
  }

  private truss(b: Batch, metal: MeshStandardMaterial, y: number, z: number): void {
    const s = 0.15;
    for (const [dy, dz] of [[s, s], [s, -s], [-s, s], [-s, -s]]) b.rod(metal, [-5.6, y + dy, z + dz], [5.6, y + dy, z + dz], 0.024, 8);
    for (let i = 0; i < 28; i++) {
      const x = -5.6 + i * 0.4;
      const up = i % 2 ? 1 : -1;
      for (const dz of [s, -s]) b.rod(metal, [x, y - up * s, z + dz], [x + 0.4, y + up * s, z + dz], 0.01, 5);
      b.rod(metal, [x, y - s, z + up * s], [x + 0.4, y - s, z - up * s], 0.01, 5);
    }
  }

  private can(b: Batch, black: MeshStandardMaterial, from: P3, to: P3, color: string, front: boolean): void {
    const way = new Vector3(...to).sub(new Vector3(...from));
    const long = way.length();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), way.clone().normalize());
    const m = new Matrix4().compose(new Vector3(...from), q, new Vector3(1, 1, 1));
    const c = b.at(m);
    c.lathe(black, [[0.0001, 0.17], [0.07, 0.16], [0.1, 0.1], [0.105, -0.13], [0.098, -0.13], [0.094, 0.05]], undefined, 20);
    b.rod(black, [from[0], from[1], from[2]], [from[0], from[1] + 0.2, from[2]], 0.012, 6);
    const lens = new Mesh(new CylinderGeometry(0.093, 0.093, 0.01, 20), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(front ? 2.2 : 3.4), fog: false }));
    lens.applyMatrix4(m.clone().multiply(place(0, -0.09, 0)));
    this.group.add(lens);
    const l = Math.min(long * 0.97, 6.2);
    const cone = new CylinderGeometry(0.09, l * 0.17, l, 40, 1, true);
    cone.translate(0, -l / 2 - 0.1, 0);
    const beam = new Mesh(cone, beamMaterial(color));
    beam.applyMatrix4(m);
    beam.renderOrder = 5;
    this.group.add(beam);
    this.lamps.push({ light: null, beam, base: front ? 0.05 : 0.4, group: front ? 'front' : 'back' });
  }

  /** Warm bulbs along the brick wall. */
  private strings(): void {
    const cord = new Batch();
    const black = new MeshStandardMaterial({ color: '#0c0b0a', roughness: 0.8 });
    const bulbs: Matrix4[] = [];
    for (const [y, sag, from, to] of [[2.95, 0.34, -5, -0.4], [2.95, 0.34, -0.4, 4.6], [2.5, 0.26, -5.4, 0.4], [2.5, 0.26, 0.4, 5.4]] as const) {
      const pts: P3[] = Array.from({ length: 13 }, (_, i): P3 => {
        const u = i / 12;
        return [from + (to - from) * u, y - sag * 4 * u * (1 - u), -2.98 + 0.04 * Math.sin(i)];
      });
      cord.tube(black, pts, 0.006, 5, 40);
      pts.forEach(([x, py, z], i) => { if (i) bulbs.push(place(x, py - 0.05, z)); });
    }
    this.group.add(cord.build('none'));
    const glow = new InstancedMesh(new SphereGeometry(0.03, 12, 10), new MeshBasicMaterial({ color: new Color('#ffc271').multiplyScalar(2.6) }), bulbs.length);
    bulbs.forEach((m, i) => glow.setMatrixAt(i, m));
    this.group.add(glow);
  }

  private floorLamp(b: Batch): void {
    const brass = new MeshStandardMaterial({ color: '#a9843f', roughness: 0.35, metalness: 1 });
    b.lathe(brass, [[0.0001, 0.03], [0.13, 0.02], [0.14, 0]].reverse() as [number, number][], place(-2.3, 0, -1.6));
    b.rod(brass, [-2.3, 0.02, -1.6], [-2.3, 1.5, -1.6], 0.01);
    const shade = new Mesh(new CylinderGeometry(0.13, 0.21, 0.26, 28, 1, true), new MeshStandardMaterial({ color: '#e8c58c', emissive: '#ffae56', emissiveIntensity: 0.9, side: DoubleSide, roughness: 0.9 }));
    shade.position.set(-2.3, 1.55, -1.6);
    this.group.add(shade);
  }

  private makeCrowd(small: boolean): InstancedMesh[] {
    const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number): BufferGeometry => new SphereGeometry(1, 10, 7).applyMatrix4(new Matrix4().makeTranslation(x, y, z).scale(new Vector3(rx, ry, rz)));
    // Seen dark and from behind: head, ears, neck, shoulders, back. They differ in hair.
    const base = (): BufferGeometry[] => [
      ball(0, 1.655, 0.004, 0.073, 0.108, 0.092), ball(0.074, 1.645, 0, 0.012, 0.027, 0.018), ball(-0.074, 1.645, 0, 0.012, 0.027, 0.018), new CylinderGeometry(0.05, 0.066, 0.16, 8).translate(0, 1.52, -0.008),
      ball(0, 1.395, -0.01, 0.15, 0.085, 0.085), ball(0.145, 1.335, 0, 0.082, 0.105, 0.085), ball(-0.145, 1.335, 0, 0.082, 0.105, 0.085), ball(0, 1.18, 0, 0.19, 0.3, 0.12),
      ball(0.225, 1.17, 0.03, 0.05, 0.2, 0.06), ball(-0.225, 1.17, 0.03, 0.05, 0.2, 0.06), new BoxGeometry(0.31, 0.5, 0.19).translate(0, 0.78, 0),
    ];
    const hair: BufferGeometry[][] = [
      [ball(0, 1.7, -0.01, 0.082, 0.085, 0.1)],
      [ball(0, 1.695, -0.012, 0.088, 0.092, 0.106), ball(0, 1.55, -0.055, 0.092, 0.15, 0.055), ball(0.055, 1.52, -0.02, 0.04, 0.12, 0.05), ball(-0.055, 1.52, -0.02, 0.04, 0.12, 0.05)],
      [ball(0, 1.69, -0.012, 0.08, 0.088, 0.1), ball(0, 1.745, -0.075, 0.042, 0.04, 0.042)],
      [ball(0, 1.71, -0.01, 0.112, 0.105, 0.122)],
    ];
    const random = dice('crowd');
    const rows = small ? 3 : 6;
    for (let r = 0; r < rows; r++) {
      const n = small ? 8 : 15;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * (small ? 1.05 : 0.7) + (r % 2) * 0.35 + (random() - 0.5) * 0.3;
        // An aisle for the camera in the middle.
        if (!small && r > 3 && Math.abs(x - 0.3) < 0.55) continue;
        this.people.push({ x, y: small ? -1.42 : -1.06 + r * 0.012, z: (small ? 3.7 : 3.35) + r * (small ? 0.85 : 0.7) + (random() - 0.5) * 0.25, turn: Math.PI + (random() - 0.5) * 0.7, size: 0.93 + random() * 0.15, beat: random(), arms: random() });
      }
    }
    const c = new Color();
    return hair.map((h, k) => {
      const g = mergeGeometries([...base(), ...h].map((p) => {
        const q = p.toNonIndexed();
        p.dispose();
        q.deleteAttribute('uv');
        return q;
      }));
      const mesh = new InstancedMesh(g, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), this.people.filter((_, i) => i % 4 === k).length);
      for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, c.setHSL(random(), 0.3 * random(), 0.012 + 0.03 * random()));
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
  }

  update(m: Moment): void {
    const lively = m.playing * m.mood;
    // Brighter when it goes well, never flashing.
    const level = 0.8 + 0.28 * m.mood * m.playing + 0.12 * m.cheer;
    this.rims.forEach((r, i) => { r.light.intensity = r.base * (i < 2 ? 0.88 + (level - 0.8) * 0.5 : level); });
    for (const l of this.lamps) l.beam.material.uniforms.power.value = l.base * (l.group === 'back' ? level * (0.9 + 0.1 * Math.exp(-m.beat * 2)) : 1);
    const t = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    this.people.forEach((p, i) => {
      const bob = Math.exp(-(((m.beat + p.beat * 0.12) % 1) * 3)) * (this.small ? 0.004 : 0.03) * lively * (0.4 + p.arms);
      const sway = Math.sin((m.count + p.beat) * Math.PI * 0.5) * 0.02 * m.playing;
      q.setFromAxisAngle(up, p.turn + 0.1 * Math.sin(m.now * 0.4 + p.beat * 9));
      t.compose(new Vector3(p.x + sway, p.y - bob, p.z), q, new Vector3(p.size, p.size, p.size));
      this.crowd[i % 4].setMatrixAt(i >> 2, t);
    });
    for (const c of this.crowd) c.instanceMatrix.needsUpdate = true;
  }

  beams(on: boolean): void { for (const l of this.lamps) l.beam.visible = on; }
}

/** Straight or boom microphone stand whose microphone ends at `mouth`, coming from the audience side. */
export function micStand(b: Batch, foot: P3, mouth: P3, boom: boolean): void {
  const chrome = new MeshStandardMaterial({ color: '#222326', roughness: 0.4, metalness: 0.7 });
  const mesh = new MeshStandardMaterial({ color: '#8f9398', roughness: 0.45, metalness: 0.9, bumpMap: tolex(), bumpScale: 0.4 });
  const black = new MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.5 });
  b.lathe(chrome, [[0.0001, 0.03], [0.1, 0.028], [0.135, 0.012], [0.135, 0]].reverse() as [number, number][], place(foot[0], foot[1], foot[2]));
  const tip = new Vector3(...mouth);
  const knee = boom ? new Vector3(foot[0], mouth[1] - 0.18, foot[2]) : new Vector3(foot[0], mouth[1] - 0.17, foot[2]);
  b.rod(chrome, [foot[0], foot[1] + 0.02, foot[2]], [knee.x, knee.y, knee.z], 0.0105);
  b.rod(chrome, [knee.x, knee.y - 0.4, knee.z], [knee.x, knee.y - 0.05, knee.z], 0.014);
  const way = tip.clone().sub(knee).normalize();
  const end = tip.clone().addScaledVector(way, -0.17);
  if (boom) {
    const back = knee.clone().addScaledVector(way, -0.3);
    b.rod(chrome, [back.x, back.y, back.z], [end.x, end.y, end.z], 0.008);
    b.rod(black, [back.x, back.y, back.z], [back.x - way.x * 0.07, back.y - way.y * 0.07, back.z - way.z * 0.07], 0.02);
  }
  const at = (d: number): P3 => [tip.x - way.x * d, tip.y - way.y * d, tip.z - way.z * d];
  b.rod(black, at(0.2), at(0.05), 0.0125, 14, 0.019);
  const m = new Matrix4().makeTranslation(...at(0.028)).multiply(new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way)));
  b.add(mesh, new SphereGeometry(0.0255, 18, 14), m.clone().multiply(new Matrix4().makeScale(1, 1.12, 1)));
  b.lathe(chrome, [[0.0262, -0.004], [0.0272, 0], [0.0262, 0.004]], m, 20);
  b.rod(black, at(0.13), at(0.09), 0.021, 12);
}

export function wedge(b: Batch, m: Matrix4): void {
  const rough = tolex();
  rough.repeat.set(5, 5);
  const cover = new MeshStandardMaterial({ color: '#141416', roughness: 0.85, bumpMap: rough, bumpScale: 0.6 });
  const steel = new MeshStandardMaterial({ color: '#2b2c30', roughness: 0.55, metalness: 0.6 });
  const [w, h, d] = [0.56, 0.34, 0.44];
  // A box with its front leaning back; the speaker looks up at the player (toward -z).
  const g = new BufferGeometry();
  const A = [[-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2], [-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0.09, -d / 2], [-w / 2, 0.09, -d / 2], [-w / 2, h, d / 2 - 0.13], [w / 2, h, d / 2 - 0.13]];
  const quads = [[0, 1, 2, 3], [5, 4, 7, 6], [3, 2, 9, 8], [1, 5, 6, 9], [1, 9, 2, 2], [4, 0, 8, 7], [0, 3, 8, 8], [4, 0, 1, 5]];
  const pos: number[] = [];
  for (const [a, b2, c, e] of quads) for (const i of [a, b2, c, a, c, e]) pos.push(...A[i]);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i], pos[i + 1] + pos[i + 2]] : [])), 2));
  g.computeVertexNormals();
  b.add(cover, g, m);
  const slope = Math.atan2(d - 0.13, h - 0.09);
  b.at(m).box(steel, w - 0.05, Math.hypot(d - 0.13, h - 0.09) - 0.03, 0.012, place(0, (h + 0.09) / 2, -0.065, slope), 0.004);
}

/** A cable lying on the floor in loose curves between two points. */
export function cable(b: Batch, from: P3, to: P3, seed: string, color = '#0c0c0d'): void {
  const random = dice(seed);
  const n = 7;
  const pts: P3[] = Array.from({ length: n + 1 }, (_, i): P3 => {
    const u = i / n;
    const loose = i === 0 || i === n ? 0 : 0.34;
    return [from[0] + (to[0] - from[0]) * u + (random() - 0.5) * loose, i === 0 ? from[1] : i === n ? to[1] : 0.008, from[2] + (to[2] - from[2]) * u + (random() - 0.5) * loose];
  });
  b.tube(new MeshStandardMaterial({ color, roughness: 0.6 }), pts, 0.0045, 6, 70);
}

/** A small board with effect pedals: plain boxes with knobs and a switch, colours from the caller. */
export function pedalboard(b: Batch, m: Matrix4, colors: readonly string[]): void {
  const at = b.at(m);
  const frame = new MeshStandardMaterial({ color: '#17181a', roughness: 0.6 });
  const metal = new MeshStandardMaterial({ color: '#cfd2d4', roughness: 0.25, metalness: 1 });
  const dark = new MeshStandardMaterial({ color: '#101011', roughness: 0.5 });
  const w = Math.max(0.4, colors.length * 0.095 + 0.05);
  at.box(frame, w, 0.02, 0.26, place(0, 0.045, 0, 0.14));
  at.box(frame, w, 0.05, 0.02, place(0, 0.03, -0.12));
  colors.forEach((c, i) => {
    const x = (i - (colors.length - 1) / 2) * 0.095;
    const p = at.at(place(x, 0.078, i % 2 ? 0.02 : -0.03, 0.14));
    p.box(new MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.25 }), 0.072, 0.045, 0.12, undefined, 0.005);
    for (const k of [-0.02, 0.02]) p.add(dark, new CylinderGeometry(0.008, 0.009, 0.014, 10), place(k, 0.029, -0.036));
    p.add(metal, new ConeGeometry(0.009, 0.016, 10), place(0, 0.03, 0.036));
  });
}
