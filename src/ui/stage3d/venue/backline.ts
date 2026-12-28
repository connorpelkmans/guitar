/** Amplifiers on stage, described as plain data. The Tone screen can hand over any other description. */
import { CylinderGeometry, MeshStandardMaterial, PlaneGeometry } from 'three';
import { Batch, place } from './batch';
import { cloth as woven, grille, tolex } from './textures';

export interface BacklineAmp {
  id: string;
  name: string;
  kind: 'combo' | 'stack' | 'bass';
  /** Outside of the cabinet, metres. */
  width: number;
  height: number;
  depth: number;
  /** Height of a separate top. 0 for a combo. */
  head: number;
  cover: string;
  grille: 'weave' | 'silver' | 'diamond' | 'mesh' | 'oxblood';
  /** Speaker cloth in a colour of its own, instead of one of those. */
  cloth?: { pattern: 'plain' | 'stripe' | 'check' | 'diamond' | 'basket'; colour: string };
  panel: string;
  knobs: number;
  knob: string;
  /** Thin line around the grille. */
  piping?: string;
  corners?: boolean;
  lamp: string;
}

export const BACKLINES: readonly BacklineAmp[] = [
  { id: 'british-stack', name: 'British Stack', kind: 'stack', width: 0.76, height: 0.76, depth: 0.36, head: 0.29, cover: '#121213', grille: 'weave', panel: '#b9975a', knobs: 6, knob: '#1a1a1a', piping: '#d8cfb4', corners: true, lamp: '#ff3a22' },
  { id: 'american-combo', name: 'American Combo', kind: 'combo', width: 0.67, height: 0.6, depth: 0.27, head: 0, cover: '#161617', grille: 'silver', panel: '#111214', knobs: 9, knob: '#0c0c0d', piping: '#aab0b4', corners: true, lamp: '#ff5a2a' },
  { id: 'tweed-combo', name: 'Tweed Combo', kind: 'combo', width: 0.6, height: 0.57, depth: 0.26, head: 0, cover: '#a5823f', grille: 'oxblood', panel: '#c9c7c0', knobs: 5, knob: '#1c1613', lamp: '#ff5a2a' },
  { id: 'chime-combo', name: 'Chime Combo', kind: 'combo', width: 0.7, height: 0.56, depth: 0.27, head: 0, cover: '#17161a', grille: 'diamond', panel: '#5b2622', knobs: 8, knob: '#111111', piping: '#c9a85a', lamp: '#ff3a22' },
  { id: 'modern-stack', name: 'Modern Stack', kind: 'stack', width: 0.76, height: 0.76, depth: 0.36, head: 0.27, cover: '#0f0f10', grille: 'mesh', panel: '#2a2c2f', knobs: 8, knob: '#c9ccd0', corners: true, lamp: '#4aa3ff' },
  { id: 'bass-fridge', name: 'Bass Tower', kind: 'bass', width: 0.66, height: 1.18, depth: 0.4, head: 0.27, cover: '#111112', grille: 'weave', panel: '#a9adb0', knobs: 7, knob: '#141414', piping: '#b9bdc0', corners: true, lamp: '#4aff7a' },
];
export const backlineOf = (id: string): BacklineAmp => BACKLINES.find((b) => b.id === id) ?? BACKLINES[0];

