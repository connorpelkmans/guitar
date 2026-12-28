/**
 * Poses a person. Every bone turns by a "delta" from its resting direction, in the person's own space:
 * origin on the floor between the feet, x toward their left, y up, z the way they face. Metres.
 * Only vector maths, so tests can check where hands and fingertips end up.
 */
import { Matrix4, Quaternion, Vector3, type Bone } from 'three';

export interface RestBone { name: string; parent: number; p: [number, number, number]; q: [number, number, number, number] }
export type Side = 'L' | 'R';

const X = new Vector3(1, 0, 0);
const m4 = new Matrix4();
const va = new Vector3();
const vb = new Vector3();
const vc = new Vector3();
const vd = new Vector3();
const ve = new Vector3();
const qa = new Quaternion();
const qb = new Quaternion();

/** Turn whose x axis is `dir` and whose y axis is `up` made square to it. */
export function frame(dir: Vector3, up: Vector3, out = new Quaternion()): Quaternion {
  const x = va.copy(dir).normalize();
  const y = vb.copy(up).addScaledVector(x, -up.dot(x));
  if (y.lengthSq() < 1e-10) y.set(-x.y, x.x, 0.01).addScaledVector(x, -(-x.y * x.x + x.x * x.y + 0.01 * x.z));
  y.normalize();
  const z = vc.copy(x).cross(y);
  return out.setFromRotationMatrix(m4.makeBasis(x, y, z));
}

/**
 * The middle joint of a two-part limb: lengths `a` and `b` from `from` to `to`, bent toward `pole`.
 * When the target is out of reach the limb stretches straight toward it. Returns the end that was reached.
 */
export function bend(from: Vector3, to: Vector3, a: number, b: number, pole: Vector3, joint: Vector3, end: Vector3): void {
  const dir = vd.copy(to).sub(from);
  const far = dir.length() || 1e-6;
  dir.divideScalar(far);
  const d = Math.min((a + b) * 0.9995, Math.max(Math.abs(a - b) * 1.001 + 1e-5, far));
  const along = (a * a - b * b + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, a * a - along * along));
  const side = ve.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-10) side.set(dir.y, -dir.x, 0);
  side.normalize();
  joint.copy(from).addScaledVector(dir, along).addScaledVector(side, off);
  end.copy(from).addScaledVector(dir, d);
}

interface Finger { chain: number[]; tip: Vector3 }

export class Rig {
  readonly index = new Map<string, number>();
  readonly rest: { p: Vector3; q: Quaternion; parent: number; under: number[] }[];
  readonly pos: Vector3[];
  readonly delta: Quaternion[];
  /** Fingertips beyond the last joint, thumb first. */
  readonly fingers: Record<Side, Finger[]>;
  private readonly hand: Record<Side, { dir: Vector3; palm: Vector3; across: Vector3; turn: Quaternion }>;
  private readonly bones: readonly RestBone[];

  constructor(bones: readonly RestBone[]) {
    this.bones = bones;
    bones.forEach((b, i) => this.index.set(b.name, i));
    this.rest = bones.map((b) => ({ p: new Vector3(...b.p), q: new Quaternion(...b.q), parent: b.parent, under: [] }));
    // Everything that hangs from a bone, parents first.
    bones.forEach((b, i) => {
      for (let p = b.parent; p >= 0; p = bones[p].parent) this.rest[p].under.push(i);
    });
    this.pos = this.rest.map((r) => r.p.clone());
    this.delta = this.rest.map(() => new Quaternion());
    const hand = (s: Side): { dir: Vector3; palm: Vector3; across: Vector3; turn: Quaternion } => {
      const at = (n: string): Vector3 => this.rest[this.id(`${s}_${n}`)].p;
      const dir = at('Finger2').clone().sub(at('Hand')).normalize();
      const across = at('Finger1').clone().sub(at('Finger4')).normalize();
      const palm = s === 'L' ? dir.clone().cross(across) : across.clone().cross(dir);
      palm.normalize();
      return { dir, palm, across: palm.clone().cross(dir).multiplyScalar(s === 'L' ? 1 : -1).normalize(), turn: frame(dir, palm).invert() };
    };
    this.hand = { L: hand('L'), R: hand('R') };
    const fingers = (s: Side): Finger[] => [0, 1, 2, 3, 4].map((f) => {
      const chain = ['', '1', '2'].map((j) => this.id(`${s}_Finger${f}${j}`));
      const [, b, c] = chain.map((i) => this.rest[i].p);
      return { chain, tip: c.clone().addScaledVector(c.clone().sub(b).normalize(), f === 0 ? 0.027 : f === 4 ? 0.019 : 0.023) };
    });
    this.fingers = { L: fingers('L'), R: fingers('R') };
  }

