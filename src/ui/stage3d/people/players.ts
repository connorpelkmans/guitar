/** The musicians: everything they do follows from the plans in perform/plan.ts and the time in the piece. */
import { BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { boardWidth, boardZ, fretX, neckDepth, BOARD, stringY, stringZ, stringCount, strapPoints } from '../guitars/layout';
import type { Built } from '../guitars/build';
import type { GuitarModel } from '../guitars/models';
import { ease, holdAt, lastBefore, mouthAt, pickAt, strikeAt, type BassNote, type DrumPlan, type Hit, type Hold, type Piece, type Stroke, type Syllable } from '../perform/plan';
import type { Person } from './load';
import { measure, type Torso } from './measure';
import { Rig } from './rig';

/** What everyone needs to know in a frame. */
export interface Moment {
  /** Position in the piece, seconds at written tempo. */
  t: number;
  /** Real time, seconds: breathing and shifting weight go on in pauses. */
  now: number;
  /** 0 on a beat, up to 1 just before the next. */
  beat: number;
  /** Beats since the start. */
  count: number;
  /** Is music running? 0 to 1, soft. */
  playing: number;
  /** 0 calm to 1 excited. */
  mood: number;
  /** 0 to 1: the piece ended well. */
  cheer: number;
}

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const UP = v(0, 1, 0);

/** Slow, never repeating drift between -1 and 1. */
const drift = (t: number, seed: number): number => Math.sin(t * 0.37 + seed * 1.7) * 0.5 + Math.sin(t * 0.61 + seed * 4.1) * 0.32 + Math.sin(t * 1.03 + seed * 2.3) * 0.18;
/** Down on the beat, slowly up again. */
const nod = (beat: number): number => Math.exp(-beat * 3.2) * Math.sin(Math.min(1, beat * 5) * Math.PI * 0.5);

export abstract class Musician {
  readonly root = new Group();
  readonly rig: Rig;
  readonly torso: Torso;
  protected readonly seed: number;
  /** Where the feet stand and how tall this person is compared with 1.8 m. */
  readonly tall: number;
  private fade = 0;
  private fadeFrom = 0;
  private lastT = 0;

  constructor(readonly person: Person, at: Vector3, facing: number) {
    this.rig = new Rig(person.rest);
    this.torso = measure(person.mesh.geometry.getAttribute('position').array);
    this.seed = person.info.id.charCodeAt(0) + person.info.id.charCodeAt(1) * 0.37;
    this.tall = person.info.height / 1.8;
    this.root.position.copy(at);
    this.root.rotation.y = facing;
    this.root.add(person.mesh);
  }

  /** Turns a point on the stage into this person's space. */
  local(p: Vector3): Vector3 { return this.root.worldToLocal(p.clone()); }

  update(m: Moment): void {
    // After a jump in the music, glide to the new pose.
    if (Math.abs(m.t - this.lastT) > 0.25) this.fadeFrom = m.now;
    this.lastT = m.t;
    this.fade = 1 - ease((m.now - this.fadeFrom) / 0.4);
    this.pose(m);
    const blink = this.blink(m.now);
    this.face(m, blink);
    // Keeping 80 % of the old pose in each frame while fading is smooth at any frame rate near 30.
    this.rig.apply(this.person.bones, this.fade > 0.01 && this.fadeFrom > 0 ? 0.8 * this.fade : 0);
  }
  protected abstract pose(m: Moment): void;
  protected face(_m: Moment, blink: number): void { this.rig.face(0, 0, blink); }

  private blink(now: number): number {
    const every = 3.1 + (this.seed % 1.7);
    const p = (now + this.seed) % every;
    return p < 0.16 ? Math.sin((p / 0.16) * Math.PI) : 0;
  }

  /** Feet, hips and back of someone who stands. */
  protected stand(m: Moment, o: { width?: number; lean?: number; twist?: number; bounce?: number } = {}): void {
    const { rig } = this;
    const weight = drift(m.now, this.seed);
    const beat = nod(m.beat) * m.playing;
    const lively = 0.35 + 0.9 * m.mood;
    const half = o.width ?? 0.15;
    const shift = v(weight * 0.035, -0.022 - 0.014 * beat * lively * (o.bounce ?? 1), 0.01 * drift(m.now * 1.3, this.seed + 3));
    rig.reset(shift);
    const breath = Math.sin(m.now * 1.55 + this.seed);
    const sway = Math.sin((m.count * Math.PI) / 2) * 0.03 * m.playing * lively;
    rig.spine((o.lean ?? 0.05) + 0.008 * breath + 0.03 * beat * lively, -weight * 0.045 + sway, (o.twist ?? 0) + 0.05 * drift(m.now * 0.8, this.seed + 9));
    this.feet(half, m, beat);
  }

  private feet(half: number, m: Moment, beat: number): void {
    const { rig } = this;
    for (const s of ['L', 'R'] as const) {
      const sign = s === 'L' ? 1 : -1;
      const rest = rig.rest[rig.id(`${s}_Foot`)].p;
      const ahead = s === 'L' ? 0.07 : -0.05;
      const foot = new Quaternion().setFromAxisAngle(UP, sign * 0.2);
      let y = rest.y;
      // One foot keeps the beat.
      if (s === (Math.floor(this.seed) % 2 ? 'L' : 'R')) {
        const up = m.playing * 0.2 * Math.max(0, Math.sin(m.beat * Math.PI)) * (0.4 + 0.6 * m.mood);
        foot.multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), -up));
        y += up * 0.012;
      }
      void beat;
      rig.leg(s, v(sign * half, y, ahead), foot, v(sign * 0.18, 0, 1));
    }
  }

  /** Someone on a seat `height` metres high. Feet are given in the person's own space. */
  protected sit(m: Moment, height: number, feet: { L: Vector3; R: Vector3; pitchL?: number; pitchR?: number }, o: { lean?: number; twist?: number } = {}): void {
    const { rig } = this;
    const hips = rig.rest[rig.id('Pelvis')].p.y;
    const beat = nod(m.beat) * m.playing;
    const lively = 0.3 + 0.8 * m.mood;
    // Hip joints end up a hand above the seat.
    rig.reset(v(0.01 * drift(m.now, this.seed), height + 0.1 - hips, 0));
    const breath = Math.sin(m.now * 1.5 + this.seed);
    rig.spine((o.lean ?? 0.12) + 0.008 * breath + 0.022 * beat * lively, Math.sin((m.count * Math.PI) / 2) * 0.022 * m.playing * lively, (o.twist ?? 0) + 0.03 * drift(m.now, this.seed + 5));
    for (const s of ['L', 'R'] as const) {
      const sign = s === 'L' ? 1 : -1;
      const pitch = (s === 'L' ? feet.pitchL : feet.pitchR) ?? 0;
      rig.leg(s, feet[s], new Quaternion().setFromAxisAngle(UP, sign * 0.22).multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), pitch)), v(sign * 0.25, 0.7, 1));
    }
  }

  /** Looks around between a few points, a few seconds at each. */
  protected glance(m: Moment, points: readonly Vector3[], every = 4.2): Vector3 {
    const k = (m.now + this.seed * 3) / every;
    const pick = (i: number): Vector3 => points[Math.abs(Math.floor(Math.sin(i * 12.9898 + this.seed) * 43758.5)) % points.length];
    const i = Math.floor(k);
    return pick(i - 1).clone().lerp(pick(i), ease((k - i) * every * 1.6));
  }

  protected nodding(m: Moment): number { return nod(m.beat) * m.playing * (0.05 + 0.14 * m.mood); }

  dispose(): void {
    this.person.dispose();
  }
}