/** Adds the amp to a batch, front toward +z, standing on y = 0. Returns its height. */
export function buildAmp(b: Batch, a: BacklineAmp): number {
  const rough = tolex();
  rough.repeat.set(6, 6);
  const cover = new MeshStandardMaterial({ color: a.cover, roughness: 0.78, bumpMap: rough, bumpScale: 0.6 });
  const cloth = a.cloth ? woven(a.cloth.pattern, a.cloth.colour) : grille(a.grille);
  cloth.repeat.set(a.width * (a.grille === 'mesh' ? 12 : 22), a.height * (a.grille === 'mesh' ? 12 : 22));
  const front = new MeshStandardMaterial({ map: cloth, roughness: 0.9, metalness: a.grille === 'mesh' ? 0.5 : 0 });
  const panel = new MeshStandardMaterial({ color: a.panel, roughness: 0.35, metalness: 0.7 });
  const knob = new MeshStandardMaterial({ color: a.knob, roughness: 0.4 });
  const metal = new MeshStandardMaterial({ color: '#c4c6c8', roughness: 0.3, metalness: 1 });
  const line = a.piping ? new MeshStandardMaterial({ color: a.piping, roughness: 0.6 }) : null;
  const lamp = new MeshStandardMaterial({ color: '#200', emissive: a.lamp, emissiveIntensity: 4 });
  const feet = 0.03;
  const cab = (y: number, h: number): void => {
    b.box(cover, a.width, h, a.depth, place(0, y + h / 2, 0), 0.012);
    const controls = a.head === 0 ? 0.1 : 0;
    const gh = h - 0.07 - controls;
    const gy = y + 0.035 + gh / 2;
    b.add(front, new PlaneGeometry(a.width - 0.07, gh), place(0, gy, a.depth / 2 + 0.002));
    if (line) for (const [w, hh, x, yy] of [[a.width - 0.06, 0.005, 0, gh / 2], [a.width - 0.06, 0.005, 0, -gh / 2], [0.005, gh, (a.width - 0.065) / 2, 0], [0.005, gh, -(a.width - 0.065) / 2, 0]]) b.box(line, w, hh, 0.006, place(x, gy + yy, a.depth / 2 + 0.002));
    if (controls) row(y + h - 0.065, a.width - 0.08, 0.062);
    if (a.corners) for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) b.box(metal, 0.036, 0.036, 0.036, place(sx * (a.width / 2 - 0.0165), y + (sy ? h - 0.0165 : 0.0165), sz * (a.depth / 2 - 0.0165)), 0.008);
  };
  const row = (y: number, w: number, h: number): void => {
    b.box(panel, w, h, 0.008, place(0, y, a.depth / 2 + 0.001));
    for (let i = 0; i < a.knobs; i++) b.add(knob, new CylinderGeometry(0.0115, 0.014, 0.02, 14), place(-w * 0.38 + (w * 0.72 * i) / (a.knobs - 1), y, a.depth / 2 + 0.014, Math.PI / 2));
    b.add(lamp, new CylinderGeometry(0.007, 0.007, 0.008, 10), place(w * 0.45, y, a.depth / 2 + 0.008, Math.PI / 2));
  };
  cab(feet, a.height);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rod(knob, [sx * a.width * 0.42, 0, sz * a.depth * 0.36], [sx * a.width * 0.42, feet, sz * a.depth * 0.36], 0.02);
  let top = feet + a.height;
  if (a.head > 0) {
    const y = top + 0.012;
    b.box(cover, a.width * 0.98, a.head, a.depth * 0.7, place(0, y + a.head / 2, 0), 0.012);
    const z = (a.depth * 0.7) / 2;
    b.box(panel, a.width * 0.86, a.head * 0.36, 0.008, place(0, y + a.head * 0.34, z + 0.001));
    b.add(front, new PlaneGeometry(a.width * 0.86, a.head * 0.36), place(0, y + a.head * 0.72, z + 0.003));
    for (let i = 0; i < a.knobs; i++) b.add(knob, new CylinderGeometry(0.0125, 0.015, 0.022, 14), place(-a.width * 0.32 + (a.width * 0.56 * i) / (a.knobs - 1), y + a.head * 0.34, z + 0.014, Math.PI / 2));
    b.add(lamp, new CylinderGeometry(0.008, 0.008, 0.01, 10), place(a.width * 0.37, y + a.head * 0.34, z + 0.008, Math.PI / 2));
    if (line) for (const q of [0.52, 0.92]) b.box(line, a.width * 0.87, 0.004, 0.005, place(0, y + a.head * q, z + 0.002));
    top = y + a.head;
  }
  b.box(knob, 0.2, 0.018, 0.03, place(0, top + 0.012, 0), 0.006);
  return top;
}
