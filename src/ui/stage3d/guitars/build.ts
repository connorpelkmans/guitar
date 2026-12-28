/** A guitar you can put in a scene: shapes from shape.ts, paint from paint.ts, physically based materials. */
import { Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Material } from 'three';
import { outlineOf } from './layout';
import { modelOf, type GuardKind, type GuitarChoice, type GuitarModel, type Hardware } from './models';
import { depth } from './outline';
import { noise, paintBody, paintOf, paintPlank, clamp, type Paint } from './paint';
import { SLOTS, shapeGuitar, type GuitarShape, type Slot } from './shape';

export interface Built {
  /** Metres. Origin at the bridge, x toward the headstock, y toward the low strings, z out of the front. */
  group: Group;
  model: GuitarModel;
  shape: GuitarShape;
  dispose(): void;
}

function texture(data: Uint8Array<ArrayBuffer>, w: number, h: number, repeat = false): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const METALS: Record<Hardware, { color: string; roughness: number; metalness: number }> = {
  nickel: { color: '#d9d8d4', roughness: 0.17, metalness: 1 },
  gold: { color: '#d8ab55', roughness: 0.2, metalness: 1 },
  black: { color: '#1b1b1d', roughness: 0.34, metalness: 0.75 },
};
export const GUARDS: Record<GuardKind, { name: string; color: string }> = {
  white: { name: 'White', color: '#efece2' }, black: { name: 'Black', color: '#0d0d0e' }, mint: { name: 'Mint Green', color: '#d5dfc8' }, cream: { name: 'Cream', color: '#e6d5a6' },
  tortoise: { name: 'Tortoiseshell', color: '#6e2a16' }, pearl: { name: 'White Pearl', color: '#e9e8e4' }, clear: { name: 'Clear', color: '#ffffff' }, none: { name: 'None', color: '#000000' },
};
export const HARDWARE: Record<Hardware, string> = { nickel: 'Nickel', gold: 'Gold', black: 'Black' };

function guardTexture(kind: 'tortoise' | 'pearl'): DataTexture {
  const n = 256;
  const d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 4;
    const a = noise(i * 0.045 + 3, j * 0.045) * 0.6 + noise(i * 0.11, j * 0.11 + 7) * 0.4;
    if (kind === 'tortoise') {
      const t = clamp((a - 0.36) * 3.6);
      const r = noise(i * 0.09 + 20, j * 0.09);
      d[o] = 34 + t * (70 + 66 * r);
      d[o + 1] = 15 + t * (24 + 44 * r * r);
      d[o + 2] = 9 + t * (13 + 12 * r);
    } else {
      const t = Math.abs(((a * 4.5) % 1) - 0.5) * 2;
      d[o] = 214 + 34 * t;
      d[o + 1] = 213 + 34 * t;
      d[o + 2] = 208 + 38 * t;
    }
    d[o + 3] = 255;
  }
  return texture(d, n, n, true);
}

function lacquer(p: Paint, map: DataTexture | null, color?: string): MeshPhysicalMaterial {
  const sparkle = p.look === 'Sparkle';
  return new MeshPhysicalMaterial({
    map, color: color ?? '#ffffff', metalness: p.metal ?? 0,
    roughness: p.matte ? 0.62 : sparkle ? 0.3 : p.metal ? 0.36 : p.worn ? 0.5 : 0.42,
    clearcoat: p.matte ? 0 : p.worn ? 0.35 : 1, clearcoatRoughness: p.worn ? 0.3 : 0.035, envMapIntensity: 1,
  });
}