/** A ribbon from the guitar over the left shoulder and round the back. */
class Strap {
  readonly mesh: Mesh;
  private readonly rest: Vector3[];
  private static readonly N = 30;
  constructor(private readonly who: Musician, color: string) {
    const t = who.torso;
    const off = 0.012;
    const top = who.torso.shoulder(0.105) + off;
    this.rest = [
      v(0.12, 1.16 * who.tall, t.front(0.12, 1.16 * who.tall) + off), v(0.125, 1.3 * who.tall, t.front(0.12, 1.3 * who.tall) + off), v(0.112, top - 0.03, t.front(0.11, top - 0.04) * 0.75 + off), v(0.105, top, -0.02),
      v(0.09, top - 0.045, t.back(0.09, top - 0.06) - off), v(0.03, 1.3 * who.tall, t.back(0.03, 1.3 * who.tall) - off), v(-0.08, 1.13 * who.tall, t.back(-0.08, 1.13 * who.tall) - off), v(-0.165, 1.03 * who.tall, -0.03),
    ];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array((Strap.N + 1) * 6), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array((Strap.N + 1) * 6), 3));
    const index: number[] = [];
    for (let i = 0; i < Strap.N; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(index);
    this.mesh = new Mesh(g, new MeshStandardMaterial({ color, roughness: 0.75, side: DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }
  update(horn: Vector3, end: Vector3, across: Vector3): void {
    const { rig } = this.who;
    const chest = rig.id('Spine2');
    const belly = rig.id('Spine1');
    const p = [horn, ...this.rest.map((r, i) => rig.carried(i === 0 || i > 5 ? belly : chest, r)), end];
    const g = this.mesh.geometry;
    const pos = g.getAttribute('position') as BufferAttribute;
    const nor = g.getAttribute('normal') as BufferAttribute;
    const middle = rig.pos[belly];
    const at = (s: number): Vector3 => {
      const k = Math.min(p.length - 2, Math.floor(s));
      const u = s - k;
      const [a, b, c, d] = [p[Math.max(0, k - 1)], p[k], p[k + 1], p[Math.min(p.length - 1, k + 2)]];
      const f = (x: number, y: number, z: number, w: number): number => 0.5 * (2 * y + (z - x) * u + (2 * x - 5 * y + 4 * z - w) * u * u + (3 * y - x - 3 * z + w) * u * u * u);
      return v(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z));
    };
    let side = across.clone();
    for (let i = 0; i <= Strap.N; i++) {
      const s = (i / Strap.N) * (p.length - 1);
      const c = at(s);
      const dir = at(Math.min(p.length - 1, s + 0.05)).sub(at(Math.max(0, s - 0.05))).normalize();
      const out = c.clone().sub(v(middle.x, c.y, middle.z - 0.01)).addScaledVector(UP, Math.max(0, c.y - middle.y - 0.2) * 3);
      out.addScaledVector(dir, -out.dot(dir)).normalize();
      const w = dir.clone().cross(out).normalize();
      side = i === 0 ? w : w.dot(side) < 0 ? w.negate() : w;
      const half = 0.024 * Math.min(1, 0.45 + Math.min(i, Strap.N - i) * 0.3);
      pos.setXYZ(i * 2, c.x + side.x * half, c.y + side.y * half, c.z + side.z * half);
      pos.setXYZ(i * 2 + 1, c.x - side.x * half, c.y - side.y * half, c.z - side.z * half);
      nor.setXYZ(i * 2, out.x, out.y, out.z);
      nor.setXYZ(i * 2 + 1, out.x, out.y, out.z);
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
}

/** Where the left hand goes for a hold, in guitar millimetres. */
export interface Reach { knuckles: Vector3; tips: { p: Vector3; down: boolean }[]; flat: boolean }
export function reachFor(m: GuitarModel, h: Hold, push = 0): Reach {
  const n = stringCount(m);
  const behind = (fret: number): number => fretX(m.scale, fret) + Math.min(10, (fretX(m.scale, fret - 1) - fretX(m.scale, fret)) * 0.36);
  const flat = h.presses.some((p) => p.to !== undefined && Math.abs(p.to - p.string) > 2);
  const mean = h.presses.length ? h.presses.reduce((s, p) => s + stringY(m, p.string, fretX(m.scale, p.fret)), 0) / h.presses.length : 0;
  const tips = [1, 2, 3, 4].map((finger) => {
    const press = h.presses.find((p) => p.finger === finger);
    if (press) {
      const x = behind(press.fret);
      const s = Math.min(n - 1, press.string);
      const y = stringY(m, s, x) + (press.to !== undefined ? 3 : 0) + push * (s >= n / 2 ? 1 : -1);
      return { p: v(x, y, boardZ(m, x, Math.max(-boardWidth(m, x) / 2, Math.min(boardWidth(m, x) / 2, y))) + 3.5), down: true };
    }
    const fret = Math.min(m.frets, h.anchor + finger - 1);
    const x = behind(Math.max(1, fret));
    return { p: v(x, mean * 0.7 - 4, stringZ(m, x) + 13 + finger * 1.5), down: false };
  });
  const xs = tips.map((q) => q.p.x);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = boardWidth(m, x) / 2;
  return { knuckles: v(x + 2, -w - 13 + mean * (n === 4 ? 0.45 : 0.28) - (flat ? 2 : 0), boardZ(m, x, 0) + (flat ? 6 : 14)), tips, flat };
}

/** The way the fretting hand points from the wrist, on the guitar. */
const HAND_UP = new Vector3(-0.1, 0.88, 0.42).normalize();

export interface Placement {
  /** Bridge in the person's resting space, metres. */
  at: Vector3;
  /** Neck up, neck forward, top leaning back; radians. */
  up: number;
  forward: number;
  back: number;
}

/** Shared by guitarists and bassists: the instrument on its strap and the fretting hand. */
abstract class StringPlayer extends Musician {
  protected readonly toBody = new Matrix4();
  protected readonly g = new Matrix4();
  protected readonly gq = new Quaternion();
  protected strap: Strap | null = null;
  private readonly horn: Vector3;
  private readonly tail: Vector3;

  constructor(person: Person, at: Vector3, facing: number, readonly guitar: Built, readonly place: Placement, strapColor: string | null) {
    super(person, at, facing);
    this.toBody.makeRotationFromQuaternion(turnOf(place)).setPosition(place.at);
    this.guitar.group.matrixAutoUpdate = false;
    this.root.add(this.guitar.group);
    const s = strapPoints(guitar.model);
    this.horn = v(s.horn[0], s.horn[1], -guitar.model.thick / 2);
    this.tail = v(s.end[0] - 6, s.end[1], -guitar.model.thick / 2);
    if (strapColor) {
      this.strap = new Strap(this, strapColor);
      this.root.add(this.strap.mesh);
    }
  }

  /** From guitar millimetres to the person's space. */
  protected toMe(p: Vector3): Vector3 { return p.clone().multiplyScalar(0.001).applyMatrix4(this.g); }
  protected aim(x: number, y: number, z: number): Vector3 { return v(x, y, z).normalize().applyQuaternion(this.gq); }

  /** Moves the guitar along with the belly. */
  protected hold(): void {
    const { rig } = this;
    const i = rig.id('Spine1');
    const follow = new Matrix4().makeRotationFromQuaternion(rig.delta[i]).setPosition(rig.pos[i]);
    this.g.copy(follow).multiply(new Matrix4().makeTranslation(rig.rest[i].p.clone().negate())).multiply(this.toBody);
    this.gq.setFromRotationMatrix(this.g);
    this.guitar.group.matrix.copy(this.g).scale(v(0.001, 0.001, 0.001));
    this.guitar.group.matrixWorldNeedsUpdate = true;
    this.strap?.update(this.toMe(this.horn), this.toMe(this.tail), this.aim(0, 1, 0));
  }

  protected fret(holds: readonly Hold[], m: Moment): void {
    const { rig } = this;
    const model = this.guitar.model;
    const { now, next, move } = holdAt(holds, m.t);
    const idle: Hold = { time: 0, until: 0, anchor: 3, presses: [], bend: 0, vibrato: false };
    const a = now ?? idle;
    // A bend goes up over its first third; vibrato rocks the string.
    const since = m.t - a.time;
    let push = 0;
    if (a.bend > 0) push = a.bend * 4.2 * ease(since / Math.min(0.35, (a.until - a.time) * 0.4));
    if (a.vibrato && since > 0.12) push += 1.7 * Math.sin((since - 0.12) * 2 * Math.PI * 5.4);
    const from = reachFor(model, a, push);
    const to = next && move > 0 ? reachFor(model, next) : from;
    const hop = Math.sin(Math.PI * move);
    const c = from.knuckles.clone().lerp(to.knuckles, move);
    c.z += hop * 3;
    c.y -= hop * 3;
    const flat = mix(from.flat ? 1 : 0, to.flat ? 1 : 0, move);
    // Where on the neck decides the angle of the wrist.
    const high = Math.max(0, Math.min(1, (model.scale * 0.62 - c.x) / (model.scale * 0.35)));
    const dir = this.aim(-0.1 - 0.3 * high, 0.88, 0.42 - 0.1 * flat);
    const palm = this.aim(0.02 + 0.1 * high, 0.42, -0.9);
    const hand = rig.handTurn('L', dir, palm);
    const wrist = rig.id('L_Hand');
    const middle = rig.rest[rig.id('L_Finger2')].p.clone().add(rig.rest[rig.id('L_Finger3')].p).multiplyScalar(0.5).sub(rig.rest[wrist].p).applyQuaternion(hand);
    rig.arm('L', this.toMe(c).sub(middle), hand, v(0.55 - 0.3 * high, -1, -0.35));
    for (let f = 1; f <= 4; f++) {
      const p = from.tips[f - 1].p.clone().lerp(to.tips[f - 1].p, move);
      const keeps = from.tips[f - 1].down && to.tips[f - 1].down && from.tips[f - 1].p.distanceTo(to.tips[f - 1].p) < 1;
      if (!keeps) p.z += hop * 9;
      const barre = a.presses.some((q) => q.finger === f && q.to !== undefined);
      rig.touch('L', f, this.toMe(p), barre ? 0.15 : 0.62);
    }
    const x = c.x + 10;
    rig.touch('L', 0, this.toMe(v(x, 4, boardZ(model, x, 0) - BOARD - neckDepth(model, x) - 5)), 0.35);
  }

  override dispose(): void {
    super.dispose();
    this.guitar.dispose();
    if (this.strap) {
      this.strap.mesh.geometry.dispose();
      (this.strap.mesh.material as MeshStandardMaterial).dispose();
    }
  }
}

const turnOf = (p: Pick<Placement, 'up' | 'forward' | 'back'>): Quaternion =>
  new Quaternion().setFromAxisAngle(v(0, 1, 0), -p.forward).multiply(new Quaternion().setFromAxisAngle(v(0, 0, 1), p.up)).multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), -p.back));

