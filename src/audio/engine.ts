/** Owns the AudioContext, the input (real or simulated), the capture worklet and the analysis worker. */
import type { GuitarProfile } from '../engine/profile';
import type { Command, SessionEvent } from '../engine/session';
import AnalysisWorker from './analysis.worker?worker';
import type { RigReport } from './rig.worklet';
import rigUrl from './rig.worklet.ts?worker&url';
import type { Rig } from './rig/state';
import { SIM_LATENCY, SimInput } from './simInput';

export type InputKind = 'device' | 'sim';

export interface DeviceInfo {
  id: string;
  label: string;
}

export type InputProblem =
  | { kind: 'denied' }
  | { kind: 'no-device' }
  | { kind: 'in-use' }
  | { kind: 'unplugged'; label: string }
  | { kind: 'failed'; message: string };

export interface InputStatus {
  kind: InputKind | null;
  state: 'off' | 'starting' | 'on' | 'error';
  problem: InputProblem | null;
  label: string;
  deviceId: string;
  channels: number;
  channel: number;
  contextRate: number;
  deviceRate: number | null;
  /** Browser processing that stayed on although we asked for it off. */
  processingStuck: string[];
  inputLatency: number | null;
  outputLatency: number;
  /** The browser refused to load the tone rig. */
  rigFailed: boolean;
}

const OFF: InputStatus = {
  kind: null, state: 'off', problem: null, label: '', deviceId: '', channels: 0, channel: 0,
  contextRate: 0, deviceRate: null, processingStuck: [], inputLatency: null, outputLatency: 0, rigFailed: false,
};

type EventListener = (e: SessionEvent) => void;

/** Sends a sound straight on or through the rig, changing over without a click. */
class Switch {
  readonly input: GainNode;
  private readonly past: GainNode;
  private readonly into: GainNode;
  private node: AudioNode | null = null;
  constructor(private readonly ctx: AudioContext, straight: AudioNode) {
    this.input = ctx.createGain();
    this.past = ctx.createGain();
    this.into = ctx.createGain();
    this.into.gain.value = 0;
    this.input.connect(this.past).connect(straight);
    this.input.connect(this.into);
  }
  private turn(past: number): void {
    this.past.gain.setTargetAtTime(past, this.ctx.currentTime, 0.01);
    this.into.gain.setTargetAtTime(1 - past, this.ctx.currentTime, 0.01);
  }
  direct(): void {
    this.turn(1);
  }
  through(node: AudioNode): void {
    if (node !== this.node) this.into.connect((this.node = node));
    this.turn(0);
  }
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  sim: SimInput | null = null;
  status: InputStatus = OFF;
  channelPeaks: number[] = [];
  /** Everything the app plays (demos, clicks, backing) goes through here. */
  master: GainNode | null = null;
  private capture: AudioWorkletNode | null = null;
  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  private source: AudioNode | null = null;
  private monitorGain: GainNode | null = null;
  private simMonitor: GainNode | null = null;
  /** The guitar as you hear it: the chosen channel only, then the rig if it is on. Detection never listens here. */
  private listen: Switch | null = null;
  /** The app's own guitar, for demos: also through the rig if it is on. */
  private demo: Switch | null = null;
  private rigNode: Promise<AudioWorkletNode> | null = null;
  private rig: Rig | null = null;
  /** Loudest samples going into and coming out of the rig, 0..1, and the delay it adds, in samples. */
  rigReport: RigReport = { input: 0, output: 0, delay: 0 };
  private splitter: ChannelSplitterNode | null = null;
  private readonly listeners = new Set<EventListener>();
  private readonly statusListeners = new Set<() => void>();
  private ready: Promise<void> | null = null;
  private profile: GuitarProfile | null = null;
  private wanted: { kind: InputKind; deviceId?: string; channel: number } | null = null;

  constructor() {
    navigator.mediaDevices?.addEventListener('devicechange', () => void this.onDeviceChange());
  }

