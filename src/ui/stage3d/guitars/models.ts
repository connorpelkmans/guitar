/** Every guitar as plain data: real proportions, our own names and headstocks. Millimetres from the bridge. */
import type { BodyShape } from './bodies';
import { mirror, type Knot } from './outline';
import type { WoodKind } from './paint';

export type PickupKind = 'single' | 'chrome-single' | 'plate-single' | 'humbucker' | 'zebra' | 'covered' | 'p90' | 'soap' | 'mini' | 'wide' | 'lipstick' | 'foil' | 'active' | 'split-bass' | 'jazz-bass' | 'big-bass';
export type BridgeKind = 'tremolo' | 'hardtail' | 'ashtray' | 'stop' | 'wrap' | 'trapeze' | 'roller' | 'floating' | 'locking' | 'headless' | 'pins' | 'bass';
export type HeadKind = 'six' | 'six-reverse' | 'three' | 'three-slim' | 'three-wide' | 'pointed' | 'vee' | 'hook' | 'four-two' | 'slotted' | 'none' | 'four' | 'two-two';
export type Inlay = 'dots' | 'black-dots' | 'blocks' | 'trapezoids' | 'halves' | 'triangles' | 'sharks' | 'offset-dots' | 'none';
export type GuardKind = 'white' | 'black' | 'mint' | 'cream' | 'tortoise' | 'pearl' | 'clear' | 'none';
export type Hardware = 'nickel' | 'gold' | 'black';

export interface Control {
  kind: 'knob' | 'toggle' | 'blade' | 'jack' | 'cup' | 'slide';
  x: number;
  y: number;
  /** Degrees. */
  turn?: number;
}

export interface GuitarModel {
  id: string;
  name: string;
  inspired: string;
  about: string;
  family: 'Solid Body' | 'Semi-Hollow' | 'Hollow Body' | 'Acoustic' | 'Bass';
  body: BodyShape;
  thick: number;
  /** Radius of the rounded edge. */
  edge: number;
  /** How far the top rises from the rim to the middle. */
  arch?: number;
  /** Cut away where the forearm and the ribs rest. */
  contour?: boolean;
  binding?: string;
  holes?: 'f' | 'cat' | 'round';
  scale: number;
  frets: number;
  nut: number;
  board: Extract<WoodKind, 'rosewood' | 'ebony' | 'neck'>;
  inlay: Inlay;
  neck: Extract<WoodKind, 'neck' | 'mahogany'>;
  /** The board has a light edge. */
  boardBinding?: boolean;
  head: HeadKind;
  headFace: 'neck' | 'paint' | 'black';
  /** Height of the strings over the body at the bridge. */
  height: number;
  /** How far the neck leans back, degrees. */
  lean: number;
  pickups: { x: number; kind: PickupKind; turn?: number }[];
  bridge: BridgeKind;
  guard?: { outline: Knot[]; float?: boolean; kinds: GuardKind[] };
  controls: Control[];
  knob: 'dome' | 'speed' | 'hat' | 'skirt' | 'bell';
  hardware: Hardware[];
  /** Where the strap goes at the neck end. */
  strap?: [number, number];
  paints: string[];
  strings?: number;
}