/**
 * Puts the instrument against this person's belly. Whoever has shorter arms does what players do:
 * neck up, body further round to the right, until the first fret is in reach.
 */
export function placeFor(person: Person, m: GuitarModel, seated: boolean): Placement {
  const t = measure(person.mesh.geometry.getAttribute('position').array);
  const tall = person.info.height / 1.8;
  const bass = m.family === 'Bass';
  const y = (seated ? 1.1 : bass ? 1.03 : 1.07) * tall;
  const bone = (n: string): Vector3 => v(...person.rest.find((r) => r.name === n)!.p);
  const shoulder = bone('L_UpperArm');
  const arm = shoulder.distanceTo(bone('L_Forearm')) + bone('L_Forearm').distanceTo(bone('L_Hand'));
  const palm = bone('L_Hand').distanceTo(bone('L_Finger2'));
  const last = stringCount(m) - 1;
  const far = reachFor(m, { time: 0, until: 0, anchor: 1, presses: [{ finger: 1, string: last, fret: 1 }], bend: 0, vibrato: false }).knuckles;
  let best: Placement | null = null;
  for (let k = 0; k <= 14; k++) {
    const x = (seated ? -0.17 : bass ? -0.17 : -0.13) - k * 0.006;
    const belly = Math.max(t.front(x + 0.06, y), t.front(0, y), t.front(0.1, y + 0.05), t.front(-0.12, y - 0.05));
    best = { at: v(x, y, belly + m.thick * 0.001 + (seated ? 0.012 : 0.022)), up: (seated ? 0.2 : bass ? 0.3 : 0.27) + k * 0.026, forward: (seated ? 0.16 : 0.2) - k * 0.004, back: seated ? 0.16 : 0.1 };
    const q = turnOf(best);
    const wrist = far.clone().multiplyScalar(0.001).add(HAND_UP.clone().multiplyScalar(-palm)).applyQuaternion(q).add(best.at);
    if (wrist.distanceTo(shoulder) < arm * 0.95) break;
  }
  return best!;
}

