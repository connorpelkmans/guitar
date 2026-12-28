/** The tone rig as it is set now, and presets of your own. Saved in this browser like everything else. */
import { useSyncExternalStore } from 'react';
import { ampInfo, defaultsOf } from '../audio/rig/catalog';
import { OLD_AMPS, PRESETS } from '../audio/rig/presets';
import { readRig, readTone, toneOf, type OwnPreset, type Rig, type Tone } from '../audio/rig/state';
import { storage } from './storage';

export interface RigState {
  rig: Rig;
  own: OwnPreset[];
}

const START: Rig = { ...readRig(PRESETS[0].tone), preset: PRESETS[0].id };
let state: RigState = { rig: START, own: [] };
const listeners = new Set<() => void>();
let saving: ReturnType<typeof setTimeout> | undefined;

function set(next: Partial<RigState>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

/** Knobs send many values a second; the last one is enough. */
function save(): void {
  clearTimeout(saving);
  saving = setTimeout(() => void storage.set('rig', state.rig), 250);
}

function update(patch: Partial<Rig>): void {
  set({ rig: { ...state.rig, ...patch } });
  save();
}

export const getRig = (): RigState => state;
export const onRig = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useRig = (): RigState => useSyncExternalStore(onRig, getRig);

export const allPresets = (own: readonly OwnPreset[]): readonly OwnPreset[] => [...PRESETS, ...own];

export const rigActions = {
  /** `oldAmp` is what the first version called its amp sound: off, clean, crunch or distortion. */
  async load(oldAmp?: string): Promise<void> {
    const [saved, own] = await Promise.all([storage.get<unknown>('rig'), storage.get<unknown>('rigs')]);
    let rig = saved ? readRig(saved) : START;
    const before = PRESETS.find((p) => p.id === OLD_AMPS[oldAmp ?? '']);
    if (!saved && before) {
      rig = { ...readRig(before.tone), on: true, preset: before.id };
      await storage.set('rig', rig);
    }
    const mine = (Array.isArray(own) ? own : []).filter((p): p is OwnPreset => typeof p?.id === 'string' && typeof p?.name === 'string').map((p) => ({ id: p.id, name: p.name, tone: readTone(p.tone) }));
    set({ rig, own: mine });
  },
  update,
  setOn: (on: boolean) => update({ on }),
  /** Another amp starts with its knobs where they usually stand and its own cabinet. */
  setAmp(id: string): void {
    if (id !== state.rig.amp.id) update({ amp: { id, values: defaultsOf(ampInfo(id).controls) }, cab: null, level: 5 });
  },
  usePreset(p: OwnPreset): void {
    // Fresh keys, so pedals of the last sound don't ring on in this one.
    const stamp = Math.random().toString(36).slice(2, 6);
    update({ ...p.tone, pedals: p.tone.pedals.map((q, i) => ({ ...q, key: `${q.id}-${i}-${stamp}` })), preset: p.id });
  },
  /** Saves the sound under a name; the same name again replaces it. */
  async keep(name: string): Promise<void> {
    const old = state.own.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const mine: OwnPreset = { id: old?.id ?? `own-${Date.now().toString(36)}`, name, tone: toneOf(state.rig) };
    const own = old ? state.own.map((p) => (p === old ? mine : p)) : [...state.own, mine];
    set({ own });
    update({ preset: mine.id });
    await storage.set('rigs', own);
  },
  async forget(id: string): Promise<void> {
    const own = state.own.filter((p) => p.id !== id);
    set({ own });
    if (state.rig.preset === id) update({ preset: null });
    await storage.set('rigs', own);
  },
};

export type { Tone };