/** Headstocks, measured from the nut. Posts from the lowest string to the highest; `side` is where the button sits. */
export interface Head {
  outline: Knot[];
  posts: { u: number; y: number; side: 1 | -1 }[];
  /** Degrees it leans back. */
  angle: number;
  thick: number;
}
const inline = (u0: number, du: number, y0: number, dy: number, side: 1 | -1, n = 6): Head['posts'] => Array.from({ length: n }, (_, i) => ({ u: u0 + du * i, y: y0 - dy * i, side }));
const pairs = (us: readonly number[], y0: number, grow: number): Head['posts'] => [
  ...us.map((u, i) => ({ u, y: y0 + grow * i, side: 1 as const })),
  ...[...us].reverse().map((u, i) => ({ u, y: -(y0 + grow * (us.length - 1 - i)), side: -1 as const })),
];
export const HEADS: Record<Exclude<HeadKind, 'none'>, Head> = {
  six: { angle: 0, thick: 14, posts: inline(36, 25, 19, 6.6, 1), outline: [[0, 21.5, 'c'], [12, 22.5], [24, 31], [38, 33], [90, 20], [150, 4], [172, -3], [186, -14], [187, -30], [174, -41], [154, -42], [136, -36], [112, -36], [76, -35], [40, -28], [16, -22.5], [0, -21.5, 'c']] },
  'six-reverse': { angle: 0, thick: 14, posts: [...inline(36, 25, 19, 6.6, 1)].reverse().map((p) => ({ u: p.u, y: -p.y, side: -1 as const })), outline: [[0, 21.5, 'c'], [16, 22.5], [40, 28], [76, 35], [112, 36], [136, 36], [154, 42], [174, 41], [187, 30], [186, 14], [172, 3], [150, -4], [90, -20], [38, -33], [24, -31], [12, -22.5], [0, -21.5, 'c']] },
  three: { angle: 13, thick: 14, posts: pairs([44, 81, 118], 25, 2.5), outline: mirror([[0, 21.5, 'c'], [14, 23], [30, 33], [70, 38], [130, 43], [158, 45, 'c', 8], [168, 30], [163, 14], [170, 5]]) },
  'three-slim': { angle: 11, thick: 13, posts: pairs([38, 72, 106], 20, -1.5), outline: mirror([[0, 21.5, 'c'], [14, 23], [28, 31], [70, 32], [120, 29], [146, 26, 'c', 9], [150, 12], [160, 3]]) },
  'three-wide': { angle: 13, thick: 14, posts: pairs([46, 84, 122], 27, 4), outline: mirror([[0, 21.5, 'c'], [14, 23], [32, 34], [74, 41], [128, 50], [152, 55, 'c', 7], [166, 40], [176, 18], [172, 6]]) },
  pointed: { angle: 10, thick: 13, posts: inline(34, 24, 18, 6.3, 1), outline: [[0, 21, 'c'], [14, 22], [26, 32], [38, 32], [168, -4, 'c', 6], [196, -36, 'c', 4], [168, -36], [120, -30], [60, -27], [16, -22], [0, -21, 'c']] },
  vee: { angle: 13, thick: 14, posts: pairs([40, 76, 112], 24, -4.5), outline: mirror([[0, 21.5, 'c'], [12, 22.5], [26, 35, 'c', 6], [140, 23, 'c', 6], [172, 5, 'c', 4]]) },
  hook: { angle: 10, thick: 14, posts: inline(36, 25, 18, 5.4, 1), outline: [[0, 21.5, 'c'], [12, 22.5], [24, 32], [40, 33], [152, 9], [170, 10], [192, 20, 'c', 8], [202, -2], [190, -26], [166, -36], [110, -33], [50, -29], [16, -22.5], [0, -21.5, 'c']] },
  'four-two': { angle: 0, thick: 14, posts: [...inline(38, 27, 19, 6.4, 1, 4), { u: 98, y: -14, side: -1 }, { u: 64, y: -20, side: -1 }], outline: [[0, 21.5, 'c'], [12, 22.5], [24, 32], [40, 33], [90, 22], [130, 13], [152, 6, 'c', 9], [158, -12], [142, -28], [110, -31], [70, -36], [30, -33], [14, -23], [0, -21.5, 'c']] },
  slotted: { angle: 12, thick: 18, posts: pairs([46, 84, 122], 17, 0), outline: mirror([[0, 22.5, 'c'], [14, 24], [26, 34], [70, 35], [140, 36], [166, 37, 'c', 7], [176, 20], [170, 6]]) },
  four: { angle: 0, thick: 15, posts: inline(46, 42, 17, 9.5, 1, 4), outline: [[0, 20, 'c'], [14, 21], [28, 34], [44, 36], [110, 20], [180, 1], [204, -8], [220, -22], [218, -42], [200, -52], [176, -50], [152, -44], [110, -42], [60, -35], [18, -21.5], [0, -20, 'c']] },
  'two-two': { angle: 11, thick: 15, posts: pairs([54, 104], 27, 4), outline: mirror([[0, 20, 'c'], [16, 22], [34, 40], [80, 46], [134, 52, 'c', 10], [156, 34], [164, 8]]) },
};

const S_GUARD: Knot[] = [
  [205, 29, 'c'], [205, 47], [221, 70], [248, 84], [281, 99, 'c', 8], [262, 119], [222, 126], [180, 117], [138, 98], [98, 82], [62, 74], [34, 66], [25, 50], [24, 32, 'c', 4], [24, -36, 'c', 6], [-8, -44], [-46, -62], [-82, -86], [-92, -106], [-82, -124], [-56, -126], [-14, -113], [30, -99], [66, -92], [98, -93],
  [134, -103], [174, -120], [214, -131], [240, -127], [249, -113], [232, -99], [206, -80], [187, -58], [183, -29, 'c'],
];
const S_KNOBS: Control[] = [{ kind: 'knob', x: 26, y: -64 }, { kind: 'knob', x: -14, y: -84 }, { kind: 'knob', x: -50, y: -101 }, { kind: 'blade', x: 74, y: -76, turn: -28 }, { kind: 'cup', x: -100, y: -127, turn: 24 }];
const GIBSON_KNOBS: Control[] = [{ kind: 'knob', x: -10, y: -82 }, { kind: 'knob', x: -62, y: -98 }, { kind: 'knob', x: -30, y: -120 }, { kind: 'knob', x: -84, y: -134 }];