const pickShape = (): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.004, -0.011, 0, -0.02, 0.011, 0, -0.02]), 3));
  g.computeVertexNormals();
  return g;
};

export class Guitarist extends StringPlayer {
  private readonly pick: Mesh;
  private readonly grip: Vector3;
  private crowd: Vector3[];
  constructor(person: Person, at: Vector3, facing: number, guitar: Built, private readonly part: { holds: Hold[]; strokes: Stroke[]; plucks?: { time: number; string: number }[][] }, private readonly seat: number | null, strap: string) {
    super(person, at, facing, guitar, placeFor(person, guitar.model, seat !== null), seat === null ? strap : null);
    this.pick = new Mesh(pickShape(), new MeshStandardMaterial({ color: '#e9e2d0', roughness: 0.4, side: DoubleSide }));
    this.pick.visible = !part.plucks;
    this.root.add(this.pick);
    // Where the tip of the pick is, seen from the wrist, with the fingers closed around it.
    this.rig.reset(v(0, 0, 0));
    this.closeHand();
    const h = this.rig.rest[this.rig.id('R_Hand')].p;
    this.grip = this.rig.tip('R', 1).clone().add(this.pickWay(new Quaternion()).multiplyScalar(0.014)).sub(h);
    this.crowd = [v(-0.4, 1.35, 5), v(1.4, 1.2, 4), v(-1.8, 1.4, 4)];
  }
  private pickWay(hand: Quaternion): Vector3 {
    const { rig } = this;
    const at = (n: string): Vector3 => rig.rest[rig.id(n)].p;
    const dir = at('R_Finger2').clone().sub(at('R_Hand')).normalize();
    const palm = at('R_Finger1').clone().sub(at('R_Finger4')).cross(dir).normalize();
    return palm.multiplyScalar(0.8).addScaledVector(dir, 0.45).normalize().applyQuaternion(hand);
  }
  private closeHand(): void {
    const { rig } = this;
    rig.curl('R', 1, 0.62, 1.0, 0.55);
    rig.curl('R', 2, 0.72, 0.95, 0.5);
    rig.curl('R', 3, 0.66, 0.85, 0.45);
    rig.curl('R', 4, 0.55, 0.75, 0.4);
  }