  id(name: string): number {
    const i = this.index.get(name);
    if (i === undefined) throw new Error(`No bone called ${name}`);
    return i;
  }
  at(name: string): Vector3 { return this.pos[this.id(name)]; }

  /** Back to the resting pose, moved by `shift`. */
  reset(shift: Vector3): void {
    this.rest.forEach((r, i) => {
      this.pos[i].copy(r.p).add(shift);
      this.delta[i].identity();
    });
  }

  /** Sets the turn of a bone from its resting direction; all that hangs from it follows. */
  set(i: number, q: Quaternion): void {
    this.delta[i].copy(q);
    for (const k of this.rest[i].under) {
      const p = this.rest[k].parent;
      this.delta[k].copy(this.delta[p]);
      this.pos[k].copy(this.rest[k].p).sub(this.rest[p].p).applyQuaternion(this.delta[p]).add(this.pos[p]);
    }
  }
  /** Turns a bone further, about an axis in the person's space. */
  turn(name: string, axis: Vector3, angle: number): void {
    const i = this.id(name);
    this.set(i, qa.setFromAxisAngle(axis, angle).multiply(this.delta[i]).clone());
  }
  /** Turns a bone about an axis that moves along with it. */
  turnOwn(i: number, axis: Vector3, angle: number): void {
    this.set(i, qb.copy(this.delta[i]).multiply(qa.setFromAxisAngle(axis, angle)).clone());
  }

  /** A point that is fixed to a bone, given where it is in the resting pose. */
  carried(i: number, rest: Vector3, out = new Vector3()): Vector3 {
    return out.copy(rest).sub(this.rest[i].p).applyQuaternion(this.delta[i]).add(this.pos[i]);
  }

  private limb(names: [string, string, string], target: Vector3, pole: Vector3): { joint: Vector3; end: Vector3; hinge: Vector3 } {
    const [a, b, c] = names.map((n) => this.id(n));
    const r = this.rest;
    const from = this.pos[a].clone();
    const joint = new Vector3();
    const end = new Vector3();
    bend(from, target, r[a].p.distanceTo(r[b].p), r[b].p.distanceTo(r[c].p), pole, joint, end);
    const u0 = r[b].p.clone().sub(r[a].p);
    const v0 = r[c].p.clone().sub(r[b].p);
    const n0 = u0.clone().cross(v0).normalize();
    const u = joint.clone().sub(from);
    const v = end.clone().sub(joint);
    const hinge = u.clone().cross(v);
    if (hinge.lengthSq() < 1e-9) hinge.copy(u).cross(pole).negate();
    hinge.normalize();
    this.set(a, frame(u, hinge).multiply(frame(u0, n0).invert()));
    this.set(b, frame(v, hinge).multiply(frame(v0, n0).invert()));
    return { joint, end, hinge };
  }

  /** The turn a hand needs so that it points along `dir` with its palm toward `palm`. */
  handTurn(side: Side, dir: Vector3, palm: Vector3, out = new Quaternion()): Quaternion {
    return frame(dir, palm, out).multiply(this.hand[side].turn);
  }

