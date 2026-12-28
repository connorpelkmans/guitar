/** The band moves to the real music: who plays what and when, camera cuts, and hands that land where the notes are. */
import { readFileSync, readdirSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { backingFor, isBass } from '../src/coach/backing';
import { timeline, type Chart } from '../src/engine/chart';
import { buildGuitar } from '../src/ui/stage3d/guitars/build';
import { fretX, stringY, stringZ } from '../src/ui/stage3d/guitars/layout';
import { BASSES, defaultChoice } from '../src/ui/stage3d/guitars/models';
import { assemble, readPerson, type Person } from '../src/ui/stage3d/people/load';
import { Bassist, Drummer, Guitarist, type Moment } from '../src/ui/stage3d/people/players';
import { bend } from '../src/ui/stage3d/people/rig';
import { PEOPLE, personOf, PLAYERS } from '../src/ui/stage3d/people/who';
import { cutAt, schedule, type ShotId } from '../src/ui/stage3d/perform/camera';
import { BASS_TUNING, bassPlan, cymbalSwing, drumPlan, leftHand, lineup, mood, mouthAt, pickAt, plucks, singing, strikeAt, strokes, vowels } from '../src/ui/stage3d/perform/plan';
import { Governor, isSoftware, LEVELS } from '../src/ui/stage3d/quality';
import { POINTS } from '../src/ui/stage3d/venue/kit';

const charts = readdirSync('src/charts').map((f) => JSON.parse(readFileSync(`src/charts/${f}`, 'utf8')) as Chart);
const songs = charts.filter((c) => c.kind !== 'lesson');
const byId = (id: string): Chart => charts.find((c) => c.id === id)!;

const person = (id: string): Person => {
  const b = readFileSync(`public/people/${id}.bin`);
  const f = readPerson(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  return assemble(personOf(id), f.bones, f.geometry, []);
};
const at = (t: number): Moment => ({ t, now: t, beat: 0, count: 0, playing: 1, mood: 0.6, cheer: 0 });
const share = (list: readonly number[], limit: number): number => list.filter((x) => x <= limit).length / list.length;

describe('what the band plays', () => {
  it('gives every drum of the backing to a hand or a foot, at its own time', () => {
    for (const c of songs) {
      const events = backingFor(c);
      const plan = drumPlan(events);
      const hands = [...plan.right, ...plan.left];
      for (const e of events) {
        const piece = { kick: 'kick', snare: 'snare', 'big-snare': 'snare', clap: 'snare', snap: 'snare', rim: 'snare', hat: 'hat', tick: 'hat', 'open-hat': 'hat', ride: 'ride', crash: 'crash' }[e.sound as string];
        if (!piece) continue;
        const list = piece === 'kick' ? plan.kick : hands;
        expect(list.some((h) => Math.abs(h.time - e.time) < 1e-6 && (h.piece === piece || h.piece === 'crash')), `${c.id} ${e.sound} at ${e.time}`).toBe(true);
      }
      for (const hand of [plan.left, plan.right]) for (let i = 1; i < hand.length; i++) expect(hand[i].time).toBeGreaterThan(hand[i - 1].time);
    }
  });
  it('has the stick down on the hit and up before and after it', () => {
    const hits = [{ time: 1, piece: 'hat' as const, gain: 0.7 }, { time: 1.5, piece: 'snare' as const, gain: 0.7 }];
    expect(strikeAt(hits, 1.5).lift).toBeLessThan(0.002);
    expect(strikeAt(hits, 1.38).lift).toBeGreaterThan(0.02);
    expect(strikeAt(hits, 1.6).lift).toBeGreaterThan(0.01);
    expect(strikeAt(hits, 1.5).to ?? strikeAt(hits, 1.5).from).toBe('snare');
  });
  it('lets only the cymbal that was hit swing, and calms it down', () => {
    const hits = [{ time: 1, piece: 'crash' as const, gain: 1 }];
    const wide = (t0: number): number => Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(cymbalSwing(hits, 'crash', t0 + i * 0.02))));
    expect(cymbalSwing(hits, 'crash', 0.9)).toBe(0);
    expect(wide(1)).toBeGreaterThan(3 * wide(2.4));
    expect(cymbalSwing(hits, 'ride', 1.1)).toBe(0);
  });
  it('puts bass notes on the neck at their real pitch', () => {
    for (const c of songs) for (const [i, n] of bassPlan(backingFor(c)).entries()) {
      const e = backingFor(c).filter((x) => isBass(x.sound))[i];
      expect(n.time).toBe(e.time);
      expect((BASS_TUNING[n.string] + n.fret - e.midi!) % 12).toBe(0);
      expect(n.fret).toBeGreaterThanOrEqual(0);
      expect(n.fret).toBeLessThanOrEqual(14);
    }
  });
  it('strikes the strings the chart asks for, when it asks for them', () => {
    for (const c of songs.filter((x) => x.path !== 'fingerstyle')) {
      const { notes } = timeline(c);
      const list = strokes(notes);
      for (const n of notes) {
        if (n.how !== 'pluck') continue;
        const s = list.find((x) => Math.abs(x.time - n.time) < 0.03);
        expect(s, `${c.id} at ${n.time}`).toBeTruthy();
        const [lo, hi] = [Math.min(s!.from, s!.to), Math.max(s!.from, s!.to)];
        expect(n.string).toBeGreaterThanOrEqual(lo - 1);
        expect(n.string).toBeLessThanOrEqual(hi + 1);
      }
    }
  });
  it('lowers the palm for muted notes', () => {
    const { notes } = timeline(byId('r4-palm-mute'));
    const list = strokes(notes);
    const muted = notes.find((n) => n.palmMute)!;
    expect(pickAt(list, muted.time).mute).toBeGreaterThan(0.9);
    expect(pickAt(strokes(timeline(byId('s1-first-light')).notes), 1).mute).toBe(0);
  });
  it('sings only where there are words, with a mouth for each vowel', () => {
    expect(vowels('Amazing grace').length).toBe(4);
    const c = byId('s5-amazing-grace');
    const line = timeline(c);
    const words = singing(c, line.notes, line.bars);
    expect(words.length).toBeGreaterThan(10);
    expect(Math.max(...words.map((w) => mouthAt(words, (w.time + w.end) / 2).open))).toBeGreaterThan(0.4);
    expect(mouthAt(words, words[words.length - 1].end + 2).open).toBe(0);
    expect(singing(byId('s8-static'), timeline(byId('s8-static')).notes, timeline(byId('s8-static')).bars)).toEqual([]);
  });
  it('sends the right people on stage', () => {
    const who = (id: string): ReturnType<typeof lineup> => lineup(byId(id), backingFor(byId(id)));
    expect(who('s8-static')).toMatchObject({ setting: 'band', drums: 'kit', bass: true, second: true, seated: false });
    expect(who('s4-slow-river')).toMatchObject({ setting: 'small', bass: false, second: false, seated: true });
    expect(who('s6-greensleeves').singer).toBe(true);
    expect(who('k4-fur-elise')).toMatchObject({ drums: 'none', singer: false });
  });
  it('follows how you play, within limits', () => {
    expect(mood([], 0)).toBe(0.5);
    const good = mood(Array(12).fill(true), 40);
    const bad = mood(Array(12).fill(false), 0);
    expect(good).toBeGreaterThan(0.8);
    expect(bad).toBeLessThan(0.2);
    expect(good).toBeLessThanOrEqual(1);
    expect(bad).toBeGreaterThanOrEqual(0);
  });
});