  protected pose(m: Moment): void {
    const { rig, seat } = this;
    const model = this.guitar.model;
    if (seat === null) this.stand(m, { width: 0.17, lean: 0.06, twist: -0.06 });
    else this.sit(m, seat, { L: v(0.2, rig.rest[rig.id('L_Foot')].p.y, 0.42), R: v(-0.17, rig.rest[rig.id('R_Foot')].p.y + 0.14, 0.34) }, { lean: 0.16 });
    this.hold();
    const neck = this.toMe(v(model.scale * 0.68, 0, 0));
    const gaze = this.glance(m, m.playing > 0.3 ? [neck, neck, ...this.crowd, neck] : [...this.crowd, neck]);
    rig.look(gaze.lerp(this.crowd[0], m.cheer), seat === null ? 0.85 : 0.62, this.nodding(m), 0.08 * drift(m.now, this.seed + 1));
    this.fret(this.part.holds, m);
    if (this.part.plucks) this.fingers(m, this.part.plucks);
    else this.strum(m);
  }

  private strum(m: Moment): void {
    const { rig } = this;
    const model = this.guitar.model;
    const p = pickAt(this.part.strokes, m.t);
    const acoustic = model.family === 'Acoustic';
    const x = mix(acoustic ? 118 : 92, 34, p.mute);
    // Strings lie side by side; the pick moves on the same line beyond the outer ones.
    const y = stringY(model, 0, x) + ((stringY(model, 5, x) - stringY(model, 0, x)) * p.string) / 5;
    const target = v(x, y, stringZ(model, x) - 1.5 + p.lift * 1000);
    const around = (p.string - 2.5) * 0.075;
    const dir = this.aim(0.86 * Math.cos(around) - 0.5 * Math.sin(around), -0.5 * Math.cos(around) - 0.86 * Math.sin(around), mix(-0.02, -0.16, p.mute));
    const palm = this.aim(0.12, 0.18, -1);
    const hand = rig.handTurn('R', dir, palm);
    let wrist = this.toMe(target).sub(this.grip.clone().applyQuaternion(hand));
    if (m.cheer > 0) {
      // A fist in the air, for a good one.
      const up = v(-0.42, 1.78 * this.tall + 0.04 * Math.sin(m.now * 6), 0.12);
      wrist = wrist.lerp(up, m.cheer);
      hand.slerp(rig.handTurn('R', v(-0.1, 1, 0.1), v(0.2, 0, 1)), m.cheer);
    }
    rig.arm('R', wrist, hand, v(-1, -0.45, -0.5));
    this.closeHand();
    const index = rig.tip('R', 1);
    const way = this.pickWay(hand);
    rig.touch('R', 0, index.clone().addScaledVector(way, -0.002).add(v(0, 0.011, 0).applyQuaternion(hand.clone().multiply(new Quaternion()))), 0.4);
    this.pick.position.copy(index).addScaledVector(way, 0.012);
    this.pick.quaternion.setFromUnitVectors(v(0, 0, 1), way);
  }

  /** Thumb and three fingers, each on its own string. */
  private fingers(m: Moment, parts: { time: number; string: number }[][]): void {
    const { rig } = this;
    const model = this.guitar.model;
    const x = 108;
    const state = parts.map((list, f) => {
      const i = lastBefore(list, m.t);
      const a = i >= 0 ? list[i] : null;
      const b = list[i + 1] ?? null;
      const home = f === 0 ? 1 : f + 2;
      const since = a ? m.t - a.time : 9;
      const left = b ? b.time - m.t : 9;
      const s = left < 0.22 && b ? mix(a?.string ?? home, b.string, ease(1 - left / 0.22)) : (a?.string ?? home);
      // Rests on the string just before it sounds, then swings through.
      const through = since < 0.3 ? Math.exp(-since * 9) * Math.min(1, since / 0.025) : 0;
      const near = b ? ease(1 - left / 0.12) : 0;
      return { s, through, near };
    });
    const dir = this.aim(0.62, -0.74, 0.16);
    const palm = this.aim(0.35, 0.3, -0.85);
    const hand = rig.handTurn('R', dir, palm);
    const over = this.toMe(v(x - 6, stringY(model, 3, x) + 34, stringZ(model, x) + 36));
    const base = rig.rest[rig.id('R_Finger2')].p.clone().sub(rig.rest[rig.id('R_Hand')].p).applyQuaternion(hand);
    rig.arm('R', over.sub(base), hand, v(-1, -0.3, -0.5));
    state.forEach((q, f) => {
      const y = stringY(model, 0, x) + ((stringY(model, 5, x) - stringY(model, 0, x)) * q.s) / 5;
      const z = stringZ(model, x) + 1.5;
      if (f === 0) rig.touch('R', 0, this.toMe(v(x + 22, y + 3 - q.through * 11, z + (1 - q.near) * 4 + q.through * 4)), 0.3);
      else rig.touch('R', f, this.toMe(v(x - f * 7 + 8, y - 3 + q.through * 13, z + (1 - q.near) * 3 + q.through * 8)));
    });
    rig.curl('R', 4, 0.35, 0.6, 0.4);
  }
}