export const MODELS: readonly GuitarModel[] = [
  {
    id: 'meridian', name: 'Meridian', inspired: 'Inspired by the 1950s double-cut bolt-on with three single-coils.', about: 'Bright, glassy and good at almost everything.',
    family: 'Solid Body', body: 's', thick: 45, edge: 11, contour: true, scale: 648, frets: 22, nut: 42, board: 'rosewood', inlay: 'dots', neck: 'neck', head: 'six', headFace: 'neck', height: 11, lean: 0,
    pickups: [{ x: 160, kind: 'single' }, { x: 98, kind: 'single' }, { x: 40, kind: 'single', turn: 9 }], bridge: 'tremolo', guard: { outline: S_GUARD, kinds: ['white', 'mint', 'black', 'tortoise', 'pearl'] },
    controls: S_KNOBS, knob: 'skirt', hardware: ['nickel', 'gold', 'black'],
    paints: ['burst3', 'black', 'white', 'candy-red', 'lake', 'sky', 'coral', 'mint', 'pink', 'burst2', 'racing-blue', 'worn-burst', 'worn-black', 'sparkle-gold'],
  },
  {
    id: 'ranger', name: 'Ranger', inspired: 'Inspired by the first mass-made solid body, a slab of ash with a single cutaway.', about: 'Snappy and direct. Country, blues, punk.',
    family: 'Solid Body', body: 't', thick: 45, edge: 4, scale: 648, frets: 21, nut: 42, board: 'neck', inlay: 'black-dots', neck: 'neck', head: 'six', headFace: 'neck', height: 11, lean: 0,
    pickups: [{ x: 158, kind: 'chrome-single' }, { x: 36, kind: 'plate-single', turn: 14 }], bridge: 'ashtray',
    guard: { outline: [[205, 29, 'c'], [204, 80], [199, 118], [180, 138], [150, 142], [116, 130], [88, 108], [72, 78], [68, 42, 'c', 5], [68, -52, 'c', 5], [78, -78], [100, -100], [134, -110], [172, -108], [204, -99], [192, -76], [183, -52], [181, -29, 'c']], kinds: ['black', 'white', 'cream', 'tortoise', 'mint'] },
    controls: [{ kind: 'slide', x: -28, y: -98 }], knob: 'dome', hardware: ['nickel', 'gold', 'black'],
    paints: ['butterscotch', 'ash', 'white-clear', 'burst2', 'black', 'candy-red', 'seafoam', 'sky', 'red', 'worn-blonde', 'worn-white', 'copper', 'sparkle-silver'],
  },
  {
    id: 'regent', name: 'Regent', inspired: 'Inspired by the late-1950s carved-top single-cut with two humbuckers.', about: 'Thick, warm, long sustain. Rock and blues.',
    family: 'Solid Body', body: 'single', thick: 50, edge: 5, arch: 13, binding: '#efe3c0', scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'trapezoids', neck: 'mahogany', boardBinding: true, head: 'three', headFace: 'black', height: 27, lean: 3.4,
    pickups: [{ x: 148, kind: 'covered' }, { x: 48, kind: 'covered' }], bridge: 'stop',
    guard: { outline: [[174, -30, 'c', 3], [68, -30, 'c', 6], [62, -72, 'c', 12], [108, -74], [150, -60], [172, -46, 'c', 6]], float: true, kinds: ['cream', 'black', 'none'] },
    controls: [...GIBSON_KNOBS, { kind: 'toggle', x: 206, y: 80 }, { kind: 'jack', x: -122, y: -150 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [238, 104],
    paints: ['cherryburst', 'honeyburst', 'lemonburst', 'tobaccoburst', 'goldtop', 'black', 'white', 'charcoalburst', 'flame-red', 'flame-blue', 'flame-amber', 'worn-cherry', 'emerald'],
  },
  {
    id: 'ember', name: 'Ember', inspired: 'Inspired by the thin, two-horned mahogany guitars of the 1960s.', about: 'Light, growling and easy up the neck.',
    family: 'Solid Body', body: 'twin', thick: 34, edge: 3, scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'trapezoids', neck: 'mahogany', boardBinding: true, head: 'three', headFace: 'black', height: 15, lean: 1.8,
    pickups: [{ x: 148, kind: 'covered' }, { x: 48, kind: 'covered' }], bridge: 'stop',
    guard: { outline: [[202, 29, 'c', 3], [206, 50], [190, 74], [158, 74], [128, 56], [104, 45, 'c', 5], [104, -45, 'c', 5], [70, -52], [32, -66], [28, -92], [64, -96], [110, -94], [152, -96], [186, -82], [204, -56], [200, -29, 'c', 3]], kinds: ['black', 'white', 'tortoise', 'none'] },
    controls: [{ kind: 'knob', x: -12, y: -82 }, { kind: 'knob', x: -58, y: -96 }, { kind: 'knob', x: -34, y: -122 }, { kind: 'knob', x: -80, y: -134 }, { kind: 'toggle', x: 44, y: -84 }, { kind: 'jack', x: -110, y: -118 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [190, 60],
    paints: ['cherry', 'walnut', 'black', 'white', 'worn-cherry', 'lake', 'silver', 'emerald', 'mahogany', 'yellow', 'matte-black', 'candy-red'],
  },
  {
    id: 'boulevard', name: 'Boulevard', inspired: 'Inspired by the 1958 thin-body semi-hollow with rounded horns.', about: 'Woody and open, from jazz to loud blues.',
    family: 'Semi-Hollow', body: 'semi', thick: 45, edge: 3.5, arch: 9, binding: '#efe3c0', holes: 'f', scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'dots', neck: 'mahogany', boardBinding: true, head: 'three', headFace: 'black', height: 23, lean: 3,
    pickups: [{ x: 148, kind: 'covered' }, { x: 48, kind: 'covered' }], bridge: 'stop',
    guard: { outline: [[202, -30, 'c', 3], [40, -30, 'c', 5], [28, -72, 'c', 14], [90, -78], [160, -72], [200, -50, 'c', 8]], float: true, kinds: ['black', 'cream', 'tortoise', 'none'] },
    controls: [{ kind: 'knob', x: -70, y: -92 }, { kind: 'knob', x: -116, y: -104 }, { kind: 'knob', x: -78, y: -138 }, { kind: 'knob', x: -124, y: -148 }, { kind: 'toggle', x: -38, y: -152 }, { kind: 'jack', x: -154, y: -122 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [213, 58],
    paints: ['cherry', 'burst2', 'vintageburst', 'maple', 'black', 'walnut', 'white', 'tobaccoburst', 'flame-natural', 'lake', 'burgundy', 'worn-cherry'],
  },
  {
    id: 'breaker', name: 'Breaker', inspired: 'Inspired by the offset-waist surf guitars of the early 1960s.', about: 'Percussive and splashy. Surf, indie, noise.',
    family: 'Solid Body', body: 'offset', thick: 44, edge: 11, contour: true, scale: 648, frets: 21, nut: 42, board: 'rosewood', inlay: 'dots', neck: 'neck', head: 'six', headFace: 'paint', height: 12, lean: 0.4,
    pickups: [{ x: 156, kind: 'wide' }, { x: 44, kind: 'wide' }], bridge: 'floating',
    guard: { outline: [[204, 29, 'c'], [206, 50], [226, 74], [258, 88], [280, 104, 'c', 9], [250, 128], [204, 130], [158, 116], [112, 98], [66, 86], [28, 76], [20, 52], [20, -44, 'c', 8], [-22, -56], [-64, -78], [-84, -104], [-74, -130], [-40, -138], [6, -128], [52, -112], [100, -101], [150, -106], [196, -122], [232, -130], [248, -116], [226, -96], [202, -76], [188, -54], [184, -29, 'c']], kinds: ['tortoise', 'white', 'mint', 'black', 'pearl'] },
    controls: [{ kind: 'knob', x: -10, y: -88 }, { kind: 'knob', x: -48, y: -106 }, { kind: 'toggle', x: 214, y: -112 }, { kind: 'slide', x: 196, y: 104, turn: 20 }], knob: 'skirt', hardware: ['nickel', 'gold', 'black'],
    paints: ['burst3', 'white', 'sky', 'mint', 'candy-red', 'lake', 'coral', 'silver', 'navy', 'black', 'worn-mint', 'racing-red', 'sparkle-blue'],
  },
  {
    id: 'vector', name: 'Vector 24', inspired: 'Inspired by the hot-rodded metal guitars of the 1980s.', about: '24 frets, locking tremolo, made for speed.',
    family: 'Solid Body', body: 'super', thick: 40, edge: 8, contour: true, scale: 648, frets: 24, nut: 43, board: 'ebony', inlay: 'sharks', neck: 'neck', head: 'pointed', headFace: 'paint', height: 11, lean: 0.4,
    pickups: [{ x: 130, kind: 'humbucker' }, { x: 85, kind: 'single' }, { x: 40, kind: 'humbucker' }], bridge: 'locking',
    controls: [{ kind: 'knob', x: 6, y: -76 }, { kind: 'knob', x: -40, y: -96 }, { kind: 'blade', x: 66, y: -80, turn: -24 }, { kind: 'jack', x: -96, y: -128 }], knob: 'dome', hardware: ['black', 'nickel', 'gold'],
    paints: ['black', 'snow', 'candy-orange', 'candy-green', 'purple', 'quilt-purple', 'flame-black', 'oceanburst', 'tape', 'bars', 'matte-black', 'orange', 'matte-army'],
  },
  {
    id: 'heron', name: 'Heron', inspired: 'Inspired by modern boutique double-cuts with figured maple tops.', about: 'Smooth, balanced, polished.',
    family: 'Solid Body', body: 'heron', thick: 45, edge: 4, arch: 10, binding: '#e8cf9a', scale: 635, frets: 22, nut: 43, board: 'rosewood', inlay: 'triangles', neck: 'mahogany', head: 'three-slim', headFace: 'black', height: 19, lean: 2.2,
    pickups: [{ x: 148, kind: 'zebra' }, { x: 46, kind: 'zebra' }], bridge: 'tremolo',
    controls: [{ kind: 'knob', x: 0, y: -82 }, { kind: 'knob', x: -46, y: -102 }, { kind: 'blade', x: 52, y: -78, turn: -26 }, { kind: 'jack', x: -104, y: -130 }], knob: 'speed', hardware: ['nickel', 'gold', 'black'],
    paints: ['flame-blue', 'quilt-green', 'quilt-purple', 'flame-amber', 'flame-red', 'violetburst', 'oceanburst', 'charcoalburst', 'quilt-amber', 'flame-black', 'goldtop', 'koa'],
  },
  {
    id: 'arrow', name: 'Arrow', inspired: 'Inspired by the V-shaped guitar that shocked 1958.', about: 'Loud in every way. Play it standing up.',
    family: 'Solid Body', body: 'v', thick: 38, edge: 3, scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'dots', neck: 'mahogany', head: 'vee', headFace: 'black', height: 15, lean: 2,
    pickups: [{ x: 148, kind: 'humbucker' }, { x: 48, kind: 'humbucker' }], bridge: 'stop',
    guard: { outline: [[186, -30, 'c', 4], [186, -52, 'c', 8], [-128, -168, 'c', 16], [-150, -122, 'c', 14], [-26, -46, 'c', 14], [20, -32, 'c', 6], [180, -30, 'c', 3]], kinds: ['white', 'black', 'none'] },
    controls: [{ kind: 'knob', x: -26, y: -76 }, { kind: 'knob', x: -62, y: -94 }, { kind: 'knob', x: -98, y: -118 }, { kind: 'toggle', x: 118, y: -58 }, { kind: 'jack', x: -122, y: -146 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [196, 50],
    paints: ['black', 'white', 'cherry', 'koa', 'red', 'goldtop', 'silver', 'burst2', 'tape-dark', 'candy-blue', 'matte-white', 'worn-black'],
  },
  {
    id: 'frontier', name: 'Frontier', inspired: 'Inspired by the angular space-age guitars of the late 1950s.', about: 'Big body, big low end. Hard rock.',
    family: 'Solid Body', body: 'angle', thick: 40, edge: 3, scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'dots', neck: 'mahogany', head: 'hook', headFace: 'black', height: 15, lean: 2,
    pickups: [{ x: 148, kind: 'humbucker' }, { x: 48, kind: 'humbucker' }], bridge: 'stop',
    guard: { outline: [[186, -29, 'c', 4], [178, -56, 'c', 10], [214, -104, 'c', 10], [120, -84, 'c', 30], [40, -88], [-20, -100], [-46, -84], [-26, -56], [22, -44, 'c', 6], [30, -30, 'c', 6]], kinds: ['white', 'black', 'none'] },
    controls: [{ kind: 'knob', x: -34, y: -84 }, { kind: 'knob', x: -76, y: -98 }, { kind: 'knob', x: -118, y: -114 }, { kind: 'toggle', x: 192, y: -108 }, { kind: 'jack', x: -140, y: -140 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [188, 76],
    paints: ['koa', 'white', 'black', 'cherry', 'silver', 'red', 'matte-black', 'burst2', 'tape-dark', 'gold', 'navy', 'worn-white'],
  },
  {
    id: 'magnolia', name: 'Magnolia', inspired: 'Inspired by the big hollow-body guitars of 1950s country and rockabilly.', about: 'Twang with a shiver from the vibrato arm.',
    family: 'Hollow Body', body: 'hollow', thick: 62, edge: 3.5, arch: 13, binding: '#f0e2b8', holes: 'f', scale: 625, frets: 22, nut: 43, board: 'ebony', inlay: 'halves', neck: 'neck', boardBinding: true, head: 'three-wide', headFace: 'paint', height: 27, lean: 3.6,
    pickups: [{ x: 146, kind: 'foil' }, { x: 50, kind: 'foil' }], bridge: 'roller',
    guard: { outline: [[202, -31, 'c', 3], [26, -31, 'c', 6], [18, -78, 'c', 16], [90, -86], [158, -76], [200, -54, 'c', 8]], float: true, kinds: ['pearl', 'black', 'cream', 'none'] },
    controls: [{ kind: 'knob', x: -78, y: -118 }, { kind: 'knob', x: -122, y: -132 }, { kind: 'knob', x: 216, y: -108 }, { kind: 'toggle', x: 206, y: 108 }, { kind: 'jack', x: -160, y: -120 }], knob: 'dome', hardware: ['gold', 'nickel', 'black'], strap: [292, 34],
    paints: ['orange', 'flame-amber', 'black', 'green', 'walnut', 'cherry', 'silver', 'sparkle-silver', 'sparkle-green', 'white', 'vintageburst', 'maple'],
  },
  {
    id: 'blueroom', name: 'Blue Room', inspired: 'Inspired by the carved archtops of the big-band years.', about: 'Deep and round. Made for jazz chords.',
    family: 'Hollow Body', body: 'archtop', thick: 76, edge: 3, arch: 16, binding: '#f0e6c8', holes: 'f', scale: 648, frets: 22, nut: 44, board: 'ebony', inlay: 'blocks', neck: 'neck', boardBinding: true, head: 'three-wide', headFace: 'black', height: 31, lean: 4,
    pickups: [{ x: 150, kind: 'covered' }], bridge: 'trapeze',
    guard: { outline: [[204, -32, 'c', 3], [36, -32, 'c', 5], [26, -70, 'c', 14], [96, -80], [160, -72], [202, -52, 'c', 8]], float: true, kinds: ['tortoise', 'black', 'cream', 'none'] },
    controls: [{ kind: 'knob', x: -84, y: -122 }, { kind: 'knob', x: -132, y: -134 }, { kind: 'jack', x: -170, y: -126 }], knob: 'speed', hardware: ['gold', 'nickel', 'black'], strap: [292, 34],
    paints: ['vintageburst', 'spruce', 'maple', 'burst2', 'black', 'cherry', 'walnut', 'tobaccoburst', 'honeyburst', 'white', 'cedar', 'flame-natural'],
  },
  {
    id: 'harbour', name: 'Harbour', inspired: 'Inspired by the chiming semi-hollows of 1960s beat music.', about: 'Jangle. Arpeggios love it.',
    family: 'Semi-Hollow', body: 'crescent', thick: 40, edge: 2.5, holes: 'cat', scale: 628, frets: 22, nut: 42, board: 'rosewood', inlay: 'dots', neck: 'neck', head: 'three-slim', headFace: 'paint', height: 14, lean: 1.4,
    pickups: [{ x: 144, kind: 'mini' }, { x: 50, kind: 'mini' }], bridge: 'trapeze',
    guard: { outline: [[204, -29, 'c', 3], [66, -31, 'c', 4], [40, -44], [-34, -62], [-88, -84], [-112, -116], [-96, -140], [-52, -138], [4, -112], [60, -92], [120, -90], [172, -94], [200, -74, 'c', 8]], kinds: ['white', 'black', 'cream'] },
    controls: [{ kind: 'knob', x: -30, y: -84 }, { kind: 'knob', x: -72, y: -100 }, { kind: 'knob', x: -52, y: -122 }, { kind: 'knob', x: -94, y: -126 }, { kind: 'toggle', x: 158, y: -76 }, { kind: 'jack', x: -146, y: -120 }], knob: 'bell', hardware: ['nickel', 'gold', 'black'], strap: [213, 55],
    paints: ['cherryburst', 'maple', 'black', 'navy', 'walnut', 'white', 'red', 'burst2', 'sky', 'burgundy', 'flame-natural', 'matte-walnut'],
  },
  {
    id: 'orbit', name: 'Orbit', inspired: 'Inspired by today’s headless ergonomic guitars.', about: 'Tiny, light, always in tune. Progressive and clean.',
    family: 'Solid Body', body: 'headless', thick: 42, edge: 9, contour: true, scale: 648, frets: 24, nut: 43, board: 'neck', inlay: 'offset-dots', neck: 'neck', head: 'none', headFace: 'neck', height: 11, lean: 0.2,
    pickups: [{ x: 130, kind: 'active' }, { x: 42, kind: 'active' }], bridge: 'headless',
    controls: [{ kind: 'knob', x: -6, y: -74 }, { kind: 'knob', x: -44, y: -92 }, { kind: 'blade', x: 50, y: -72, turn: -24 }, { kind: 'jack', x: -96, y: -118 }], knob: 'dome', hardware: ['black', 'nickel', 'gold'],
    paints: ['matte-walnut', 'flame-natural', 'quilt-green', 'matte-black', 'matte-white', 'matte-army', 'copper', 'oceanburst', 'violetburst', 'koa', 'ash', 'gunmetal'],
  },
  {
    id: 'comet', name: 'Comet', inspired: 'Inspired by the short-scale student guitars that grunge made famous.', about: 'Small and springy. Easy on short fingers.',
    family: 'Solid Body', body: 'student', thick: 42, edge: 10, contour: true, scale: 610, frets: 22, nut: 41, board: 'rosewood', inlay: 'dots', neck: 'neck', head: 'six', headFace: 'neck', height: 11, lean: 0,
    pickups: [{ x: 146, kind: 'single', turn: -8 }, { x: 42, kind: 'humbucker' }], bridge: 'floating',
    guard: { outline: [[198, 29, 'c'], [199, 48], [216, 68], [246, 82], [262, 98, 'c', 10], [232, 116], [186, 114], [144, 98], [104, 82], [66, 76], [36, 66], [24, 46], [24, -40, 'c', 6], [40, -72], [74, -92], [108, -88], [146, -94], [184, -110], [216, -116], [228, -106], [208, -88], [186, -62], [180, -29, 'c']], kinds: ['white', 'mint', 'tortoise', 'black', 'pearl'] },
    controls: [{ kind: 'slide', x: -26, y: -96, turn: -20 }, { kind: 'toggle', x: 168, y: 92 }, { kind: 'toggle', x: 116, y: 74 }], knob: 'dome', hardware: ['nickel', 'gold', 'black'],
    paints: ['red', 'sky', 'white', 'racing-blue', 'racing-red', 'yellow', 'seafoam', 'black', 'burst3', 'orange', 'worn-mint', 'candy-blue', 'pink'],
  },
  {
    id: 'longhaul', name: 'Longhaul Baritone', inspired: 'Inspired by the long-necked baritones of western soundtracks and modern metal.', about: 'A longer neck for lower, heavier strings.',
    family: 'Solid Body', body: 't', thick: 45, edge: 5, scale: 686, frets: 22, nut: 43, board: 'ebony', inlay: 'offset-dots', neck: 'neck', head: 'four-two', headFace: 'paint', height: 11, lean: 0,
    pickups: [{ x: 158, kind: 'soap' }, { x: 44, kind: 'soap' }], bridge: 'hardtail',
    controls: [{ kind: 'knob', x: -8, y: -86 }, { kind: 'knob', x: -52, y: -100 }, { kind: 'toggle', x: 40, y: -90 }, { kind: 'jack', x: -112, y: -128 }], knob: 'dome', hardware: ['black', 'nickel', 'gold'],
    paints: ['matte-black', 'gunmetal', 'walnut', 'burst2', 'navy', 'ash', 'emerald', 'worn-black', 'copper', 'cream', 'sparkle-gold', 'flame-black'],
  },
  {
    id: 'kestrel', name: 'Kestrel', inspired: 'Inspired by the reversed, neck-through guitars of 1963.', about: 'Bright humbuckers, endless sustain.',
    family: 'Solid Body', body: 'reverse', thick: 38, edge: 3, scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'dots', neck: 'mahogany', head: 'six-reverse', headFace: 'black', height: 14, lean: 1.6,
    pickups: [{ x: 148, kind: 'mini' }, { x: 48, kind: 'mini' }], bridge: 'stop',
    guard: { outline: [[196, -30, 'c', 4], [70, -32, 'c', 6], [66, -78, 'c', 12], [120, -98], [176, -124], [226, -136], [236, -122, 'c', 6], [212, -92], [200, -64, 'c', 6]], kinds: ['white', 'black', 'tortoise', 'none'] },
    controls: [{ kind: 'knob', x: 10, y: -80 }, { kind: 'knob', x: -34, y: -96 }, { kind: 'knob', x: -78, y: -112 }, { kind: 'toggle', x: 96, y: -84 }, { kind: 'jack', x: -118, y: -122 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [200, 80],
    paints: ['burst2', 'cherry', 'white', 'candy-red', 'lake', 'silver', 'gold', 'black', 'walnut', 'emerald', 'worn-cherry', 'coral'],
  },
  {
    id: 'nightowl', name: 'Night Owl', inspired: 'Inspired by the plain, no-nonsense single-cuts of 1950s rock and roll.', about: 'One pickup, one bridge, nothing in the way.',
    family: 'Solid Body', body: 'single', thick: 44, edge: 4, scale: 628, frets: 22, nut: 43, board: 'rosewood', inlay: 'dots', neck: 'mahogany', head: 'three', headFace: 'black', height: 14, lean: 1.6,
    pickups: [{ x: 48, kind: 'p90' }], bridge: 'wrap',
    guard: { outline: [[174, -30, 'c', 3], [172, 32, 'c', 5], [132, 44, 'c', 12], [96, 30, 'c', 6], [96, -34, 'c', 6], [62, -46, 'c', 8], [70, -86, 'c', 14], [116, -86], [160, -76], [180, -50, 'c', 6]], kinds: ['black', 'tortoise', 'white', 'none'] },
    controls: [{ kind: 'knob', x: -36, y: -94 }, { kind: 'knob', x: -84, y: -112 }, { kind: 'jack', x: -122, y: -146 }], knob: 'hat', hardware: ['nickel', 'gold', 'black'], strap: [238, 100],
    paints: ['yellow', 'cherry', 'burst2', 'black', 'cream', 'mahogany', 'worn-black', 'worn-cherry', 'seafoam', 'silver', 'red', 'matte-walnut'],
  },
  {
    id: 'oldmill', name: 'Old Mill', inspired: 'Inspired by the square-shouldered dreadnoughts of folk and bluegrass.', about: 'Acoustic. Strong bass, made for strumming.',
    family: 'Acoustic', body: 'dread', thick: 112, edge: 1.6, binding: '#f3ead0', holes: 'round', scale: 645, frets: 20, nut: 43, board: 'ebony', inlay: 'dots', neck: 'mahogany', head: 'three-slim', headFace: 'black', height: 12, lean: 0.9,
    pickups: [], bridge: 'pins',
    guard: { outline: [[204, -40, 'c', 8], [186, -62], [150, -72], [110, -66], [88, -44, 'c', 4], [62, -60], [50, -92], [72, -112], [112, -108], [152, -98], [188, -92], [206, -72]], kinds: ['tortoise', 'black', 'none'] },
    controls: [], knob: 'dome', hardware: ['nickel', 'gold', 'black'], strap: [303, 34],
    paints: ['spruce', 'cedar', 'vintageburst', 'mahogany', 'koa', 'black', 'cherry', 'walnut', 'white', 'navy', 'burst2', 'tobaccoburst'],
  },
  {
    id: 'willow', name: 'Willow', inspired: 'Inspired by the small-bodied fingerstyle guitars of the 1930s.', about: 'Acoustic. Quick, clear, at home on your lap.',
    family: 'Acoustic', body: 'small', thick: 102, edge: 1.6, binding: '#4a2f1d', holes: 'round', scale: 632, frets: 20, nut: 44, board: 'rosewood', inlay: 'dots', neck: 'mahogany', head: 'slotted', headFace: 'neck', height: 12, lean: 0.9,
    pickups: [], bridge: 'pins', controls: [], knob: 'dome', hardware: ['nickel', 'gold', 'black'], strap: [303, 34],
    paints: ['cedar', 'spruce', 'mahogany', 'koa', 'vintageburst', 'walnut', 'black', 'tobaccoburst', 'cherry', 'emerald', 'burgundy', 'matte-walnut'],
  },
];

export const BASSES: readonly GuitarModel[] = [
  {
    id: 'anchor', name: 'Anchor Bass', inspired: 'Inspired by the split-coil basses that carry most of the records you know.', about: 'The sound of a rhythm section.',
    family: 'Bass', body: 'bass', thick: 44, edge: 11, contour: true, scale: 864, frets: 20, nut: 41, board: 'rosewood', inlay: 'dots', neck: 'neck', head: 'four', headFace: 'neck', height: 13, lean: 0, strings: 4,
    pickups: [{ x: 166, kind: 'split-bass' }, { x: 58, kind: 'jazz-bass' }], bridge: 'bass',
    guard: { outline: [[276, 32, 'c'], [278, 56], [300, 78], [340, 92], [372, 106, 'c', 12], [334, 130], [286, 130], [238, 112], [196, 78], [186, 40, 'c', 8], [126, 40, 'c', 8], [122, -44, 'c', 8], [70, -58], [22, -78], [-16, -104], [-14, -130], [26, -138], [72, -126], [118, -108], [166, -104], [212, -112], [262, -128], [306, -134], [326, -124], [310, -104], [286, -82], [272, -60], [268, -32, 'c']], kinds: ['tortoise', 'white', 'black'] },
    controls: [{ kind: 'knob', x: 54, y: -84 }, { kind: 'knob', x: 16, y: -100 }, { kind: 'knob', x: -4, y: -120 }], knob: 'dome', hardware: ['nickel', 'black'],
    paints: ['burst3', 'white', 'black', 'sky', 'candy-red', 'worn-burst', 'seafoam', 'ash'],
  },
  {
    id: 'foundry', name: 'Foundry Bass', inspired: 'Inspired by the punchy one-humbucker basses of the late 1970s.', about: 'Bright, tight, funky.',
    family: 'Bass', body: 'bass2', thick: 43, edge: 9, contour: true, scale: 864, frets: 21, nut: 41, board: 'neck', inlay: 'black-dots', neck: 'neck', head: 'two-two', headFace: 'neck', height: 13, lean: 0, strings: 4,
    pickups: [{ x: 88, kind: 'big-bass' }], bridge: 'bass',
    controls: [{ kind: 'knob', x: 22, y: -84 }, { kind: 'knob', x: -16, y: -98 }, { kind: 'knob', x: -54, y: -108 }, { kind: 'jack', x: -92, y: -108 }], knob: 'dome', hardware: ['nickel', 'black'],
    paints: ['ash', 'black', 'walnut', 'white', 'burst2', 'red', 'matte-black', 'emerald'],
  },
];
export const modelOf = (id: string): GuitarModel => [...MODELS, ...BASSES].find((m) => m.id === id) ?? MODELS[0];

export interface GuitarChoice {
  model: string;
  paint: string;
  hardware: Hardware;
  guard: GuardKind;
}
export const defaultChoice = (id: string): GuitarChoice => {
  const m = modelOf(id);
  return { model: m.id, paint: m.paints[0], hardware: m.hardware[0], guard: m.guard?.kinds[0] ?? 'none' };
};
/** A stored choice may be older than the list of guitars. */
export function validChoice(c: Partial<GuitarChoice> | null | undefined): GuitarChoice {
  const d = defaultChoice(c?.model ?? 'meridian');
  const m = modelOf(d.model);
  return {
    model: d.model,
    paint: c?.paint && m.paints.includes(c.paint) ? c.paint : d.paint,
    hardware: c?.hardware && m.hardware.includes(c.hardware) ? c.hardware : d.hardware,
    guard: c?.guard && (m.guard?.kinds.includes(c.guard) ?? false) ? c.guard : d.guard,
  };
}

export const GUARDS: Record<GuardKind, { name: string; color: string }> = {
  white: { name: 'White', color: '#efece2' }, black: { name: 'Black', color: '#0d0d0e' }, mint: { name: 'Mint Green', color: '#d5dfc8' }, cream: { name: 'Cream', color: '#e6d5a6' },
  tortoise: { name: 'Tortoiseshell', color: '#6e2a16' }, pearl: { name: 'White Pearl', color: '#e9e8e4' }, clear: { name: 'Clear', color: '#ffffff' }, none: { name: 'None', color: '#000000' },
};
export const HARDWARE: Record<Hardware, string> = { nickel: 'Nickel', gold: 'Gold', black: 'Black' };