  on(l: EventListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onStatus(l: () => void): () => void {
    this.statusListeners.add(l);
    return () => this.statusListeners.delete(l);
  }

  private setStatus(s: Partial<InputStatus>): void {
    this.status = { ...this.status, ...s };
    for (const l of this.statusListeners) l();
  }

  get time(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /** The moment on the audio clock that is coming out of the speakers right now. */
  get heardTime(): number {
    if (!this.ctx) return 0;
    return this.ctx.currentTime - this.outputDelay;
  }

  /**
   * Seconds from the audio clock to the speakers. Chrome doesn't know it at first and wavers later,
   * so this is the middle of what it said in the last seconds.
   */
  get outputDelay(): number {
    if (!this.ctx) return 0;
    const s = [...this.delays].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : this.ctx.outputLatency || this.ctx.baseLatency || 0;
  }

  private readonly delays: number[] = [];

  private measureDelay(): void {
    const now = this.ctx?.state === 'running' ? this.ctx.outputLatency : 0;
    if (!(now > 0 && now < 1)) return;
    this.delays.push(now);
    if (this.delays.length > 15) this.delays.shift();
    // Only for showing it, so small changes don't matter.
    if (Math.abs(this.outputDelay - this.status.outputLatency) > 0.003) this.setStatus({ outputLatency: this.outputDelay });
  }

  /** Must be called from a click or key press the first time (browser rule). */
  async start(): Promise<void> {
    this.ready ??= this.build();
    await this.ready;
    if (this.ctx!.state !== 'running') await this.ctx!.resume();
  }

  private async build(): Promise<void> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    await ctx.audioWorklet.addModule(new URL('worklets/capture-processor.js', document.baseURI));
    this.capture = new AudioWorkletNode(ctx, 'capture-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 32,
      channelCountMode: 'max',
      channelInterpretation: 'discrete',
    });
    const pipe = new MessageChannel();
    this.worker = new AnalysisWorker();
    this.worker.postMessage({ type: 'init', sampleRate: ctx.sampleRate, port: pipe.port2 }, [pipe.port2]);
    this.capture.port.postMessage({ port: pipe.port1 }, [pipe.port1]);
    this.capture.port.onmessage = (e: MessageEvent<{ peaks: number[]; channels: number }>) => {
      this.channelPeaks = e.data.peaks;
      if (e.data.channels !== this.status.channels && e.data.channels > 0) this.setStatus({ channels: e.data.channels });
    };
    this.worker.onmessage = (e: MessageEvent<SessionEvent[]>) => {
      for (const event of e.data) for (const l of this.listeners) l(event);
    };
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.monitorGain = ctx.createGain();
    this.monitorGain.gain.value = 0;
    this.simMonitor = ctx.createGain();
    this.listen = new Switch(ctx, ctx.destination);
    this.demo = new Switch(ctx, this.master);
    this.monitorGain.connect(this.listen.input);
    this.simMonitor.connect(this.listen.input);
    if (this.rig) this.setRig(this.rig);
    this.setStatus({ contextRate: ctx.sampleRate, outputLatency: this.outputDelay });
    setInterval(() => this.measureDelay(), 200);
    if (this.profile) this.command({ type: 'profile', profile: this.profile });
  }

  command(command: Command): void {
    this.worker?.postMessage({ type: 'command', command });
  }

  setProfile(profile: GuitarProfile | null): void {
    this.profile = profile;
    this.command({ type: 'profile', profile });
  }

  async listDevices(): Promise<DeviceInfo[]> {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications').map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }));
  }

  private disconnect(): void {
    this.source?.disconnect();
    this.source = null;
    this.splitter?.disconnect();
    this.splitter = null;
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = null;
    this.sim?.stop();
  }

  async useSim(): Promise<void> {
    await this.start();
    this.disconnect();
    this.wanted = { kind: 'sim', channel: 0 };
    this.sim ??= new SimInput(this.ctx!);
    this.sim.start();
    this.sim.output.connect(this.capture!);
    this.sim.monitor.connect(this.simMonitor!);
    this.source = this.sim.output;
    this.capture!.port.postMessage({ channel: 0 });
    this.setStatus({
      kind: 'sim', state: 'on', problem: null, label: 'Simulated Guitar', deviceId: 'sim', channels: 1, channel: 0,
      deviceRate: this.ctx!.sampleRate, processingStuck: [], inputLatency: SIM_LATENCY,
    });
  }

