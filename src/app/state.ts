/** App-wide state: settings, calibration and progress. Loaded from and saved to IndexedDB. */
import { useSyncExternalStore } from 'react';
import { AudioEngine, type InputKind } from '../audio/engine';
import type { WeakSpot } from '../coach/weakspots';
import { isProfile, type GuitarProfile } from '../engine/profile';
import { getRig, onRig, rigActions } from './rig';
import { STAGE_DEFAULTS, type StageSettings } from '../ui/stage3d/settings';
import { storage } from './storage';

export interface Settings {
  input: { kind: InputKind; deviceId: string; label: string; channel: number } | null;
  /** Hear the simulated guitar through the speakers. */
  simAudible: boolean;
  monitoring: boolean;
  /** App sounds, 0..1. */
  volume: number;
  /** The band above the tab, and your guitar in it. */
  stage: StageSettings;
}

export interface Timing {
  offsetMs: number;
  /** Typical distance from that offset, ms. */
  spreadMs: number;
  taps: number;
  at: string;
  /** What the browser said the speakers lag by at that moment, ms. Headphones today, speakers tomorrow: the difference is allowed for. */
  outputMs?: number;
}

export interface ItemProgress {
  attempts: number;
  best: number;
  /** 0-3 */
  stars?: number;
  passedAt?: string;
  lastAt: string;
  /** Riff trainer: last comfortable speed, percent. */
  speed?: number;
}

export interface Progress {
  items: Record<string, ItemProgress>;
  chords: Record<string, { strums: number; passes: number; lastPass?: string }>;
  weakSpots: WeakSpot[];
}

export interface AppState {
  loaded: boolean;
  settings: Settings;
  profile: GuitarProfile | null;
  timing: Timing | null;
  progress: Progress;
}

const DEFAULTS: Settings = { input: null, simAudible: true, monitoring: false, volume: 0.8, stage: STAGE_DEFAULTS };
const EMPTY: Progress = { items: {}, chords: {}, weakSpots: [] };

let state: AppState = { loaded: false, settings: DEFAULTS, profile: null, timing: null, progress: EMPTY };
const listeners = new Set<() => void>();

function set(next: Partial<AppState>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

export const audio = new AudioEngine();

/**
 * Practice with the simulated guitar is kept apart from practice with a real one, and each input
 * (device and channel) has its own calibration.
 */
const space = (s: Settings): string => (s.input?.kind === 'sim' ? 'sim' : 'real');
const inputKey = (s: Settings): string => (!s.input ? 'none' : s.input.kind === 'sim' ? 'sim' : `${s.input.label || s.input.deviceId}#${s.input.channel}`);

async function loadForInput(): Promise<void> {
  const s = state.settings;
  const [profile, timing, progress] = await Promise.all([
    storage.get<unknown>(`profile:${inputKey(s)}`),
    storage.get<Timing>(`timing:${inputKey(s)}`),
    storage.get<Progress>(`progress:${space(s)}`),
  ]);
  const good = isProfile(profile) ? profile : null;
  set({ profile: good, timing: timing ?? null, progress: { ...EMPTY, ...progress } });
  audio.setProfile(good);
}

export const actions = {
  async load(): Promise<void> {
    // `amp` was one of three sounds before there was a whole rig.
    const { amp, ...saved } = (await storage.get<Partial<Settings> & { amp?: string }>('settings')) ?? {};
    const settings = { ...DEFAULTS, ...saved };
    set({ settings });
    await rigActions.load(amp);
    applySound(settings);
    onRig(() => applySound(state.settings));
    await loadForInput();
    set({ loaded: true });
  },
  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const before = inputKey(state.settings);
    const settings = { ...state.settings, ...patch };
    set({ settings });
    applySound(settings);
    await storage.set('settings', settings);
    if (inputKey(settings) !== before) await loadForInput();
  },
  async saveProfile(profile: GuitarProfile): Promise<void> {
    set({ profile });
    audio.setProfile(profile);
    await storage.set(`profile:${inputKey(state.settings)}`, profile);
  },
  async saveTiming(timing: Timing): Promise<void> {
    set({ timing });
    await storage.set(`timing:${inputKey(state.settings)}`, timing);
  },
  async updateProgress(change: (p: Progress) => Progress): Promise<void> {
    const progress = change(state.progress);
    set({ progress });
    await storage.set(`progress:${space(state.settings)}`, progress);
  },
  async recordItem(id: string, result: { score: number; passed: boolean; stars?: number; speed?: number }): Promise<void> {
    const now = new Date().toISOString();
    await actions.updateProgress((p) => {
      const old = p.items[id];
      return {
        ...p,
        items: {
          ...p.items,
          [id]: {
            attempts: (old?.attempts ?? 0) + 1,
            best: Math.max(old?.best ?? 0, result.score),
            stars: Math.max(old?.stars ?? 0, result.stars ?? 0),
            passedAt: old?.passedAt ?? (result.passed ? now : undefined),
            speed: result.speed ?? old?.speed,
            lastAt: now,
          },
        },
      };
    });
  },
  /** Open whatever input was used last. Needs a click or key press first. */
  async startInput(): Promise<void> {
    const i = state.settings.input;
    if (audio.status.state === 'starting') return;
    if (!i) {
      await audio.retry();
      const s = audio.status;
      if (s.state === 'on') await actions.updateSettings({ input: { kind: 'device', deviceId: s.deviceId, label: s.label, channel: s.channel } });
      return;
    }
    if (i.kind === 'sim') await audio.useSim();
    else await audio.openDevice(i.deviceId || undefined, i.channel);
    applySound(state.settings);
  },
};

export function applySound(s: Settings): void {
  audio.setSimAudible(s.simAudible);
  // The rig can only be heard through the browser, so turning it on turns that on.
  const { rig } = getRig();
  audio.setMonitoring(s.monitoring || rig.on);
  audio.setRig(rig);
  if (audio.master && audio.ctx) audio.master.gain.setTargetAtTime(s.volume, audio.ctx.currentTime, 0.02);
}

export const getState = (): AppState => state;

/** Seconds between a sound leaving the app and the note played to it being heard back. */
export function timingOffset(): number {
  const out = audio.outputDelay;
  if (state.timing) return state.timing.offsetMs / 1000 + (state.timing.outputMs === undefined ? 0 : out - state.timing.outputMs / 1000);
  // Not calibrated: what the browser says about both directions, plus the detector's own few milliseconds.
  return out + (audio.status.inputLatency ?? 0.01) + 0.01;
}

export function useApp(): AppState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function useInputStatus(): AudioEngine['status'] {
  return useSyncExternalStore(
    (l) => audio.onStatus(l),
    () => audio.status,
  );
}
