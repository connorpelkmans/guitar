/** The stage: people, instruments, room, light and cameras, moved by the music. */
import { ACESFilmicToneMapping, Group, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer, type Material } from 'three';
import type { BandEvent } from '../../coach/backing';
import type { Chart, Timeline } from '../../engine/chart';
import { buildGuitar, type Built } from './guitars/build';
import { BASSES, defaultChoice, modelOf, validChoice, type GuitarChoice } from './guitars/models';
import { club } from './light';
import { loadPerson } from './people/load';
import { Bassist, Drummer, Guitarist, Percussionist, Singer, type Moment, type Musician } from './people/players';
import { PLAYERS } from './people/who';
import { cutAt, schedule, type Cut, type ShotId } from './perform/camera';
import { bassPlan, drumPlan, ease, leftHand, lineup, plucks, rhythmPart, singing, strokes, type DrumPlan, type Lineup } from './perform/plan';
import { LEVELS } from './quality';
import { backlineOf, buildAmp, type BacklineAmp } from './venue/backline';
import { Batch, free, place } from './venue/batch';
import { Kit, POINTS } from './venue/kit';
import { cable, LOOKS, micStand, pedalboard, Room, wedge } from './venue/set';

export interface StageOptions {
  chart: Chart;
  line: Timeline;
  /** What the band plays, in the same time as `line`. */
  events: readonly BandEvent[];
  guitar: GuitarChoice;
  /** Which person you are. */
  you: string;
  still: boolean;
  /** The amp behind you; the Tone screen can pass its own. */
  amp?: BacklineAmp;
  pedals?: readonly string[];
}

/** What the stage has to know about the player in each frame. */
export interface StageInput {
  position: number;
  running: boolean;
  counting: boolean;
  /** Where the music starts, for the count-in. */
  start: number;
  mood: number;
  cheering: boolean;
}

interface Shot { from: Vector3; to: Vector3; look: Vector3; end: Vector3; fov: number; /** Metres that must fit across. */ wide?: number }

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const RISER = 0.4;