export class Bassist extends StringPlayer {
  private readonly holds: Hold[];
  constructor(person: Person, at: Vector3, facing: number, guitar: Built, private readonly notes: readonly BassNote[], strap: string) {
    super(person, at, facing, guitar, placeFor(person, guitar.model, false), strap);
    let anchor = 3;
    this.holds = notes.map((n) => {
      if (n.fret > 0) anchor = n.fret >= anchor && n.fret <= anchor + 3 ? anchor : Math.max(1, n.fret < anchor ? n.fret : n.fret - 3);
      return { time: n.time, until: n.time + n.duration, anchor, bend: 0, vibrato: false, presses: n.fret > 0 ? [{ finger: Math.max(1, Math.min(4, n.fret - anchor + 1)), string: n.string, fret: n.fret }] : [] };
    });
  }
  protected pose(m: Moment): void {
    const { rig } = this;
    const model = this.guitar.model;
    this.stand(m, { width: 0.19, lean: 0.05, twist: -0.05, bounce: 1.3 });
    this.hold();
    const neck = this.toMe(v(model.scale * 0.7, 0, 0));
    rig.look(this.glance(m, [neck, v(1.6, 1.4, 3), v(0.3, 1.3, 5), v(-2.4, 1.4, -0.5)], 4.8), 0.85, this.nodding(m) * 1.2, 0.1 * drift(m.now, this.seed));
    this.fret(this.holds, m);
    // Right hand: thumb on the pickup, two fingers take turns.
    const i = lastBefore(this.notes, m.t);
    const a = this.notes[Math.max(0, i)] ?? null;
    const b = this.notes[i + 1] ?? null;
    const x = 118;
    const string = a && b ? mix(a.string, b.string, ease(1 - (b.time - m.t) / 0.16)) : (a ?? b)?.string ?? 0;
    const y = (s: number): number => stringY(model, 0, x) + ((stringY(model, 3, x) - stringY(model, 0, x)) * s) / 3;
    const dir = this.aim(0.5, -0.86, 0.12);
    const palm = this.aim(0.3, 0.12, -0.95);
    const hand = rig.handTurn('R', dir, palm);
    const base = rig.rest[rig.id('R_Finger1')].p.clone().add(rig.rest[rig.id('R_Finger2')].p).multiplyScalar(0.5).sub(rig.rest[rig.id('R_Hand')].p).applyQuaternion(hand);
    let wrist = this.toMe(v(x, y(string) + 48, stringZ(model, x) + 34)).sub(base);
    if (m.cheer > 0) wrist = wrist.lerp(v(-0.3, 1.2, 0.35), m.cheer * 0.5);
    rig.arm('R', wrist, hand, v(-1, -0.35, -0.5));
    for (const f of [1, 2] as const) {
      const mine = this.notes.filter((_, k) => k >= i - 2 && k <= i + 2 && this.notes[k].finger === f);
      const last = [...mine].reverse().find((n) => n.time <= m.t);
      const next = mine.find((n) => n.time > m.t);
      const since = last ? m.t - last.time : 9;
      const through = since < 0.35 ? Math.exp(-since * 8) * Math.min(1, since / 0.025) : 0;
      const near = next ? ease(1 - (next.time - m.t) / 0.14) : 0;
      rig.touch('R', f, this.toMe(v(x + (f === 1 ? 10 : -11), y(string) - 4 + through * 19, stringZ(model, x) + 1 + (1 - near) * 5 + through * 6)));
    }
    rig.curl('R', 3, 0.45, 0.6, 0.35);
    rig.curl('R', 4, 0.4, 0.55, 0.35);
    rig.touch('R', 0, this.toMe(v(x + 44, y(0) + 10, stringZ(model, x) - 3)), 0.25);
  }
}

/** A drum kit in the drummer's space: where sticks land and where the feet are. */
export interface KitPoints { at: Record<Piece, Vector3>; seat: number; kickPedal: Vector3; hatPedal: Vector3 }

export class Drummer extends Musician {
  readonly sticks: Record<'L' | 'R', Group>;
  constructor(person: Person, at: Vector3, facing: number, private readonly kit: KitPoints, public plan: DrumPlan) {
    super(person, at, facing);
    const wood = new MeshStandardMaterial({ color: '#d9b47c', roughness: 0.55 });
    const make = (): Group => {
      const g = new Group();
      const shaft = new Mesh(new CylinderGeometry(0.0062, 0.0074, 0.36, 8), wood);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = 0.06;
      const neck = new Mesh(new CylinderGeometry(0.0032, 0.0062, 0.05, 8), wood);
      neck.rotation.x = Math.PI / 2;
      neck.position.z = 0.265;
      const tip = new Mesh(new SphereGeometry(0.0056, 8, 6), wood);
      tip.scale.z = 1.4;
      tip.position.z = 0.292;
      g.add(shaft, neck, tip);
      for (const q of [shaft, neck, tip]) q.castShadow = true;
      this.root.add(g);
      return g;
    };
    this.sticks = { L: make(), R: make() };
  }
  /** Tip of a stick right now, in the drummer's space. For the test that hits land. */
  tipOf(s: 'L' | 'R'): Vector3 { return v(0, 0, 0.296).applyQuaternion(this.sticks[s].quaternion).add(this.sticks[s].position); }

