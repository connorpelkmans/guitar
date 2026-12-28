/**
 * Turns avatars of the Microsoft Rocketbox library (MIT licence) into the small files the stage loads.
 *   npx tsx tools/people/convert.ts <clone of microsoft/Microsoft-Rocketbox>
 * Each person becomes public/people/<id>.bin (mesh and bones, see src/ui/stage3d/people/load.ts) and five WebP pictures.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

/** Our name and their folder. */
const PEOPLE: [id: string, folder: string][] = [
  ['kai', 'Male_Adult_09'],
  ['mara', 'Female_Adult_08'],
  ['theo', 'Male_Adult_12'],
  ['robin', 'Female_Adult_13'],
  ['zoe', 'Female_Party_02'],
  ['dre', 'Male_Adult_04'],
  ['finn', 'Male_Adult_11'],
  ['luca', 'Male_Adult_06'],
];

/** Prints we take off the clothes: clean cloth from one place of the 1024-pixel body picture is laid over another. */
const PLAIN: Record<string, [fromX: number, fromY: number, toX: number, toY: number, width: number, height: number][]> = {
  kai: [[446, 180, 446, 542, 156, 160], [462, 794, 546, 794, 92, 66]],
};

const source = resolve(process.argv[2], 'Assets/Avatars/Adults');
const only = process.argv.slice(3);
const out = resolve('public/people');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.route('http://tool.test/**', async (route) => {
  const path = decodeURIComponent(new URL(route.request().url()).pathname);
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>' });
  if (path.startsWith('/three/')) return route.fulfill({ path: resolve('node_modules', path.slice(1)), contentType: 'text/javascript' });
  if (/^\/[\w/]+\/(Export\/\w+\.fbx|Textures\/\w+\.tga)$/.test(path) && existsSync(join(source, path))) return route.fulfill({ path: join(source, path) });
  return route.fulfill({ status: 404, body: '' });
});
// The compiler that runs this file wraps named functions in a helper the page doesn't have.
await page.addInitScript('globalThis.__name = (f) => f');
await page.goto('http://tool.test/');

