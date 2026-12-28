/**
 * Plays a chart with the band, listens to the player and keeps score. No React in here.
 *
 * Everything is timed by the audio clock: a pass has an anchor (audio time of its first beat), and any
 * position in the piece is found from that. Frames only decide how often it is drawn.
 */
import { Band } from '../audio/band/band';
import type { Recording } from '../audio/recording';
import { SimInput } from '../audio/simInput';
import { backingFor, type BandEvent } from '../coach/backing';
import { grade, type Report } from '../coach/grade';
import { pumps } from '../coach/pop';
import { miniLoop, startTrainer, afterPass, troubleNotes, type TrainerState } from '../coach/trainer';
import { barBeats, engineFret, timeline, type Chart, type TimedNote, type Timeline } from '../engine/chart';
import type { JudgedNote, NoteDetail } from '../engine/judge';
import type { SessionEvent } from '../engine/session';
import { secondsAt, type TrackMap } from '../engine/track/fit';
import { lowestHz } from '../engine/tuning';
import { perform } from '../engine/sim/performer';
import { sim } from './sim';
import { audio, timingOffset } from './state';

export type PlayerPhase = 'ready' | 'count' | 'play' | 'grading' | 'done' | 'paused';
export type PlayMode = 'perform' | 'wait' | 'demo';

/** Part of a piece, seconds at written tempo. */
export interface Section {
  from: number;
  to: number;
}

export interface PlayerState {
  phase: PlayerPhase;
  mode: PlayMode;
  /** Percent of the written tempo. */
  speed: number;
  section: Section | null;
  loop: boolean;
  band: boolean;
  streak: number;
  bestStreak: number;
  points: number;
  /** Beats left before the music starts. */
  count: number | null;
  last: { verdict: JudgedNote['verdict']; at: number } | null;
  report: Report | null;
  /** Report belongs to a run of the whole piece in time, so it counts. */
  counts: boolean;
  trainer: TrainerState | null;
  passes: number;
  /** Wait mode: what I'm waiting for, and what I heard instead. */
  waitingFor: TimedNote[] | null;
  heardInstead: number | null;
}

const LOOKAHEAD = 0.35;
const PASS_IDS = 100000;
/** After the last note: long enough for its verdict to arrive. */
const TAIL = 0.65;
const multiplier = (streak: number): number => (streak >= 40 ? 4 : streak >= 20 ? 3 : streak >= 10 ? 2 : 1);

let runs = 0;

export class Player {
  readonly line: Timeline;
  /** Verdicts of the pass on screen, by note id. */
  marks = new Map<number, JudgedNote>();
  private details = new Map<number, NoteDetail>();
  private extras = 0;
  state: PlayerState;
  private readonly listeners = new Set<() => void>();
  /** The band's part, on the same clock as `line`. */
  readonly events: BandEvent[];
  /** Someone's own recording in place of the band, and where in it the piece starts. */
  readonly track: { recording: Recording; map: TrackMap; origin: number } | null;
  private band: Band | null = null;
  private demoGuitar: SimInput | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private off: (() => void) | undefined;
  private run = 0;
  private pass = 0;
  /** Audio time of `begin` in the current pass. */
  private anchor = 0;
  /** Where this pass starts: the section's start, or the bar where a paused run goes on. */
  private begin = 0;
  private from = 0;
  private to: number;
  private nextEvent = 0;
  private gradeAt = Infinity;
  private countIn: number[] = [];
  /** Wait mode: where the picture is, and where it is heading. */
  private waitPos = 0;
  private waitAt = 0;
  private groups: TimedNote[][] = [];
  private group = 0;
  private armed: number[] = [];
  private streakGroups = new Set<number>();
  private broken = new Set<number>();