  protected pose(m: Moment): void {
    const { rig, kit, plan } = this;
    const kick = strikeAt(plan.kick, m.t);
    const heel = rig.rest[rig.id('R_Foot')].p.y;
    const lift = Math.min(0.05, kick.lift * 0.32) * m.playing;
    const hatOpen = plan.right[lastBefore(plan.right, m.t)]?.open ? 1 : 0;
    this.sit(m, kit.seat, {
      L: v(kit.hatPedal.x, heel + 0.045 + 0.012 * hatOpen, kit.hatPedal.z - 0.11), R: v(kit.kickPedal.x, heel + 0.045 + lift, kit.kickPedal.z - 0.11), pitchL: 0.12 - 0.12 * hatOpen, pitchR: 0.16 - lift * 3.4,
    }, { lean: 0.13 });
    const s = kit.at.snare;
    rig.look(this.glance(m, [v(s.x, s.y, s.z + 0.3), v(0, 1.2, 4), v(-1.6, 1.3, 3), v(1.6, 1.3, 3), v(s.x, s.y, s.z + 0.3)], 3.4), 0.85, this.nodding(m) * 1.3);
    this.hand('R', plan.right, m);
    this.hand('L', plan.left, m);
  }

  private hand(side: 'L' | 'R', hits: readonly Hit[], m: Moment): void {
    const { rig, kit } = this;
    const k = strikeAt(hits, m.t);
    const home: Piece = side === 'R' ? 'hat' : 'snare';
    const place = (p: Piece | null): Vector3 => {
      const q = kit.at[p ?? home].clone();
      // Both hands on the snare: a little apart.
      if ((p ?? home) === 'snare') q.x += side === 'R' ? -0.045 : 0.03;
      if (p === 'sticks') q.x += side === 'R' ? -0.012 : 0.012;
      return q;
    };
    const to = place(k.from).lerp(place(k.to), k.move);
    // On the way from drum to drum the hand goes in an arc over whatever stands between.
    const apart = k.from !== k.to ? Math.sin(Math.PI * k.move) * 0.07 : 0;
    const lift = k.lift + apart;
    const clicks = k.from === 'sticks' || k.to === 'sticks';
    const shoulder = rig.pos[rig.id(`${side}_UpperArm`)];
    const tip = to.clone().add(v(clicks ? (side === 'R' ? -lift * 0.7 : lift * 0.7) : 0, clicks ? 0 : lift, 0));
    const flat = v(to.x - shoulder.x * 1.25, 0, to.z - shoulder.z - 0.02).normalize();
    if (clicks) flat.set(side === 'R' ? 0.62 : -0.62, 0, 0.78).normalize();
    const wristUp = clicks ? 0 : 0.055 + lift * 0.42;
    const long = 0.296;
    const level = to.y + wristUp;
    const rise = Math.max(-0.8, Math.min(0.8, (tip.y - level) / long));
    const dir = flat.clone().multiplyScalar(Math.sqrt(1 - rise * rise)).add(v(0, rise, 0));
    if (clicks) dir.set(flat.x, 0.42, flat.z).normalize();
    const grip = tip.clone().addScaledVector(dir, -long);
    const stick = this.sticks[side];
    stick.position.copy(grip);
    stick.quaternion.setFromUnitVectors(v(0, 0, 1), dir);
    // Overhand grip: the back of the hand up, the stick across the fingers.
    const inward = side === 'R' ? 1 : -1;
    const point = dir.clone().applyAxisAngle(UP, inward * 0.32).add(v(0, 0.1, 0));
    const hand = rig.handTurn(side, point, v(-inward * 0.35, -1, 0.05));
    const h = rig.rest[rig.id(`${side}_Hand`)].p;
    const q = rig.rest[rig.id(`${side}_Finger2`)].p.clone().add(rig.rest[rig.id(`${side}_Finger1`)].p).multiplyScalar(0.5).sub(h);
    const palm = v(-inward * 0.35, -1, 0.05).normalize();
    let wrist = grip.clone().sub(q.applyQuaternion(hand)).addScaledVector(palm, -0.026);
    if (m.cheer > 0 && side === 'R') {
      const up = v(-0.35, kit.seat + 1.3, 0.2);
      const d = up.clone().sub(wrist).multiplyScalar(m.cheer);
      wrist = wrist.add(d);
      stick.position.add(d);
    }
    rig.arm(side, wrist, hand, v(-inward * 0.9, -0.75, -0.35));
    for (let f = 1; f <= 4; f++) rig.curl(side, f, 0.95 + f * 0.06, 1.15, 0.7);
    rig.touch(side, 0, grip.clone().addScaledVector(dir, 0.03).addScaledVector(palm, 0.002), 0.3);
  }
}