describe('camera', () => {
  const shots: ShotId[] = ['wide', 'you', 'youLow', 'neck', 'hands', 'drums', 'bass', 'singer', 'second', 'balcony'];
  it('cuts on bar lines, never too fast, never to the same picture', () => {
    for (const c of songs) {
      const { bars } = timeline(c);
      const cuts = schedule(bars, c.id, shots);
      expect(cuts[0].time).toBeLessThanOrEqual(0);
      expect(cuts[0].shot).toBe('wide');
      for (let i = 1; i < cuts.length; i++) {
        expect(bars.some((b) => Math.abs(b - cuts[i].time) < 1e-6), `${c.id} cut ${i}`).toBe(true);
        expect(cuts[i].time - cuts[i - 1].time).toBeGreaterThanOrEqual(6.5 - 1e-6);
        expect(cuts[i].shot).not.toBe(cuts[i - 1].shot);
        expect(cuts[i].time).toBeCloseTo(cuts[i - 1].end, 6);
      }
      expect(schedule(bars, c.id, shots)).toEqual(cuts);
      for (const t of [0, bars[bars.length - 1] / 2, bars[bars.length - 1] + 20]) {
        const { along } = cutAt(cuts, t);
        expect(along).toBeGreaterThanOrEqual(0);
        expect(along).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('joints', () => {
  it('bends two bones so that the end arrives and nothing stretches', () => {
    const a = new Vector3(0.2, 1.4, 0);
    for (const [x, y, z] of [[0.3, 1.1, 0.35], [0.1, 1.5, 0.45], [-0.1, 1.2, 0.3], [0.4, 1.0, 0.1]]) {
      const target = new Vector3(x, y, z);
      const elbow = new Vector3();
      const end = new Vector3();
      bend(a, target, 0.29, 0.26, new Vector3(0.5, -1, -0.2), elbow, end);
      expect(end.distanceTo(target)).toBeLessThan(1e-6);
      expect(elbow.distanceTo(a)).toBeCloseTo(0.29, 6);
      expect(elbow.distanceTo(end)).toBeCloseTo(0.26, 6);
      expect(elbow.y).toBeLessThan((a.y + end.y) / 2);
    }
    // Too far away: a straight arm, no longer than it is.
    const [elbow, end] = [new Vector3(), new Vector3()];
    bend(a, new Vector3(3, 1.4, 0), 0.29, 0.26, new Vector3(0, -1, 0), elbow, end);
    expect(end.distanceTo(a)).toBeLessThanOrEqual(0.55);
    expect(end.distanceTo(a)).toBeGreaterThan(0.54);
    {
    }
  });
});

describe('hands on the instruments', () => {
  it.each(PLAYERS.map((p) => [p] as const))('%s presses the frets of the chart', (id) => {
    const miss: number[] = [];
    const fret: number[] = [];
    for (const [k, model] of (['regent', 'meridian', 'blueroom', 'willow', 'orbit'] as const).entries()) {
      const g = buildGuitar(defaultChoice(model), 32);
      const { scale } = g.model;
      for (const c of songs.filter((_, i) => i % 2 === k % 2)) {
        const { notes } = timeline(c);
        const holds = leftHand(c, notes);
        const seated = c.path === 'fingerstyle';
        const p = new Guitarist(person(id), new Vector3(), 0, g, seated ? { holds, strokes: [], plucks: plucks(notes) } : { holds, strokes: strokes(notes) }, seated ? 0.5 : null, '#000');
        for (const n of notes.slice(0, 100)) {
          if (n.fret === 0) continue;
          const t = n.time + 0.012;
          p.update(at(t));
          const hold = [...holds].reverse().find((h) => h.time <= t)!;
          const press = hold.presses.find((q) => q.fret === n.fret && (q.string === n.string || (q.to !== undefined && n.string > q.string && n.string <= q.to)));
          expect(press, `${c.id}: string ${n.string} fret ${n.fret} at ${n.time}`).toBeTruthy();
          if (press!.string !== n.string) continue;
          p.root.updateMatrixWorld(true);
          const tip = g.group.worldToLocal(p.root.localToWorld(p.rig.tip('L', press!.finger).clone()));
          fret.push(Math.max(0, fretX(scale, n.fret) - tip.x, tip.x - fretX(scale, n.fret - 1)));
          // The bone ends inside the fingertip, some millimetres above the string.
          miss.push(Math.hypot(tip.y - stringY(g.model, n.string, tip.x), Math.max(0, Math.abs(tip.z - stringZ(g.model, tip.x)) - 7)));
        }
      }
    }
    expect(miss.length).toBeGreaterThan(1000);
    expect(share(fret, 1)).toBeGreaterThan(0.99);
    // Neighbouring strings are 7 to 9 mm apart.
    expect(share(miss, 5)).toBeGreaterThan(0.95);
    expect(Math.max(...miss)).toBeLessThan(16);
  });

  it('the drummer’s sticks land on the drum that sounds', () => {
    const off: number[] = [];
    let crashes = 0;
    for (const c of songs) {
      const plan = drumPlan(backingFor(c));
      if (lineup(c, backingFor(c)).drums !== 'kit') continue;
      const d = new Drummer(person('finn'), new Vector3(), 0, POINTS, plan);
      for (const [side, hits] of [['R', plan.right], ['L', plan.left]] as const) for (const h of hits.slice(0, 80)) {
        d.update(at(h.time));
        const point = POINTS.at[h.piece];
        if (h.piece === 'crash') crashes++;
        const tip = d.tipOf(side);
        off.push(Math.hypot(Math.hypot(tip.x - point.x, tip.z - point.z) > 0.06 ? 1 : 0, tip.y - point.y));
        // And the hand is still holding the stick.
        expect(d.sticks[side].position.distanceTo(d.rig.at(`${side}_Hand`))).toBeLessThan(0.16);
      }
    }
    expect(off.length).toBeGreaterThan(500);
    expect(crashes).toBeGreaterThan(10);
    expect(Math.max(...off)).toBeLessThan(0.012);
  });

  it('the bassist frets the notes of the backing', () => {
    const g = buildGuitar(defaultChoice(BASSES[0].id), 32);
    const miss: number[] = [];
    for (const c of songs) {
      const notes = bassPlan(backingFor(c));
      const b = new Bassist(person('dre'), new Vector3(), 0, g, notes, '#000');
      for (const n of notes.slice(0, 60)) {
        if (n.fret === 0) continue;
        b.update(at(n.time + 0.012));
        b.root.updateMatrixWorld(true);
        // Whichever finger is on the note.
        miss.push(Math.min(...[1, 2, 3, 4].map((f) => {
          const tip = g.group.worldToLocal(b.root.localToWorld(b.rig.tip('L', f).clone()));
          return Math.hypot(Math.max(0, fretX(g.model.scale, n.fret) - tip.x, tip.x - fretX(g.model.scale, n.fret - 1)), tip.y - stringY(g.model, n.string, tip.x));
        })));
      }
    }
    expect(miss.length).toBeGreaterThan(200);
    expect(share(miss, 6)).toBeGreaterThan(0.95);
  });
});

describe('people', () => {
  it('has a file for everyone, with weights that add up and no stretched bones', () => {
    for (const { id } of PEOPLE) {
      const p = person(id);
      const w = p.mesh.geometry.getAttribute('skinWeight');
      for (let i = 0; i < w.count; i += 97) expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 1);
      const g = new Guitarist(p, new Vector3(), 0, buildGuitar(defaultChoice('meridian'), 16), { holds: [], strokes: [] }, null, '#000');
      g.update(at(1));
      const size = new Vector3();
      for (const b of p.bones) {
        b.matrixWorld.decompose(new Vector3(), new Quaternion(), size);
        expect(size.x).toBeCloseTo(1, 3);
        expect(new Matrix4().copy(b.matrixWorld).elements.every(Number.isFinite)).toBe(true);
      }
    }
  });
  it('keeps the licence next to them', () => {
    expect(readFileSync('public/people/LICENSE.txt', 'utf8')).toMatch(/MIT License/);
  });
});

describe('staying out of the way', () => {
  const run = (g: Governor, gap: number, work: number, n = 40): string[] => Array.from({ length: n }, () => g.frame(gap, work)).filter((v) => v !== 'keep');
  it('does nothing while frames come in time', () => {
    expect(run(new Governor(), 33, 5, 400)).toEqual([]);
  });
  it('steps down one level at a time, then hides', () => {
    const g = new Governor();
    expect(run(g, 70, 9, 40 * LEVELS.length)).toEqual([...Array(LEVELS.length - 1).fill('lower'), 'hide']);
  });
  it('hides at once when drawing is hopeless', () => {
    expect(run(new Governor(), 300, 120)).toEqual(['hide']);
  });
  it('forgives a hiccup and a page that was away', () => {
    const g = new Governor();
    expect([...run(g, 200, 5, 5), ...run(g, 33, 5, 80), g.frame(5000, 4)].filter((v) => v !== 'keep')).toEqual([]);
  });
  it('knows drawing without a graphics card', () => {
    expect(isSoftware('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftware('Microsoft Basic Render Driver')).toBe(true);
    expect(isSoftware('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(isSoftware('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)')).toBe(false);
  });
});