  constructor(readonly chart: Chart, opts: { speed?: number; trainer?: boolean; track?: { recording: Recording; map: TrackMap } | null } = {}) {
    const map = opts.track?.map;
    const origin = map ? secondsAt(map, 0) : 0;
    this.track = opts.track ? { ...opts.track, origin } : null;
    // With a recording, the piece runs exactly as its beats do.
    const clock = map ? (q: number): number => secondsAt(map, q) - origin : undefined;
    this.line = timeline(chart, 1, clock);
    this.to = this.line.seconds;
    this.events = backingFor(chart);
    if (clock) this.events = this.events.map((e) => {
      const q = (e.time * chart.bpm) / 60;
      return { ...e, time: clock(q), duration: e.duration && clock(q + (e.duration * chart.bpm) / 60) - clock(q) };
    });
    const trainer = opts.trainer ? startTrainer(opts.speed) : null;
    this.state = {
      phase: 'ready', mode: 'perform', speed: trainer?.speed ?? opts.speed ?? 100, section: null, loop: !!trainer, band: true, streak: 0, bestStreak: 0,
      points: 0, count: null, last: null, report: null, counts: false, trainer, passes: 0, waitingFor: null, heardInstead: null,
    };
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(p: Partial<PlayerState>): void {
    this.state = { ...this.state, ...p };
    for (const l of this.listeners) l();
  }

  private get rate(): number {
    return this.state.speed / 100;
  }

  /** Average tempo in quarter notes per minute. */
  get bpm(): number {
    return (60 * this.chart.bars.reduce((a, b) => a + barBeats(this.chart, b), 0)) / this.line.seconds;
  }

  get running(): boolean {
    return this.state.phase === 'count' || this.state.phase === 'play' || this.state.phase === 'grading';
  }

  /** What the player hears right now, as a position in the piece (seconds at written tempo). */
  get position(): number {
    const { phase, mode } = this.state;
    if (phase === 'ready') return this.from;
    if (mode === 'wait') return this.waitPos;
    if (phase === 'paused' || phase === 'done') return this.waitPos;
    return Math.min(this.to + 0.5, this.begin + (audio.heardTime - this.anchor) * this.rate);
  }

  private inSection(): TimedNote[] {
    return this.line.notes.filter((n) => n.time >= this.from - 1e-3 && n.time < this.to - 1e-3);
  }

  setSpeed(speed: number): void {
    const v = Math.max(40, Math.min(100, speed));
    const trainer = this.state.trainer ? { ...this.state.trainer, speed: v, clean: 0, failed: 0, change: null } : null;
    const again = this.running && this.state.mode !== 'wait';
    this.set({ speed: v, trainer });
    if (again) this.start(this.state.mode);
  }

  setBand(band: boolean): void {
    this.set({ band });
    if (!audio.ctx) return;
    for (const o of [this.band?.output, this.track?.recording.output]) o?.gain.setTargetAtTime(band ? 1 : 0, audio.ctx.currentTime, 0.02);
  }

  setSection(section: Section | null, loop = section !== null): void {
    const again = this.running ? this.state.mode : null;
    this.stop();
    this.from = section?.from ?? 0;
    this.to = section?.to ?? this.line.seconds;
    this.marks = new Map();
    this.set({ section, loop: loop || !!this.state.trainer, phase: 'ready', report: null });
    if (again) this.start(again);
  }

  /** Has the band's sounds made before they are needed. */
  warmUp(): void {
    if (!audio.ctx) return;
    this.band ??= new Band(audio.ctx, pumps(this.chart));
    this.band.output.connect(audio.master!);
    if (this.track) this.track.recording.output.connect(audio.master!);
    else void this.band.prepare(this.events, this.rate);
  }

  start(mode: PlayMode = 'perform', resumeAt?: number): void {
    if (!audio.ctx) return;
    const resuming = resumeAt !== undefined;
    this.halt();
    this.run = ++runs;
    if (!resuming) this.pass = 0;
    this.off = audio.on((e) => this.hear(e));
    this.warmUp();
    this.band!.output.gain.value = this.state.band ? 1 : 0;
    if (this.track) this.track.recording.output.gain.value = this.state.band ? 1 : 0;
    if (resuming) this.set({ mode, last: null });
    else this.set({ mode, streak: 0, bestStreak: 0, points: 0, report: null, last: null, passes: 0, waitingFor: null, heardInstead: null });
    if (mode !== 'demo') audio.command({ type: 'judge-start', run: this.run, options: { wait: mode === 'wait' }, lowestHz: lowestHz(this.line.open) });
    if (mode === 'wait') this.beginWaiting(resuming);
    else this.beginPass(resumeAt);
    this.timer = setInterval(() => this.tick(), 25);
  }

  private beginPass(resumeAt?: number): void {
    this.pass++;
    this.begin = resumeAt ?? this.from;
    const past = (id: number): boolean => resumeAt !== undefined && this.line.notes[id].time < resumeAt - 1e-3;
    this.marks = new Map([...this.marks].filter(([id]) => past(id)));
    this.details = new Map([...this.details].filter(([id]) => past(id)));
    if (resumeAt === undefined) this.extras = 0;
    this.streakGroups.clear();
    this.broken.clear();
    const chart = this.chart;
    const firstBar = Math.max(0, this.line.bars.findIndex((b, i) => this.begin >= b - 1e-3 && this.begin < (this.line.bars[i + 1] ?? Infinity) - 1e-3));
    const [n, d] = chart.bars[firstBar]?.meter ?? chart.meter;
    // Count a normal bar, also when the piece starts with a pickup.
    const [cn, cd] = barBeats(chart, chart.bars[firstBar]) < 2 ? chart.meter : [n, d];
    const beat = (this.line.bars[firstBar + 1] - this.line.bars[firstBar]) / barBeats(chart, chart.bars[firstBar]) / this.rate;
    const compound = cd === 8 && cn % 3 === 0;
    const clicks = compound ? cn / 3 : cn;
    const each = ((cn * 4) / cd / clicks) * beat;
    // A pickup bar ends the count: "1, 2, (3) a-".
    const lead = 0.25;
    this.anchor = audio.ctx!.currentTime + lead + clicks * each;
    this.countIn = Array.from({ length: clicks }, (_, i) => this.anchor - (clicks - i) * each);
    for (const [i, t] of this.countIn.entries()) this.clickAt(t, i === 0);
    if (this.track) {
      // The very end may ring out, unless it goes round again.
      const { recording, origin, map } = this.track;
      recording.play(this.anchor, origin + this.begin, origin + this.to + (this.state.loop || this.state.section ? 0 : 1.5), this.rate, map.shift);
    }
    this.nextEvent = this.events.findIndex((e) => e.time >= this.begin - 1e-3);
    if (this.nextEvent < 0) this.nextEvent = this.events.length;
    const offset = timingOffset();
    this.gradeAt = this.anchor + (this.to - this.begin) / this.rate + offset + TAIL;
    const notes = this.inSection().filter((x) => x.time >= this.begin - 1e-3).map((x) => ({ ...x, time: (x.time - this.begin) / this.rate, duration: x.duration / this.rate }));
    const attack = chart.path === 'fingerstyle' ? 'finger' : 'pick';
    if (this.state.mode === 'demo') {
      this.demoGuitar ??= new SimInput(audio.ctx!, { guitar: 7, gainDb: -5, latency: 0 });
      this.demoGuitar.monitor.connect(audio.demoGuitar);
      this.demoGuitar.play(perform(notes, 1, attack, {}, false).notes, this.anchor);
    } else {
      audio.command({
        type: 'judge-add',
        notes: notes.map((x) => ({
          id: this.pass * PASS_IDS + x.id, time: this.anchor + x.time + offset, duration: x.duration, string: x.string, fret: engineFret(x, x.fret), how: x.how,
          fromFret: x.fromFret === null ? null : engineFret(x, x.fromFret), palmMute: x.palmMute, dead: x.dead, bend: x.bend, vibrato: x.vibrato,
        })),
      });
      // Like anyone, the simulated player goes by what comes out of the speakers.
      sim.ask({ kind: 'piece', notes, at: this.anchor + audio.outputDelay, attack });
    }
    this.set({ phase: 'count', count: clicks });
  }

  private clickAt(at: number, accent: boolean): void {
    this.band!.play({ time: 0, sound: accent ? 'accent' : 'click', gain: 0.8 }, at);
  }

  private tick(): void {
    const now = audio.ctx!.currentTime;
    if (this.state.mode === 'wait') return this.tickWaiting(now);
    const heard = audio.heardTime;
    if (this.state.phase === 'count') {
      const left = this.countIn.filter((t) => t > heard - 0.02).length;
      if (heard >= this.anchor - 0.02) this.set({ phase: 'play', count: null });
      else if (left !== this.state.count) this.set({ count: Math.min(this.countIn.length, left + 1) });
    }
    while (this.nextEvent < this.events.length) {
      const e = this.events[this.nextEvent];
      if (e.time >= this.to - 1e-3) break;
      const at = this.anchor + (e.time - this.begin) / this.rate;
      if (at > now + LOOKAHEAD) break;
      if (at > now - 0.02 && !this.track) this.band!.play(e, Math.max(at, now), (e.duration ?? 0.2) / this.rate);
      this.nextEvent++;
    }
    const end = this.anchor + (this.to - this.begin) / this.rate;
    if (this.state.phase === 'play' && heard > end) this.set({ phase: 'grading' });
    if (now >= this.gradeAt) this.endPass();
  }

  private endPass(): void {
    this.gradeAt = Infinity;
    if (this.state.mode === 'demo') {
      this.halt();
      this.set({ phase: 'ready' });
      return;
    }
    const report = this.report();
    const notes = this.inSection();
    const trainer = this.state.trainer ? afterPass(this.state.trainer, report.accuracy, notes, this.marks) : null;
    const counts = !this.state.section;
    this.set({ report, counts, trainer, speed: trainer?.speed ?? this.state.speed, passes: this.state.passes + 1 });
    if (this.state.loop) this.beginPass();
    else {
      this.waitPos = this.to;
      this.set({ phase: 'done' });
      sim.ask(null);
      // Late technique readings (long bends, held notes) still find their way into the report.
      setTimeout(() => {
        if (this.state.phase !== 'done') return;
        this.set({ report: this.report() });
        this.halt();
      }, 1500);
    }
  }

  private report(): Report {
    return grade(this.inSection(), this.marks, this.details, { extras: this.extras, timed: this.state.mode === 'perform' });
  }

  // --- wait for me ---

  private beginWaiting(resuming = false): void {
    if (resuming) {
      this.waitAt = audio.ctx!.currentTime;
      this.set({ phase: 'play', count: null });
      return this.arm();
    }
    this.marks = new Map();
    this.details = new Map();
    this.extras = 0;
    const plucked = this.inSection().filter((n) => n.how === 'pluck');
    this.groups = [];
    for (const n of plucked) {
      const g = this.groups[this.groups.length - 1];
      if (g && Math.abs(g[0].time - n.time) < 1e-3) g.push(n);
      else this.groups.push([n]);
    }
    this.group = 0;
    this.waitPos = this.from - 0.3;
    this.waitAt = audio.ctx!.currentTime;
    this.set({ phase: 'play', count: null });
    this.arm();
  }

  private arm(): void {
    const g = this.groups[this.group];
    if (!g) {
      this.waitPos = this.to;
      sim.ask(null);
      const report = this.report();
      this.set({ report, counts: false, waitingFor: null, passes: this.state.passes + 1 });
      if (this.state.loop) return this.beginWaiting();
      this.halt();
      this.set({ phase: 'done' });
      return;
    }
    // Every attempt gets fresh ids, so a late verdict for the last one can't answer this one.
    this.pass++;
    this.armed = g.map((n) => n.id);
    audio.command({
      type: 'judge-add',
      notes: g.map((n) => ({ id: this.pass * PASS_IDS + n.id, time: 0, duration: 0.4, string: n.string, fret: engineFret(n, n.fret), how: 'pluck' as const, fromFret: null, palmMute: false, dead: n.dead, bend: n.bend, vibrato: false })),
    });
    this.set({ waitingFor: g });
    if (g.length === 1) sim.ask({ kind: 'pluck', string: g[0].string, fret: engineFret(g[0], g[0].fret), muted: g[0].dead });
    else sim.ask({ kind: 'strum', frets: [0, 1, 2, 3, 4, 5].map((s) => { const n = g.find((x) => x.string === s); return n ? engineFret(n, n.fret) : null; }), name: 'these strings' });
  }

  private tickWaiting(now: number): void {
    const target = this.groups[this.group]?.[0].time ?? this.to;
    const step = (now - this.waitAt) * this.rate;
    this.waitAt = now;
    if (this.waitPos < target) this.waitPos = Math.min(target, this.waitPos + Math.max(step, (target - this.waitPos) * 0.12));
  }

  private answer(): void {
    const g = this.groups[this.group];
    const verdicts = g.map((n) => this.attempt.get(n.id));
    if (verdicts.some((v) => v === undefined)) return;
    const got = verdicts.filter((v) => v!.verdict === 'hit').length;
    const unsure = verdicts.filter((v) => v!.verdict === 'uncertain').length;
    // A chord may move on with one string missing; it stays marked.
    const ok = g.length === 1 ? got + unsure === 1 : got + unsure >= Math.max(1, g.length - 1) && got > 0;
    for (const [i, n] of g.entries()) {
      const old = this.marks.get(n.id);
      // The first try is what counts for the report.
      if (!old) this.marks.set(n.id, verdicts[i]!);
    }
    this.attempt.clear();
    this.set({ last: { verdict: ok ? 'hit' : 'wrong', at: audio.time }, heardInstead: ok ? null : (verdicts.find((v) => v!.midi !== null)?.midi ?? null), streak: ok ? this.state.streak + 1 : 0 });
    if (ok) this.group++;
    this.arm();
  }
  private readonly attempt = new Map<number, JudgedNote>();

  /** Wait mode: leave this note and go on. */
  skip(): void {
    if (this.state.mode !== 'wait' || this.state.phase !== 'play') return;
    for (const n of this.groups[this.group] ?? []) if (!this.marks.has(n.id)) this.marks.set(n.id, { id: n.id, verdict: 'miss', offset: null, midi: null, gainDb: null });
    this.attempt.clear();
    this.group++;
    this.arm();
  }

  // --- listening ---

  private hear(e: SessionEvent): void {
    if ((e.type !== 'judged' && e.type !== 'detail' && e.type !== 'extra') || e.run !== this.run) return;
    if (e.type === 'extra') {
      this.extras++;
      return;
    }
    const raw = e.type === 'judged' ? e.note.id : e.detail.id;
    if (Math.floor(raw / PASS_IDS) !== this.pass) return;
    const id = raw % PASS_IDS;
    if (e.type === 'detail') {
      const old = this.details.get(id);
      this.details.set(id, old ? { id, techniques: [...old.techniques, ...e.detail.techniques], held: e.detail.held ?? old.held } : { ...e.detail, id });
      return;
    }
    const mark = { ...e.note, id };
    if (this.state.mode === 'wait') {
      if (!this.armed.includes(id)) return;
      this.attempt.set(id, mark);
      this.answer();
      return;
    }
    this.marks.set(id, mark);
    this.score(mark);
  }

  private score(mark: JudgedNote): void {
    const n = this.line.notes[mark.id];
    const key = Math.round(n.time * 1000);
    let { streak, bestStreak, points } = this.state;
    const v = mark.verdict;
    if (v === 'hit' || v === 'early' || v === 'late') {
      if (!this.streakGroups.has(key)) {
        this.streakGroups.add(key);
        streak++;
      }
      points += (v === 'hit' ? 100 : 60) * multiplier(streak);
    } else if (v !== 'uncertain' && !this.broken.has(key)) {
      this.broken.add(key);
      // One quiet string inside a big strum doesn't end a streak.
      const size = this.line.notes.filter((m) => Math.abs(m.time - n.time) < 1e-3);
      const bad = size.filter((m) => ['miss', 'wrong'].includes(this.marks.get(m.id)?.verdict ?? '')).length;
      if (size.length <= 3 || bad > 1) streak = 0;
      else this.broken.delete(key);
    }
    bestStreak = Math.max(bestStreak, streak);
    this.set({ streak, bestStreak, points, last: { verdict: v, at: audio.time } });
  }

  get multiplier(): number {
    return multiplier(this.state.streak);
  }

  // --- riff trainer ---

  trouble(): TimedNote[] {
    return this.state.trainer ? troubleNotes(this.state.trainer, this.line.notes) : [];
  }

  /** Loop just the notes that keep failing. */
  loopTrouble(): boolean {
    const s = miniLoop(this.line.notes, this.trouble(), this.bpm);
    if (!s) return false;
    this.setSection({ from: s.from, to: Math.min(this.line.seconds, s.to) }, true);
    return true;
  }

  // --- stopping ---

  private halt(): void {
    clearInterval(this.timer);
    this.off?.();
    this.off = undefined;
    this.band?.stop();
    this.track?.recording.stop();
    this.demoGuitar?.silence();
    audio.command({ type: 'judge-stop' });
    this.gradeAt = Infinity;
    this.attempt.clear();
  }

  pause(): void {
    if (!this.running) return;
    this.waitPos = Math.max(this.from, Math.min(this.to, this.position));
    this.halt();
    sim.ask(null);
    audio.sim?.silence();
    this.set({ phase: 'paused', count: null });
  }

  /** Back to the start of the bar we stopped in, with a count-in. */
  resume(): void {
    if (this.state.phase !== 'paused') return;
    const bar = this.line.bars.filter((b) => b <= this.waitPos + 1e-3).pop() ?? 0;
    this.start(this.state.mode, Math.max(this.from, bar));
  }

  stop(): void {
    this.halt();
    sim.ask(null);
    audio.sim?.silence();
    this.set({ phase: 'ready', count: null, waitingFor: null });
  }

  dispose(): void {
    this.stop();
    this.band?.output.disconnect();
    this.listeners.clear();
  }
}