  async openDevice(deviceId: string | undefined, channel: number): Promise<void> {
    this.setStatus({ state: 'starting', problem: null, kind: 'device' });
    this.wanted = { kind: 'device', deviceId, channel };
    try {
      await this.start();
      this.disconnect();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          // Ask for every input the interface has; without this Chrome may hand over a mono mix.
          channelCount: { ideal: 32 },
        },
      });
      const track = stream.getAudioTracks()[0];
      const s = track.getSettings() as MediaTrackSettings & { latency?: number };
      this.stream = stream;
      const node = this.ctx!.createMediaStreamSource(stream);
      node.connect(this.capture!);
      this.splitter = this.ctx!.createChannelSplitter(Math.min(32, Math.max(1, s.channelCount ?? 2)));
      node.connect(this.splitter);
      this.routeMonitor(channel);
      this.source = node;
      this.capture!.port.postMessage({ channel });
      const stuck = (['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const).filter((k) => {
        const v: unknown = s[k];
        return v !== undefined && v !== false && v !== 'none';
      });
      track.onended = () => this.lost(track.label);
      this.setStatus({
        state: 'on', problem: null, kind: 'device', label: track.label || 'Audio input', deviceId: s.deviceId ?? deviceId ?? '',
        channels: s.channelCount ?? 1, channel, deviceRate: s.sampleRate ?? null, processingStuck: stuck,
        inputLatency: s.latency ?? null, outputLatency: this.outputDelay,
      });
    } catch (e) {
      const name = (e as DOMException).name;
      const problem: InputProblem =
        name === 'NotAllowedError' || name === 'SecurityError' ? { kind: 'denied' }
        : name === 'NotFoundError' || name === 'OverconstrainedError' ? { kind: 'no-device' }
        : name === 'NotReadableError' ? { kind: 'in-use' }
        : { kind: 'failed', message: (e as Error).message };
      this.setStatus({ state: 'error', problem });
    }
  }

  private lost(label: string): void {
    this.disconnect();
    this.setStatus({ state: 'error', problem: { kind: 'unplugged', label } });
  }

  private async onDeviceChange(): Promise<void> {
    // Plugged back in: pick up where we left off without being asked.
    if (this.status.problem?.kind !== 'unplugged' || this.wanted?.kind !== 'device') return;
    const devices = await this.listDevices();
    if (this.wanted.deviceId && devices.some((d) => d.id === this.wanted!.deviceId)) await this.openDevice(this.wanted.deviceId, this.wanted.channel);
  }

  /** Try the input that failed once more. */
  async retry(): Promise<void> {
    if (this.wanted?.kind === 'device') await this.openDevice(this.wanted.deviceId, this.wanted.channel);
  }

  /** Only the guitar's own channel, so it sounds in both ears and nothing else on the interface is heard. */
  private routeMonitor(channel: number): void {
    if (!this.splitter || !this.monitorGain) return;
    this.splitter.disconnect();
    this.splitter.connect(this.monitorGain, Math.min(channel, this.splitter.numberOfOutputs - 1));
  }

  /** Where guitar sounds made by the app go. */
  get demoGuitar(): AudioNode {
    return this.demo!.input;
  }

  /** Turns the rig on or off and passes on how its knobs stand. */
  setRig(rig: Rig): void {
    this.rig = rig;
    if (!this.ctx || !this.listen || !this.demo) return;
    if (!rig.on) {
      this.listen.direct();
      this.demo.direct();
    } else void this.openRig().catch(() => undefined);
    // Anyone who has it open, for trying sounds, hears the change too.
    void this.rigNode?.then((n) => n.port.postMessage(this.rig)).catch(() => undefined);
  }

  /** The rig's input, for playing something through it whether or not it is on. Loads it the first time. */
  async openRig(): Promise<AudioNode> {
    await this.start();
    const ctx = this.ctx!;
    this.rigNode ??= ctx.audioWorklet.addModule(rigUrl).then(() => {
      const node = new AudioWorkletNode(ctx, 'rig-processor', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit' });
      node.port.onmessage = (e: MessageEvent<RigReport>) => (this.rigReport = e.data);
      node.port.postMessage(this.rig);
      node.connect(ctx.destination);
      return node;
    });
    try {
      const node = await this.rigNode;
      if (this.status.rigFailed) this.setStatus({ rigFailed: false });
      if (this.rig?.on) {
        this.listen!.through(node);
        this.demo!.through(node);
      }
      return node;
    } catch (e) {
      // The guitar keeps sounding without it.
      this.rigNode = null;
      this.setStatus({ rigFailed: true });
      throw e;
    }
  }

  /** From the string to your ears through the browser, milliseconds. `sure`: Chrome told us both halves. */
  get throughDelay(): { ms: number; sure: boolean } {
    const into = this.status.inputLatency;
    const out = this.outputDelay;
    const rig = this.rig?.on && this.ctx ? this.rigReport.delay / this.ctx.sampleRate : 0;
    return { ms: ((into ?? 0.01) + out + rig) * 1000, sure: into !== null && out > 0 };
  }

  setChannel(channel: number): void {
    this.routeMonitor(channel);
    this.capture?.port.postMessage({ channel });
    if (this.wanted) this.wanted.channel = channel;
    this.setStatus({ channel });
  }

  /** Hearing yourself through the browser always lags; off unless asked for. */
  setMonitoring(on: boolean): void {
    if (this.monitorGain && this.ctx) this.monitorGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  setSimAudible(on: boolean): void {
    if (this.simMonitor && this.ctx) this.simMonitor.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  /** Ask for one capture-style result and wait for it. */
  request<T extends SessionEvent['type']>(command: Command & { id: string }, type: T, signal?: AbortSignal): Promise<Extract<SessionEvent, { type: T }>> {
    return new Promise((resolve, reject) => {
      const stop = this.on((e) => {
        if (e.type === type && (e as { id?: string }).id === command.id) {
          stop();
          resolve(e as Extract<SessionEvent, { type: T }>);
        }
      });
      signal?.addEventListener('abort', () => {
        stop();
        this.command({ type: 'cancel-capture', id: command.id });
        reject(new DOMException('Cancelled', 'AbortError'));
      });
      this.command(command);
    });
  }
}