  /** Puts the wrist at `target` with the given turn of the hand. The elbow goes toward `pole`. */
  arm(side: Side, target: Vector3, hand: Quaternion, pole: Vector3): void {
    const up = this.id(`${side}_UpperArm`);
    const clav = this.id(`${side}_Clavicle`);
    // The shoulder gives a little when the arm reaches far or high.
    const reach = target.clone().sub(this.pos[up]);
    const long = this.rest[up].p.distanceTo(this.rest[this.id(`${side}_Forearm`)].p) * 2;
    const give = Math.min(0.045, Math.max(0, reach.length() / long - 0.72) * 0.11) + Math.max(0, reach.y) * 0.06;
    if (give > 0.001) {
      const from = this.pos[up].clone().sub(this.pos[clav]);
      const to = from.clone().addScaledVector(reach.normalize(), give);
      this.set(clav, new Quaternion().setFromUnitVectors(from.normalize(), to.normalize()).multiply(this.delta[clav]));
    }
    this.limb([`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`], target, pole);
    const fore = this.id(`${side}_Forearm`);
    const wrist = this.id(`${side}_Hand`);
    // The forearm rolls along with the hand, or the wrist would look wrung.
    const axis = this.pos[wrist].clone().sub(this.pos[fore]).normalize();
    const rel = hand.clone().multiply(this.delta[fore].clone().invert());
    const s = rel.x * axis.x + rel.y * axis.y + rel.z * axis.z;
    let roll = 2 * Math.atan2(s, rel.w);
    if (roll > Math.PI) roll -= 2 * Math.PI;
    if (roll < -Math.PI) roll += 2 * Math.PI;
    this.set(fore, new Quaternion().setFromAxisAngle(axis, roll * 0.55).multiply(this.delta[fore]));
    this.set(wrist, hand);
  }

  /** Puts the ankle at `target`; the foot turns by `foot`. */
  leg(side: Side, target: Vector3, foot: Quaternion, pole: Vector3): void {
    this.limb([`${side}_Thigh`, `${side}_Calf`, `${side}_Foot`], target, pole);
    this.set(this.id(`${side}_Foot`), foot);
  }

  /** Bends a finger: three angles toward the palm and one sideways, from the resting hand. */
  curl(side: Side, finger: number, a: number, b: number, c: number, spread = 0): void {
    const h = this.hand[side];
    const f = this.fingers[side][finger].chain;
    // Turning about this axis closes the hand.
    const axis = vd.copy(h.dir).cross(h.palm).normalize().clone();
    const base = this.id(`${side}_Hand`);
    const q = this.delta[base].clone();
    if (spread) q.multiply(qa.setFromAxisAngle(h.palm, side === 'L' ? spread : -spread));
    this.set(f[0], q.multiply(qa.setFromAxisAngle(axis, a)));
    this.turnOwn(f[1], axis, b);
    this.turnOwn(f[2], axis, c);
  }

  tip(side: Side, finger: number, out = new Vector3()): Vector3 {
    const f = this.fingers[side][finger];
    return this.carried(f.chain[2], f.tip, out);
  }

  /**
   * Puts a fingertip on a point: bends the finger until it is as long as the way there, then aims it.
   * Returns how far the tip still is, metres.
   */
  touch(side: Side, finger: number, target: Vector3, press = 0.62): number {
    const base = this.fingers[side][finger].chain[0];
    const want = target.distanceTo(this.pos[base]);
    let lo = finger === 0 ? -0.5 : -0.45;
    let hi = finger === 0 ? 1.1 : 1.9;
    const tip = new Vector3();
    for (let i = 0; i < 11; i++) {
      const mid = (lo + hi) / 2;
      this.curl(side, finger, 0.2, mid, Math.max(-0.1, mid * press));
      if (this.tip(side, finger, tip).distanceTo(this.pos[base]) > want) lo = mid;
      else hi = mid;
    }
    const from = tip.sub(this.pos[base]).normalize();
    const to = target.clone().sub(this.pos[base]).normalize();
    // Joints only turn so far.
    const q = new Quaternion().setFromUnitVectors(from, to);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
    if (angle > 1.75) q.slerp(new Quaternion(), 1 - 1.75 / angle);
    const bends = [this.delta[this.fingers[side][finger].chain[1]].clone(), this.delta[this.fingers[side][finger].chain[2]].clone()];
    this.set(base, q.clone().multiply(this.delta[base]));
    this.set(this.fingers[side][finger].chain[1], q.clone().multiply(bends[0]));
    this.set(this.fingers[side][finger].chain[2], q.clone().multiply(bends[1]));
    return this.tip(side, finger, tip).distanceTo(target);
  }