for (const [id, folder] of PEOPLE.filter(([i]) => !only.length || only.includes(i))) {
  const files = await page.evaluate(async ({ name, plain }) => {
    const THREE = await import('three' as string);
    const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js' as string);
    const { TGALoader } = await import('three/addons/loaders/TGALoader.js' as string);
    const { mergeVertices } = await import('three/addons/utils/BufferGeometryUtils.js' as string);
    const root = await new FBXLoader().loadAsync(`/${name}/Export/${name}.fbx`);
    root.updateMatrixWorld(true);
    let mesh: any = null;
    root.traverse((o: any) => { if (o.isSkinnedMesh) mesh = o; });

    // Bones, parents first, in metres. The mesh is in the same space once its own matrix is applied.
    const bones: any[] = [];
    root.traverse((o: any) => { if (o.isBone) bones.push(o); });
    const at = new Map(bones.map((b, i) => [b.name, i]));
    const skeleton = bones.map((b) => {
      const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3();
      b.matrixWorld.decompose(p, q, s);
      return { name: b.name.replace('Bip01_', '').replace('Bip01', 'Root'), parent: b.parent?.isBone ? at.get(b.parent.name) : -1, p: p.toArray().map((v: number) => +(v / 100).toFixed(5)), q: q.toArray().map((v: number) => +v.toFixed(6)) };
    });
    const order = mesh.skeleton.bones.map((b: any) => at.get(b.name));

    // One material after the other: body, head, hair and lashes.
    const materials: any[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const kindOf = (m: any): number => (/head/.test(m.name) ? 1 : /opacity/.test(m.name) ? 2 : 0);
    let g = mesh.geometry;
    const src: number[][] = [[], [], []];
    for (const grp of g.groups) for (let i = grp.start; i < grp.start + grp.count; i++) src[kindOf(materials[grp.materialIndex])].push(g.index ? g.index.getX(i) : i);
    const flat = new THREE.BufferGeometry();
    const list = src.flat();
    for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]] as const) {
      const a = g.attributes[key];
      const d = new Float32Array(list.length * size);
      list.forEach((v, i) => { for (let k = 0; k < size; k++) d[i * size + k] = a.getComponent(v, k); });
      flat.setAttribute(key, new THREE.BufferAttribute(d, size));
    }
    g = mergeVertices(flat, 1e-4);
    const n = g.attributes.position.count;
    // Where the bind pose stands: the pose the file opens with.
    const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3);
    const v = new THREE.Vector3(); const m = new THREE.Matrix4(); const sum = new THREE.Matrix4(); const nm = new THREE.Matrix3();
    for (let i = 0; i < n; i++) {
      sum.elements.fill(0);
      let total = 0;
      for (let k = 0; k < 4; k++) {
        const w = g.attributes.skinWeight.getComponent(i, k);
        if (!w) continue;
        const j = g.attributes.skinIndex.getComponent(i, k);
        m.multiplyMatrices(mesh.skeleton.bones[j].matrixWorld, mesh.skeleton.boneInverses[j]);
        for (let e = 0; e < 16; e++) sum.elements[e] += m.elements[e] * w;
        total += w;
      }
      for (let e = 0; e < 16; e++) sum.elements[e] /= total;
      sum.multiply(mesh.bindMatrix);
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(sum).divideScalar(100).toArray(pos, i * 3);
      v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm.setFromMatrix4(sum)).normalize().toArray(nor, i * 3);
    }
    const min = [1e9, 1e9, 1e9]; const max = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n * 3; i++) { min[i % 3] = Math.min(min[i % 3], pos[i]); max[i % 3] = Math.max(max[i % 3], pos[i]); }
    const head = { vertices: n, indices: g.index.count, parts: src.map((s) => s.length), min, max, bones: skeleton };
    const json = new TextEncoder().encode(JSON.stringify(head));
    const pad = (json.length + 3) & ~3;
    const bytes = new ArrayBuffer(4 + pad + n * (6 + 4 + 4 + 4 + 4) + g.index.count * 2 + 8);
    const view = new DataView(bytes);
    view.setUint32(0, pad, true);
    new Uint8Array(bytes, 4).set(json);
    new Uint8Array(bytes, 4 + json.length, pad - json.length).fill(32);
    let o = 4 + pad;
    for (let i = 0; i < n * 3; i++, o += 2) view.setUint16(o, Math.round(((pos[i] - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535), true);
    o += o % 4;
    for (let i = 0; i < n; i++, o += 4) for (let k = 0; k < 3; k++) view.setInt8(o + k, Math.round(nor[i * 3 + k] * 127));
    for (let i = 0; i < n; i++, o += 4) { view.setUint16(o, Math.round(Math.min(1, Math.max(0, g.attributes.uv.getX(i))) * 65535), true); view.setUint16(o + 2, Math.round(Math.min(1, Math.max(0, g.attributes.uv.getY(i))) * 65535), true); }
    for (let i = 0; i < n; i++, o += 4) for (let k = 0; k < 4; k++) view.setUint8(o + k, order[g.attributes.skinIndex.getComponent(i, k)]);
    for (let i = 0; i < n; i++, o += 4) for (let k = 0; k < 4; k++) view.setUint8(o + k, Math.round(g.attributes.skinWeight.getComponent(i, k) * 255));
    for (let i = 0; i < g.index.count; i++, o += 2) view.setUint16(o, g.index.getX(i), true);
    const b64 = (b: ArrayBuffer): string => { let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const result: Record<string, string> = { '.bin': b64(bytes.slice(0, o)) };

    const prefix = materials[0].name.split('_')[0];
    for (const [file, tga, size, quality] of [['-body.webp', 'body_color', 1024, 0.8], ['-head.webp', 'head_color', 1024, 0.84], ['-hair.webp', 'opacity_color', 512, 0.85], ['-body-n.webp', 'body_normal', 768, 0.72], ['-head-n.webp', 'head_normal', 512, 0.74]] as const) {
      const answer = await fetch(`/${name}/Textures/${prefix}_${tga}.tga`);
      // Short hair is painted on the head and has no picture of its own.
      if (!answer.ok) continue;
      const t = new TGALoader().parse(await answer.arrayBuffer());
      const full = new OffscreenCanvas(t.width, t.height);
      const c = full.getContext('2d')!;
      c.putImageData(new ImageData(new Uint8ClampedArray(t.data.buffer, t.data.byteOffset, t.width * t.height * 4), t.width, t.height), 0, 0);
      const small = new OffscreenCanvas(size, Math.round((size * t.height) / t.width));
      const s = small.getContext('2d')!;
      s.imageSmoothingQuality = 'high';
      s.drawImage(full, 0, 0, small.width, small.height);
      if (file === '-body.webp') for (const [fx, fy, tx, ty, w, h] of plain) {
        const patch = new OffscreenCanvas(w, h);
        const k = patch.getContext('2d')!;
        k.filter = 'blur(6px)';
        k.fillRect(12, 12, w - 24, h - 24);
        k.filter = 'none';
        k.globalCompositeOperation = 'source-in';
        k.drawImage(small, fx, fy, w, h, 0, 0, w, h);
        s.drawImage(patch, tx, ty);
      }
      result[file] = b64(await (await small.convertToBlob({ type: 'image/webp', quality })).arrayBuffer());
    }
    result.info = `${n} vertices, ${g.index.count / 3} triangles, parts ${head.parts.map((x) => x / 3).join('/')}, ${skeleton.length} bones, height ${max[1].toFixed(2)} m`;
    return result;
  }, { name: folder, plain: PLAIN[id] ?? [] });
  let size = 0;
  for (const [ext, data] of Object.entries(files)) {
    if (ext === 'info') continue;
    const bytes = Buffer.from(data, 'base64');
    size += bytes.length;
    writeFileSync(join(out, `${id}${ext}`), bytes);
  }
  console.log(id, folder, files.info, `${Math.round(size / 1024)} KB`);
}
await browser.close();