/** Sits on a wooden box drum: one hand plays it, the other shakes. */
export class Percussionist extends Musician {
  private readonly egg: Mesh;
  constructor(person: Person, at: Vector3, facing: number, private readonly plan: DrumPlan, private readonly seat: number) {
    super(person, at, facing);
    this.egg = new Mesh(new CylinderGeometry(0.021, 0.021, 0.2, 18), new MeshStandardMaterial({ color: '#b9bcc0', roughness: 0.3, metalness: 0.9 }));
    this.egg.castShadow = true;
    this.root.add(this.egg);
  }
  protected pose(m: Moment): void {
    const { rig, plan } = this;
    const y = rig.rest[rig.id('L_Foot')].p.y;
    this.sit(m, this.seat, { L: v(0.3, y, 0.36), R: v(-0.3, y, 0.36) }, { lean: 0.3 });
    rig.look(this.glance(m, [v(0.2, 0.5, 1), v(1.5, 1, 2), v(-0.5, 1.1, 4)], 5), 0.8, this.nodding(m));
    const k = strikeAt(plan.kick, m.t);
    const hand = rig.handTurn('L', v(-0.25, -0.85, -0.25 + k.lift), v(-0.1, -0.1, -1));
    rig.arm('L', v(0.1, this.seat - 0.02 + k.lift * 0.3, 0.3 + 0.03 + k.lift * 0.9), hand, v(1, -0.1, 0.1));
    for (let f = 1; f <= 4; f++) rig.curl('L', f, 0.05, 0.1, 0.05);
    const s = strikeAt(plan.right, m.t);
    const swing = s.lift * 0.7;
    const at = v(-0.3, 0.98 + swing * 0.15, 0.42 - swing);
    const grip = rig.handTurn('R', v(0.25, 0.35, 0.9), v(0.2, -0.9, 0.3));
    rig.arm('R', at, grip, v(-0.8, -1, -0.3));
    for (let f = 1; f <= 4; f++) rig.curl('R', f, 0.8, 1.05, 0.6);
    const held = rig.at('R_Finger2').clone().add(v(0.01, -0.03, 0.01));
    this.egg.position.copy(held);
    this.egg.quaternion.setFromUnitVectors(UP, v(0.92, 0.3, 0.1).normalize());
  }
  override dispose(): void {
    super.dispose();
    this.egg.geometry.dispose();
    (this.egg.material as MeshStandardMaterial).dispose();
  }
}

export class Singer extends Musician {
  /** Height of the mouth; the microphone is set to it. */
  readonly mouth: number;
  constructor(person: Person, at: Vector3, facing: number, private readonly words: readonly Syllable[], private readonly seat: number | null = null) {
    super(person, at, facing);
    const lip = this.rig.rest[this.rig.id('MUpperLip')].p;
    this.mouth = lip.y - (seat !== null ? this.rig.rest[this.rig.id('Pelvis')].p.y - seat - 0.1 : 0.022);
  }
  private open = { open: 0, round: 0, singing: false };
  protected override face(_m: Moment, blink: number): void {
    this.rig.face(this.open.open, this.open.round, Math.max(blink, this.open.open > 0.75 ? 0.45 : 0));
  }
  protected pose(m: Moment): void {
    const { rig } = this;
    this.open = m.playing > 0.2 ? mouthAt(this.words, m.t) : { open: 0, round: 0, singing: false };
    const sings = this.open.singing ? 1 : 0;
    const y = rig.rest[rig.id('L_Foot')].p.y;
    if (this.seat === null) this.stand(m, { width: 0.12, lean: 0.04 + 0.02 * sings });
    else this.sit(m, this.seat, { L: v(0.15, y, 0.42), R: v(-0.14, y + 0.16, 0.36) }, { lean: 0.06 });
    rig.look(sings ? v(0.25 * drift(m.now, 2), 1.5 * this.tall, 5) : this.glance(m, [v(0, 1.5, 5), v(1.8, 1.4, 4), v(-1.8, 1.4, 4), v(-2, 1.4, 0.5)], 3.8), 0.9, this.nodding(m) * (sings ? 0.4 : 1), 0.07 * Math.sin((m.count * Math.PI) / 2) * m.playing);
    const chest = rig.at('Spine2');
    // No words: clap on two and four in every other stretch of four bars, otherwise hold the stand.
    const block = Math.floor(m.count / 16) % 2 === 1 && this.words.length === 0;
    const clap = (block ? 1 : 0) * m.playing * (1 - m.cheer);
    const half = m.count % 2;
    const near = half > 1 ? half - 1 : half + 1;
    const apart = 0.02 + 0.14 * Math.min(1, Math.sin((near / 2) * Math.PI) * 1.5) * (0.6 + 0.6 * m.mood);
    for (const s of ['L', 'R'] as const) {
      const sign = s === 'L' ? 1 : -1;
      const idle = s === 'L' ? v(0.27, chest.y - 0.42, 0.06) : v(-0.03, this.mouth - 0.16, 0.165);
      const grab = s === 'R';
      const wave = sings * 0.5 * (1 + drift(m.now * 1.4, 6));
      if (!grab) idle.add(v(0.03, 0.2, 0.2).multiplyScalar(wave));
      const claps = v(sign * (0.035 + apart * 0.5), chest.y - 0.1, 0.3);
      const target = idle.clone().lerp(claps, clap);
      const cheer = v(sign * 0.36, chest.y + 0.42 + 0.03 * Math.sin(m.now * 6 + sign), 0.12);
      target.lerp(cheer, m.cheer * (grab ? 0 : 1));
      const hand = rig.handTurn(s, grab ? v(0.35, 0.5, 0.8) : v(0.05, -1, 0.22 + wave), grab ? v(1, 0.05, -0.3) : v(-1, -0.1, 0.1));
      hand.slerp(rig.handTurn(s, v(-sign * 0.25, 0.55, 0.8), v(-sign, 0, 0)), clap);
      if (!grab) hand.slerp(rig.handTurn(s, v(sign * 0.1, 1, 0), v(0, 0, 1)), m.cheer);
      rig.arm(s, target, hand, v(sign * 0.8, -1, -0.35));
      const c = grab ? 1 - clap : 0;
      for (let f = 1; f <= 4; f++) rig.curl(s, f, mix(0.22, 0.9, c), mix(0.3, 1.05, c), mix(0.15, 0.6, c));
    }
  }
}
