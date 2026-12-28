/** A drum kit for a right-handed drummer. The drummer sits at the origin and looks toward +z; their left is +x. Metres. */
import { DoubleSide, Group, MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from 'three';
import type { Moment, KitPoints } from '../people/players';
import { cymbalSwing, lastBefore, type DrumPlan } from '../perform/plan';
import { Batch, place, type P3 } from './batch';

interface Cymbal { piece: 'hat' | 'ride' | 'crash'; at: P3; r: number; tilt: [number, number]; bell: number }
const SNARE: P3 = [0.13, 0.66, 0.47];
const CYMBALS: Cymbal[] = [
  { piece: 'hat', at: [0.45, 0.885, 0.52], r: 0.178, tilt: [0, 0], bell: 0.045 },
  { piece: 'ride', at: [-0.55, 1.0, 0.66], r: 0.254, tilt: [0.2, -0.16], bell: 0.062 },
  { piece: 'crash', at: [0.41, 1.22, 0.85], r: 0.205, tilt: [0.26, 0.12], bell: 0.05 },
  { piece: 'crash', at: [-0.42, 1.38, 1.02], r: 0.216, tilt: [0.26, -0.12], bell: 0.052 },
];
export const SEAT = 0.5;

export const POINTS: KitPoints = {
  seat: SEAT,
  at: {
    snare: new Vector3(SNARE[0], SNARE[1] + 0.006, SNARE[2] - 0.02),
    hat: new Vector3(0.415, 0.9, 0.4),
    ride: new Vector3(-0.49, 1.035, 0.52),
    crash: new Vector3(0.37, 1.255, 0.7),
    kick: new Vector3(-0.14, 0.3, 0.75),
    sticks: new Vector3(0, 1.12, 0.46),
    shaker: new Vector3(-0.3, 0.98, 0.42),
  },
  kickPedal: new Vector3(-0.15, 0, 0.6),
  hatPedal: new Vector3(0.38, 0, 0.55),
};

export class Kit {
  readonly group = new Group();
  private readonly swing: { group: Group; c: Cymbal }[] = [];
  private readonly beater: Group;

  constructor(finish: string) {
    const shell = new MeshPhysicalMaterial({ color: finish, roughness: 0.4, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    const chrome = new MeshStandardMaterial({ color: '#d6d8da', roughness: 0.18, metalness: 1 });
    const head = new MeshStandardMaterial({ color: '#dcdad2', roughness: 0.75 });
    const black = new MeshStandardMaterial({ color: '#131314', roughness: 0.55 });
    const bronze = new MeshStandardMaterial({ color: '#dcb765', roughness: 0.27, metalness: 1, side: DoubleSide });
    const b = new Batch();
    const drum = (at: P3, r: number, h: number, m = place(...at), lugs = 8, skin = head): void => {
      const d = b.at(m);
      d.lathe(shell, [[r, -h + 0.016], [r, -0.016]], undefined, 32);
      d.lathe(skin, [[r * 0.985, 0], [r * 0.6, 0.001], [0.0001, 0.001]].map(([x, y]) => [x, y] as const), undefined, 32);
      for (const y of [0, -h]) d.lathe(chrome, [[r + 0.004, y - 0.022], [r + 0.012, y - 0.02], [r + 0.012, y + 0.012], [r + 0.006, y + 0.014], [r, y + 0.006]], undefined, 32);
      for (let i = 0; i < lugs; i++) {
        const a = (i / lugs) * Math.PI * 2 + 0.2;
        const [x, z] = [Math.cos(a) * (r + 0.012), Math.sin(a) * (r + 0.012)];
        d.rod(chrome, [x, -h, z], [x, 0.004, z], 0.0035, 6);
        d.box(chrome, 0.02, Math.min(0.07, h * 0.4), 0.018, place(Math.cos(a) * (r + 0.006), -h / 2, Math.sin(a) * (r + 0.006), 0, -a), 0.004);
      }
    };
    const tripod = (x: number, z: number, y: number, spread = 0.26, turn = 0): void => {
      b.rod(chrome, [x, 0.04, z], [x, y, z], 0.0125);
      for (let i = 0; i < 3; i++) {
        const a = turn + (i * Math.PI * 2) / 3;
        b.rod(chrome, [x, 0.34, z], [x + Math.cos(a) * spread, 0.015, z + Math.sin(a) * spread], 0.008, 8);
        b.rod(chrome, [x, 0.13, z], [x + Math.cos(a) * spread * 0.62, 0.135, z + Math.sin(a) * spread * 0.62], 0.006, 6);
        b.rod(black, [x + Math.cos(a) * spread * 0.93, 0.012, z + Math.sin(a) * spread * 0.93], [x + Math.cos(a) * spread * 1.06, 0.012, z + Math.sin(a) * spread * 1.06], 0.013, 8);
      }
    };
    // Snare, toms, bass drum.
    drum(SNARE, 0.178, 0.14, place(...SNARE, 0.04), 10);
    tripod(SNARE[0], SNARE[2], 0.5, 0.2, 0.4);
    drum([0.17, 0.87, 0.88], 0.152, 0.18, place(0.17, 0.87, 0.86, -0.24, 0, 0), 6);
    drum([-0.2, 0.86, 0.88], 0.165, 0.2, place(-0.2, 0.86, 0.86, -0.24, 0, 0), 6);
    drum([-0.52, 0.65, 0.3], 0.203, 0.4, place(-0.53, 0.65, 0.28, 0.05, 0, 0.04));
    for (const a of [0.4, 2.5, 4.6]) b.rod(chrome, [-0.53 + Math.cos(a) * 0.222, 0, 0.28 + Math.sin(a) * 0.222], [-0.53 + Math.cos(a) * 0.22, 0.5, 0.28 + Math.sin(a) * 0.22], 0.006, 8);
    const R = 0.28;
    const kick = b.at(place(-0.02, R + 0.02, 0.78, Math.PI / 2));
    kick.lathe(shell, [[R, 0.02], [R, 0.42]], undefined, 36);
    kick.lathe(head, [[R * 0.98, 0.001], [0.0001, 0.001]], place(0, 0, 0, Math.PI), 48);
    kick.lathe(black, [[0.0001, 0.441], [R * 0.6, 0.441], [R * 0.98, 0.438]].reverse() as [number, number][], undefined, 36);
    kick.lathe(head, [[R * 0.8, 0.4435], [R * 0.765, 0.4435]], undefined, 36);
    for (const y of [0.0, 0.44]) kick.lathe(shell, [[R - 0.008, y - 0.022], [R + 0.018, y - 0.02], [R + 0.018, y + 0.02], [R - 0.008, y + 0.022]], undefined, 36);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.39;
      kick.rod(chrome, [Math.cos(a) * (R + 0.02), 0, Math.sin(a) * (R + 0.02)], [Math.cos(a) * (R + 0.02), 0.44, Math.sin(a) * (R + 0.02)], 0.004, 6);
    }
    for (const s of [1, -1]) b.rod(chrome, [-0.02 + s * 0.26, 0.24, 1.1], [-0.02 + s * 0.42, 0.01, 1.2], 0.008, 8);
    b.rod(chrome, [-0.02, 0.58, 1.0], [-0.02, 0.84, 0.98], 0.014);
    for (const s of [1, -1]) b.rod(chrome, [-0.02, 0.8, 0.98], [-0.02 + s * 0.13, 0.79, 0.92], 0.01, 8);
    // Pedals.
    for (const p of [POINTS.kickPedal, POINTS.hatPedal]) {
      b.box(chrome, 0.09, 0.008, 0.29, place(p.x, 0.045, p.z - 0.02, -0.12), 0.003);
      b.box(black, 0.1, 0.012, 0.32, place(p.x, 0.008, p.z - 0.02), 0.003);
    }
    // Stool.
    b.lathe(black, [[0.0001, 0.03], [0.15, 0.028], [0.17, 0.01], [0.17, -0.03], [0.15, -0.05], [0.0001, -0.05]].reverse() as [number, number][], place(0, SEAT - 0.03, -0.03), 28);
    tripod(0, -0.03, SEAT - 0.08, 0.24, 0.9);
    // Cymbal stands.
    tripod(0.45, 0.52, 0.86, 0.22, 0.2);
    for (const c of CYMBALS.slice(1)) {
      const foot: [number, number] = [c.at[0] + (c.at[0] > 0 ? 0.12 : -0.14), c.at[2] + 0.12];
      tripod(foot[0], foot[1], c.at[1] - 0.12, 0.28, 0.5);
      b.rod(chrome, [foot[0], c.at[1] - 0.16, foot[1]], [c.at[0], c.at[1] - 0.02, c.at[2]], 0.008, 8);
    }
    this.group.add(b.build());

    // Cymbals hang on their own so that they can swing.
    const dish = (r: number, bell: number): readonly (readonly [number, number])[] => [[0.004, bell * 0.42], [bell * 0.5, bell * 0.36], [bell * 0.85, bell * 0.16], [bell, 0], [r * 0.5, -0.006], [r * 0.8, -0.013], [r, -0.021]];
    for (const c of CYMBALS) {
      const q = new Batch();
      if (c.piece === 'hat') q.lathe(bronze, dish(c.r, c.bell).map(([x, y]) => [x, y + 0.021] as const), undefined, 36);
      else q.lathe(bronze, dish(c.r, c.bell), undefined, 40);
      q.rod(chrome, [0, -0.02, 0], [0, c.bell * 0.4 + 0.035, 0], 0.004, 8);
      q.lathe(black, [[0.012, c.bell * 0.4], [0.012, c.bell * 0.4 + 0.014], [0.0001, c.bell * 0.4 + 0.014]], undefined, 14);
      const g = q.build('cast');
      g.position.set(...c.at);
      this.swing.push({ group: g, c });
      this.group.add(g);
    }
    const low = new Batch().lathe(bronze, dish(0.178, 0.045).map(([x, y]) => [x, -y - 0.021] as const), undefined, 36).build('cast');
    low.position.set(0.45, 0.88, 0.52);
    this.group.add(low);
    // Beater of the bass drum pedal.
    this.beater = new Batch().rod(chrome, [0, 0, 0], [0, 0.23, 0], 0.005, 8).rod(head, [0, 0.23, -0.02], [0, 0.23, 0.03], 0.024, 14).build('cast');
    this.beater.position.set(POINTS.kickPedal.x + 0.05, 0.09, 0.73);
    this.group.add(this.beater);
  }

  update(m: Moment, plan: DrumPlan): void {
    let crash = 0;
    for (const { group, c } of this.swing) {
      if (c.piece === 'crash') {
        // The drummer uses the first. The bass drum makes both tremble.
        const i = lastBefore(plan.kick, m.t);
        const since = i >= 0 ? m.t - plan.kick[i].time : 9;
        const s = crash === 0 ? cymbalSwing(plan.cymbals, 'crash', m.t) : 0;
        group.rotation.set(c.tilt[0] - s + 0.006 * Math.exp(-since * 5) * Math.sin(since * 40 + crash++), 0, c.tilt[1] + s * 0.4);
      } else if (c.piece === 'ride') {
        const s = cymbalSwing(plan.cymbals, 'ride', m.t);
        group.rotation.set(c.tilt[0] - s, 0, c.tilt[1] + s * 0.5);
      } else {
        const i = lastBefore(plan.right, m.t);
        const last = i >= 0 ? plan.right[i] : null;
        const open = last?.piece === 'hat' && last.open ? 1 : 0;
        group.position.y = c.at[1] + 0.012 * open;
        const s = cymbalSwing(plan.cymbals, 'hat', m.t) * (open ? 0.6 : 0.12);
        group.rotation.set(-s, 0, s * 0.6);
      }
    }
    const i = lastBefore(plan.kick, m.t);
    const since = i >= 0 ? m.t - plan.kick[i].time : 9;
    const next = i + 1 < plan.kick.length ? plan.kick[i + 1].time - m.t : 9;
    // Back between hits, on the skin at the hit.
    const back = Math.min(1, since / 0.09) * Math.min(1, next / 0.07);
    this.beater.rotation.x = 0.12 - 0.62 * back;
  }
}