/** Builds the model in its colours. `size` is the width of the paint texture. */
export function buildGuitar(choice: GuitarChoice, size = 768): Built {
  const model = modelOf(choice.model);
  const paint = paintOf(choice.paint);
  const shape = shapeGuitar(model, choice);
  const line = outlineOf(model);
  const [x0, y0, w, h] = shape.area;
  const area = { x0, y0, w, h, depth: (x: number, y: number) => depth(line, x, y) };
  const th = Math.round((size * h) / w / 4) * 4;
  const front = texture(paintBody(paint, area, size, th), size, th);
  const hasBack = !!paint.back || (!!paint.wood && paint.clear);
  const back = paint.back ? texture(paintBody(paint, area, size / 2, Math.round(th / 2), true), size / 2, Math.round(th / 2)) : front;
  const neckTint = model.neck === 'mahogany' && paint.back?.tint ? paint.back.tint : undefined;
  const neckTex = texture(paintPlank(model.neck, 768, 96, 480, 70, neckTint ? lighten(neckTint) : undefined), 768, 96, true);
  const boardTex = texture(paintPlank(model.board, 768, 96, 480, 64), 768, 96, true);
  const metal = new MeshStandardMaterial(METALS[choice.hardware]);
  const guardKind = choice.guard === 'none' ? 'black' : choice.guard;
  const patterned = guardKind === 'tortoise' || guardKind === 'pearl';
  const guardMap = patterned ? guardTexture(guardKind) : null;
  if (guardMap) guardMap.repeat.set(1 / 150, 1 / 150);
  const agedWhite = choice.guard === 'cream' ? '#e8d6a4' : choice.guard === 'mint' ? '#ece6cf' : '#ece7d8';
  const edgeColor = paint.colors[paint.colors.length - 1];
  const headFace: Material = model.headFace === 'neck'
    ? new MeshPhysicalMaterial({ map: neckTex, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.1 })
    : model.headFace === 'black' || (paint.wood && paint.clear && !['Sunburst'].includes(paint.look))
      ? new MeshPhysicalMaterial({ color: '#0b0a0a', roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05 })
      : lacquer(paint, null, edgeColor);
  const materials: Record<Slot, Material> = {
    front: lacquer(paint, front),
    side: lacquer(paint.back && hasBack ? { ...paint, metal: 0 } : paint, back),
    back: lacquer(paint.back && hasBack ? { ...paint, metal: 0 } : paint, back),
    headFace,
    neck: new MeshPhysicalMaterial({ map: neckTex, roughness: 0.46, clearcoat: model.neck === 'mahogany' ? 0.8 : 0.35, clearcoatRoughness: 0.18 }),
    board: new MeshStandardMaterial({ map: boardTex, roughness: model.board === 'neck' ? 0.35 : 0.58 }),
    metal,
    fret: new MeshStandardMaterial({ color: '#dcdad3', roughness: 0.22, metalness: 1 }),
    string: new MeshStandardMaterial({ color: '#e6e4de', roughness: 0.28, metalness: 1 }),
    wound: new MeshStandardMaterial({ color: model.family === 'Acoustic' ? '#c99a5e' : '#c9c5bd', roughness: 0.4, metalness: 1 }),
    black: new MeshPhysicalMaterial({ color: '#101011', roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    light: new MeshPhysicalMaterial({ color: agedWhite, roughness: 0.36, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
    guard: new MeshPhysicalMaterial({ map: guardMap, color: patterned ? '#ffffff' : GUARDS[guardKind].color, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.08 }),
    inlay: new MeshPhysicalMaterial({ color: model.inlay === 'black-dots' || (model.board === 'neck' && model.inlay === 'offset-dots') ? '#151413' : '#e9e6da', roughness: 0.25, iridescence: 0.35, clearcoat: 0.4 }),
    hole: new MeshStandardMaterial({ color: '#050404', roughness: 1 }),
    binding: new MeshPhysicalMaterial({ color: model.binding ?? '#efe3c0', roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    knob: new MeshPhysicalMaterial({ color: model.knob === 'skirt' ? agedWhite : model.knob === 'bell' || choice.hardware === 'black' ? '#111112' : '#c08a34', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 }),
    wood: new MeshStandardMaterial({ map: boardTex, roughness: 0.6 }),
    foil: new MeshStandardMaterial({ color: '#c9b991', roughness: 0.45, metalness: 0.9 }),
  };
  const group = new Group();
  group.name = 'guitar';
  for (const slot of SLOTS) {
    const part = shape.parts[slot];
    if (!part.pos.length) continue;
    const mesh = new Mesh(part.geometry(), materials[slot]);
    mesh.name = slot;
    mesh.castShadow = !['string', 'wound', 'inlay', 'hole', 'fret', 'foil'].includes(slot);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.scale.setScalar(0.001);
  return {
    group, model, shape,
    dispose() {
      group.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
      for (const m of Object.values(materials)) m.dispose();
      for (const t of new Set([front, back, neckTex, boardTex, guardMap])) t?.dispose();
    },
  };
}

const lighten = (hex: string): string => {
  const c = new Color(hex);
  c.convertLinearToSRGB();
  const k = 1.15 / Math.max(c.r, c.g, c.b);
  return `#${[c.r, c.g, c.b].map((v) => Math.round(clamp(v * k) * 255).toString(16).padStart(2, '0')).join('')}`;
};