export class StageScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(25, 4, 0.1, 40);
  readonly who: Lineup;
  readonly cuts: Cut[];
  private readonly renderer: WebGLRenderer;
  private readonly room: Room;
  private readonly env: Texture;
  private players: Musician[] = [];
  private you: Guitarist | null = null;
  drummer: Drummer | null = null;
  private kit: Kit | null = null;
  private readonly drums: DrumPlan;
  private readonly props = new Group();
  private shots: Partial<Record<ShotId, Shot>> = {};
  private readonly beats: number[];
  private readonly soft = { playing: 0, mood: 0.5, cheer: 0 };
  private counting: { start: number; plan: DrumPlan } | null = null;
  still: boolean;
  private level = 0;
  private size = { w: 0, h: 0 };
  private gone = false;
  /** For tests and pictures: keeps one camera. */
  only: ShotId | null = null;

  private constructor(canvas: HTMLCanvasElement, private readonly o: StageOptions) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.still = o.still;
    const { events } = o;
    this.drums = drumPlan(events);
    this.who = lineup(o.chart, events);
    this.beats = o.line.beats.map((b) => b.time);
    const small = this.who.setting === 'small';
    const look = small ? LOOKS.small : (LOOKS[o.chart.backing?.style ?? 'rock'] ?? LOOKS.rock);
    this.env = club(this.renderer);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = small ? 0.42 : 0.5;
    this.room = new Room(this.scene, small, look);
    this.scene.add(this.props);
    this.setShots();
    this.cuts = schedule(o.line.bars, o.chart.id, Object.keys(this.shots) as ShotId[], o.chart.bars.map((b, i) => i > 0 && !!b.section));
  }

  /** `calm` is awaited between heavy steps, so that whoever calls can hold them back while music plays. */
  static async create(canvas: HTMLCanvasElement, o: StageOptions, calm: () => Promise<void> = async () => {}): Promise<StageScene> {
    const s = new StageScene(canvas, o);
    try {
      await s.cast(calm);
      await calm();
      // Everything goes to the graphics card before the music starts, not in the middle of it.
      s.update({ position: 0, running: false, counting: false, start: 0, mood: 0.5, cheering: false }, 0, 0);
      await s.renderer.compileAsync(s.scene, s.camera);
      const pictures = new Set<Texture>();
      s.scene.traverse((q) => {
        if (!(q instanceof Mesh)) return;
        for (const m of (Array.isArray(q.material) ? q.material : [q.material]) as Material[]) for (const t of Object.values(m)) if (t instanceof Texture && t.image) pictures.add(t);
      });
      for (const t of pictures) {
        await calm();
        if (s.gone) break;
        s.renderer.initTexture(t);
      }
    } catch (e) {
      s.dispose();
      throw e;
    }
    return s;
  }

  /** Name of the graphics chip, to tell software drawing from a real one. */
  static chip(canvas: HTMLCanvasElement): string | null {
    const gl = canvas.getContext('webgl2');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  }

  private spots(): { you: Vector3; bass: Vector3; singer: Vector3; second: Vector3; drums: Vector3 } {
    return this.who.setting === 'small'
      ? { you: v(this.who.singer || this.who.drums !== 'none' ? 0.35 : 0.1, 0, 0.35), bass: v(-2, 0, 0), singer: v(-0.95, 0, 0.55), second: v(2, 0, 0), drums: v(2, 0, -0.1) }
      : { you: v(1.2, 0, 1.0), bass: v(-1.95, 0, 0.35), singer: v(-0.4, 0, 1.15), second: v(2.95, 0, 0.2), drums: v(0.15, RISER, -2.35) };
  }

  private async cast(calm: () => Promise<void>): Promise<void> {
    const { chart, line } = this.o;
    const at = this.spots();
    const { who } = this;
    const small = who.setting === 'small';
    const { events } = this.o;
    const me = (PLAYERS as readonly string[]).includes(this.o.you) ? this.o.you : PLAYERS[0];
    // The second guitarist and the singer must not look like you.
    const singer = small && me === 'robin' ? 'zoe' : small ? 'robin' : 'zoe';
    const [you, drummer, bassist, second, voice] = await Promise.all([
      loadPerson(me), who.drums !== 'none' ? loadPerson(small ? 'dre' : 'finn') : null, who.bass ? loadPerson('dre') : null, who.second ? loadPerson('luca') : null, who.singer ? loadPerson(singer) : null,
    ]);
    await calm();
    const mine = buildGuitar(validChoice(this.o.guitar), 1024);
    const holds = leftHand(chart, line.notes);
    const part = who.seated ? { holds, strokes: [], plucks: plucks(line.notes) } : { holds, strokes: strokes(line.notes) };
    this.you = new Guitarist(you, at.you, small ? 0.12 : -0.16, mine, part, who.seated ? 0.5 : null, '#2a1c14');
    this.players = [this.you];
    await calm();
    if (bassist) this.players.push(new Bassist(bassist, at.bass, 0.3, buildGuitar({ ...defaultChoice(BASSES[0].id), paint: chart.backing?.style === 'metal' ? 'black' : chart.backing?.style === 'funk' ? 'ash' : 'burst3' }, 512), bassPlan(events), '#15161a'));
    await calm();
    if (second) {
      const other = modelOf(this.o.guitar.model).id === 'regent' ? { ...defaultChoice('ranger') } : { ...defaultChoice('regent'), paint: 'black' };
      this.players.push(new Guitarist(second, at.second, -0.38, buildGuitar(other, 512), rhythmPart(chart, events, line.bars), null, '#101012'));
    }
    if (voice) {
      const s = new Singer(voice, at.singer, small ? 0.22 : 0.06, singing(chart, line.notes, line.bars), who.seated ? 0.5 : null);
      this.players.push(s);
      this.mic(s, small);
    }
    await calm();
    if (drummer && who.drums === 'kit') {
      this.drummer = new Drummer(drummer, at.drums, 0, POINTS, this.drums);
      this.players.push(this.drummer);
      this.kit = new Kit(chart.backing?.style === 'metal' ? '#141416' : chart.backing?.style === 'funk' ? '#b98a3a' : '#7a1518');
      this.kit.group.position.copy(at.drums);
      this.scene.add(this.kit.group);
    } else if (drummer) this.players.push(new Percussionist(drummer, at.drums, -0.35, this.drums, 0.47));
    for (const p of this.players) this.scene.add(p.root);
    await calm();
    this.furnish(at, small);
  }

  private mic(s: Singer, small: boolean): void {
    const b = new Batch();
    const p = s.root.position;
    const f = v(Math.sin(s.root.rotation.y), 0, Math.cos(s.root.rotation.y));
    const lips = 0.137;
    const tip = p.clone().addScaledVector(f, lips + 0.075).setY(s.mouth - 0.02);
    const foot = p.clone().addScaledVector(f, small ? 0.75 : 0.34);
    micStand(b, [foot.x, 0, foot.z], [tip.x, tip.y, tip.z], small);
    this.props.add(b.build());
  }

  private furnish(at: ReturnType<StageScene['spots']>, small: boolean): void {
    const b = new Batch();
    const wood = new MeshStandardMaterial({ color: '#8a5a34', roughness: 0.5 });
    const amp = this.o.amp ?? backlineOf(small ? 'tweed-combo' : { metal: 'modern-stack', funk: 'american-combo', blues: 'tweed-combo', pop: 'chime-combo' }[this.o.chart.backing?.style as string] ?? 'british-stack');
    const acoustic = modelOf(this.o.guitar.model).family === 'Acoustic';
    if (small) {
      const stool = (x: number, z: number): void => {
        const q = b.at(place(x, 0, z));
        q.lathe(wood, [[0.0001, 0.5], [0.165, 0.498], [0.175, 0.485], [0.165, 0.462], [0.0001, 0.462]].reverse() as [number, number][]);
        for (let i = 0; i < 4; i++) {
          const a = 0.78 + (i * Math.PI) / 2;
          q.rod(wood, [Math.cos(a) * 0.12, 0.47, Math.sin(a) * 0.12], [Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19], 0.013);
        }
        q.lathe(wood, [[0.152, 0.2], [0.162, 0.2], [0.162, 0.214], [0.152, 0.214]], undefined, 24);
      };
      stool(at.you.x, at.you.z - 0.03);
      if (this.who.singer) stool(at.singer.x, at.singer.z - 0.03);
      if (this.who.drums !== 'none') b.box(wood, 0.3, 0.47, 0.3, place(at.drums.x, 0.235, at.drums.z + 0.02, 0, -0.35), 0.008);
      if (!acoustic) {
        buildAmp(b.at(place(at.you.x - 0.75, 0, at.you.z - 1.4, 0, 0.3)), amp);
        cable(b, [at.you.x - 0.75, 0.3, at.you.z - 1.4], [at.you.x - 0.1, 0.02, at.you.z - 0.1], 'you');
      }
    } else {
      buildAmp(b.at(place(at.you.x + 0.75, 0, -1.55, 0, -0.08)), amp);
      if (amp.kind === 'stack') buildAmp(b.at(place(at.you.x + 0.75 + amp.width + 0.05, 0, -1.55, 0, -0.08)), amp);
      buildAmp(b.at(place(-2.35, 0, -1.55, 0, 0.12)), backlineOf('bass-fridge'));
      if (this.who.second) buildAmp(b.at(place(at.second.x + 0.55, 0, -1.4, 0, -0.2)), backlineOf(amp.id === 'chime-combo' ? 'american-combo' : 'chime-combo'));
      const pedals = this.o.pedals ?? ['#c9771d', '#2f7a4d', '#d8d3c4', '#2b5fa8', '#b8272b'];
      if (pedals.length) pedalboard(b, place(at.you.x + 0.12, 0, at.you.z + 0.62, 0, 0.1), pedals);
      wedge(b, place(at.you.x - 0.55, 0, 2.15, 0, 0.12));
      wedge(b, place(at.singer.x - 0.15, 0, 2.2));
      wedge(b, place(at.bass.x + 0.1, 0, 1.85, 0, -0.2));
      cable(b, [at.you.x + 0.35, 0.03, at.you.z + 0.62], [at.you.x + 0.75, 0.05, -1.35], 'a');
      cable(b, [at.you.x - 0.12, 0.03, at.you.z - 0.05], [at.you.x - 0.05, 0.05, at.you.z + 0.6], 'b');
      cable(b, [at.bass.x - 0.1, 0.03, at.bass.z], [-2.35, 0.1, -1.3], 'c');
      cable(b, [at.singer.x, 0.02, at.singer.z + 0.34], [-3.6, 0.01, 1.9], 'd');
      if (this.who.second) cable(b, [at.second.x, 0.03, at.second.z], [at.second.x + 0.5, 0.1, -1.2], 'e');
    }
    this.props.add(b.build());
  }
  private setShots(): void {
    const at = this.spots();
    const near = (p: Vector3, x: number, y: number, z: number): Vector3 => p.clone().add(v(x, y, z));
    const shot = (from: Vector3, to: Vector3, look: Vector3, fov: number, end = look, wide?: number): Shot => ({ from, to, look, end, fov, wide });
    const { you, bass, singer, second, drums } = at;
    if (this.who.setting === 'small') {
      const alone = !this.who.singer && this.who.drums === 'none';
      this.shots = {
        wide: shot(v(0.5, 1.25, 5.4), v(0.1, 1.2, 5), v(alone ? 0.15 : 0.4, 0.86, 0), 16.5, undefined, alone ? 4 : 4.6),
        you: shot(near(you, -0.85, 1.15, 2.1), near(you, -0.45, 1.1, 2.0), near(you, 0.16, 0.98, 0.1), 29),
        youLow: shot(near(you, 1.35, 0.75, 1.75), near(you, 1.0, 0.7, 1.9), near(you, 0.12, 0.9, 0.1), 28),
        hands: shot(near(you, -0.45, 1.0, 1.25), near(you, -0.25, 0.98, 1.3), near(you, -0.05, 0.8, 0.25), 25),
        neck: shot(near(you, 1.15, 1.12, 1.0), near(you, 0.95, 1.05, 1.15), near(you, 0.2, 0.98, 0.25), 30),
        ...(this.who.singer ? { singer: shot(near(singer, 0.7, 1.25, 1.9), near(singer, 0.4, 1.2, 1.9), near(singer, 0.1, 1.05, 0), 27) } : {}),
        ...(this.who.drums !== 'none' ? { drums: shot(near(drums, -0.9, 1.1, 2.1), near(drums, -0.6, 1.05, 2.2), near(drums, -0.1, 0.88, 0.1), 31) } : {}),
      };
      return;
    }
    this.shots = {
      wide: shot(v(0.75, 1.62, 8.3), v(0.25, 1.55, 7.9), v(0.48, 1.22, 0), 13.6, undefined, 7.4),
      you: shot(near(you, -0.75, 1.42, 2.5), near(you, -0.35, 1.38, 2.4), near(you, 0.2, 1.23, 0), 28),
      youLow: shot(near(you, 0.95, 0.5, 2.0), near(you, 0.55, 0.46, 2.1), near(you, 0.12, 1.16, 0), 33),
      neck: shot(near(you, 1.5, 1.5, 1.15), near(you, 1.25, 1.46, 1.35), near(you, 0.12, 1.3, 0.1), 31),
      hands: shot(near(you, -0.4, 1.28, 1.35), near(you, -0.12, 1.24, 1.4), near(you, 0.06, 1.08, 0.2), 25),
      balcony: shot(v(-3.6, 3.0, 5.6), v(-2.9, 2.9, 5.7), v(0.35, 0.95, -0.2), 21),
      back: shot(v(-1.5, 2.05, -2.95), v(-0.9, 1.95, -2.95), v(0.5, 1.0, 2.2), 38),
      ...(this.who.drums === 'kit' ? {
        drums: shot(near(drums, -0.95, 1.75, 2.7), near(drums, -0.55, 1.7, 2.7), near(drums, 0, 0.97, 0.3), 26),
        drumsSide: shot(near(drums, -1.75, 1.55, -0.1), near(drums, -1.7, 1.5, 0.3), near(drums, 0.1, 0.94, 0.35), 33),
      } : {}),
      ...(this.who.bass ? { bass: shot(near(bass, -0.55, 1.4, 2.5), near(bass, -0.2, 1.35, 2.45), near(bass, 0.24, 1.2, 0), 28) } : {}),
      ...(this.who.singer ? { singer: shot(near(singer, -0.85, 1.5, 1.95), near(singer, -0.6, 1.5, 1.85), near(singer, 0.08, 1.42, 0), 22) } : {}),
      ...(this.who.second ? { second: shot(near(second, -1.1, 1.35, 2.3), near(second, -0.8, 1.3, 2.3), near(second, 0.12, 1.2, 0), 27) } : {}),
    };
  }

  private moment(i: StageInput, now: number, dt: number): Moment {
    const t = i.position;
    const { beats, soft } = this;
    const k = 1 - Math.exp(-dt * 4);
    soft.playing += ((i.running && !i.counting ? 1 : i.counting ? 0.55 : 0) - soft.playing) * k;
    soft.mood += (i.mood - soft.mood) * (1 - Math.exp(-dt * 1.2));
    soft.cheer += ((i.cheering ? 1 : 0) - soft.cheer) * (1 - Math.exp(-dt * 3));
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    const at = lo - 1;
    const long = beats.length > 1 ? beats[1] - beats[0] : 0.5;
    const from = at < 0 ? beats[0] + Math.floor((t - beats[0]) / long) * long : beats[at];
    const to = at < 0 ? from + long : (beats[at + 1] ?? from + long);
    const beat = Math.max(0, Math.min(0.999, (t - from) / Math.max(0.05, to - from)));
    const n = at < 0 ? Math.floor((t - beats[0]) / long) : at;
    return { t, now, beat, count: n + beat, playing: soft.playing, mood: soft.mood, cheer: soft.cheer < 0.01 ? 0 : soft.cheer };
  }

  /** Moves everything. `now` and `dt` are real seconds. */
  update(i: StageInput, now: number, dt: number): void {
    const m = this.moment(i, now, dt);
    if (i.counting && this.drummer && this.counting?.start !== i.start) {
      // Four clicks of the sticks before the music.
      const beat = this.beats.length > 1 ? this.beats[1] - this.beats[0] : 0.5;
      const clicks = [4, 3, 2, 1].map((n) => ({ time: i.start - n * beat, piece: 'sticks' as const, gain: 0.5 }));
      const after = (h: DrumPlan['left']): DrumPlan['left'] => h.filter((x) => x.time >= i.start - 1e-3);
      this.counting = { start: i.start, plan: { ...this.drums, left: [...clicks, ...after(this.drums.left)], right: [...clicks, ...after(this.drums.right)] } };
      this.drummer.plan = this.counting.plan;
    } else if (!i.counting && this.counting && this.drummer && m.t > this.counting.start + 1) {
      this.drummer.plan = this.drums;
      this.counting = null;
    }
    for (const p of this.players) p.update(m);
    this.kit?.update(m, this.drums);
    this.room.update(m);
    this.aim(m);
  }

  private aim(m: Moment): void {
    const { cut, along } = cutAt(this.cuts, Math.max(0, m.t));
    const id = this.only ?? (this.still ? 'wide' : m.playing > 0.05 || m.t > 0.01 ? cut.shot : 'wide');
    const s = this.shots[id] ?? this.shots.wide!;
    const k = this.still || this.only ? 0.5 : ease(along);
    const c = this.camera;
    c.position.lerpVectors(s.from, s.to, k);
    if (!this.still) {
      c.position.x += 0.012 * Math.sin(m.now * 0.7);
      c.position.y += 0.008 * Math.sin(m.now * 0.9 + 1);
    }
    // A long low strip has room to spare at the sides: come closer, from the knees up.
    const close = s.wide ? Math.max(0, Math.min(1, (c.aspect - 6.5) / 2)) : 0;
    const look = v(0, 0, 0).lerpVectors(s.look, s.end, k);
    look.y += close * 0.16;
    c.lookAt(look);
    // A narrow picture needs a wider lens to keep everybody in it.
    let fov = s.fov * (1 - close * 0.34);
    if (s.wide) fov = Math.max(fov, (2 * Math.atan(s.wide / 2 / c.aspect / c.position.distanceTo(s.look)) * 180) / Math.PI);
    if (Math.abs(c.fov - fov) > 0.01) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  setQuality(level: number): void {
    this.level = level;
    const q = LEVELS[level];
    this.room.key.castShadow = q.shadows;
    this.room.beams(q.beams);
    this.size = { w: 0, h: 0 };
  }

  render(w: number, h: number, dpr: number): void {
    const { size, renderer, camera } = this;
    if (w !== size.w || h !== size.h) {
      this.size = { w, h };
      renderer.setPixelRatio(Math.min(dpr, LEVELS[this.level].ratio));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    renderer.render(this.scene, camera);
  }

  get guitar(): Built | null { return this.you?.guitar ?? null; }
  get info(): { triangles: number; calls: number } { return { triangles: this.renderer.info.render.triangles, calls: this.renderer.info.render.calls }; }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    for (const p of this.players) p.dispose();
    free(this.scene);
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