  /** Writes the pose to real bones. `keep` (0 to 1) holds on to the pose they had, for soft changes. */
  apply(bones: readonly Bone[], keep = 0): void {
    this.bones.forEach((b, i) => {
      const mine = qa.copy(this.delta[i]).multiply(this.rest[i].q);
      const to = va.copy(this.pos[i]);
      if (b.parent >= 0) {
        const over = qb.copy(this.delta[b.parent]).multiply(this.rest[b.parent].q).invert();
        mine.premultiply(over);
        to.sub(this.pos[b.parent]).applyQuaternion(over);
      }
      if (keep > 0) {
        bones[i].quaternion.slerp(mine, 1 - keep);
        bones[i].position.lerp(to, 1 - keep);
      } else {
        bones[i].quaternion.copy(mine);
        bones[i].position.copy(to);
      }
    });
  }

  /** Bends the back evenly. Angles: forward, toward the left shoulder, turning left. */
  spine(lean: number, side: number, twist: number): void {
    for (const n of ['Spine', 'Spine1', 'Spine2']) {
      const i = this.id(n);
      const q = new Quaternion().setFromAxisAngle(X, lean / 3).multiply(qa.setFromAxisAngle(ve.set(0, 0, 1), -side / 3)).multiply(qa.setFromAxisAngle(ve.set(0, 1, 0), twist / 3));
      this.set(i, q.multiply(this.delta[i]).clone());
    }
  }

  /** Aims the head at a point, partly with the neck. `tilt` leans it sideways; `nod` adds to looking down. */
  look(at: Vector3, share = 1, nod = 0, tilt = 0): void {
    const head = this.id('Head');
    const eyes = this.pos[head].clone().add(ve.set(0, 0.09, 0.08).applyQuaternion(this.delta[head]));
    const d = at.clone().sub(eyes).applyQuaternion(this.delta[this.id('Spine2')].clone().invert());
    const yaw = Math.max(-1.05, Math.min(1.05, Math.atan2(d.x, d.z))) * share;
    const pitch = Math.max(-0.75, Math.min(0.5, Math.atan2(d.y, Math.hypot(d.x, d.z)))) * share;
    for (const [n, k] of [['Neck', 0.4], ['Head', 0.6]] as const) {
      const i = this.id(n);
      const base = this.delta[this.rest[i].parent];
      const q = base.clone().multiply(qa.setFromAxisAngle(ve.set(0, 1, 0), yaw * k)).multiply(qb.setFromAxisAngle(X, (-pitch + nod) * k)).multiply(qa.setFromAxisAngle(ve.set(0, 0, 1), -tilt * k));
      this.set(i, q.clone());
    }
  }

  /** Face: how far the mouth opens and rounds, how far the eyes are closed. 0 to 1. */
  face(open: number, round: number, blink: number): void {
    const head = this.id('Head');
    const h = this.delta[head];
    const jaw = this.index.get('MJaw');
    if (jaw !== undefined && open > 0) this.turnOwn(jaw, X, open * 0.3);
    const shift = (name: string, x: number, y: number, z: number): void => {
      const i = this.index.get(name);
      if (i !== undefined) this.pos[i].add(ve.set(x, y, z).applyQuaternion(h));
    };
    if (round > 0) {
      shift('LMouthCorner', -0.007 * round, 0, 0.004 * round);
      shift('RMouthCorner', 0.007 * round, 0, 0.004 * round);
    }
    if (open > 0) for (const n of ['MUpperLip', 'LUpperlip', 'RUpperlip']) shift(n, 0, 0.0022 * open, 0);
    if (blink > 0) for (const s of ['L', 'R']) {
      shift(`${s}EyeBlinkTop`, 0, -0.0105 * blink, 0.0012 * blink);
      shift(`${s}EyeBlinkBottom`, 0, 0.0025 * blink, 0);
    }
  }
}
