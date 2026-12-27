/**
 * What the simulated guitarist should play next. Screens say what they are asking the player for; the
 * dock at the bottom (or auto-play, or a test) plays it, right or with a chosen mistake.
 */
import { useSyncExternalStore } from 'react';
import { Rng } from '../engine/rng';
import type { SimNote } from '../engine/sim/guitar';
import { chordNotes } from '../audio/sounds';
import { audio } from './state';

export type SimPrompt =
  | { kind: 'pluck'; string: number; fret: number; muted?: boolean; palmMute?: boolean }
  | { kind: 'strum'; frets: readonly (number | null)[]; name: string }
  /** Timed notes on the audio clock, for clicks and charts. */
  | { kind: 'notes'; notes: SimNote[]; at: number };

export interface SimState {
  prompt: SimPrompt | null;
  /** Play every prompt by itself. */
  auto: boolean;
  /** String the simulated player keeps muting in chords and picks, or null. */
  mute: number | null;
  /** Number of prompts the auto player has answered. */
  played: number;
}

let state: SimState = { prompt: null, auto: false, mute: null, played: 0 };
const listeners = new Set<() => void>();
const rng = new Rng(77);
let timer: ReturnType<typeof setTimeout> | undefined;

function set(p: Partial<SimState>): void {
  state = { ...state, ...p };
  for (const l of listeners) l();
}

export const sim = {
  get: (): SimState => state,
  setMute: (mute: number | null): void => set({ mute }),
  setAuto(auto: boolean): void {
    set({ auto });
    if (auto) sim.arm();
    else clearTimeout(timer);
  },
  /** Screens call this whenever they start waiting for something. */
  ask(prompt: SimPrompt | null): void {
    set({ prompt });
    clearTimeout(timer);
    if (prompt && state.auto) sim.arm();
  },
  arm(): void {
    clearTimeout(timer);
    // Timed prompts can't wait; others get a human pause.
    timer = setTimeout(() => sim.play(), state.prompt?.kind === 'notes' ? 0 : 550);
  },
  /** Play what is being asked for. */
  play(): void {
    const p = state.prompt;
    if (!p || !audio.sim || audio.status.kind !== 'sim') return;
    set({ played: state.played + 1 });
    if (p.kind === 'notes') {
      audio.sim.play(p.notes, p.at);
    } else if (p.kind === 'pluck') {
      const dead = p.muted || state.mute === p.string;
      audio.sim.play([{ time: 0, string: p.string, fret: p.fret, condition: dead ? 'dead' : 'ringing', velocityDb: rng.range(-3, 1), palmMute: p.palmMute, duration: 2.2 }]);
    } else {
      const notes = chordNotes({ frets: p.frets }, 0, { gap: rng.range(0.008, 0.016), duration: 2.2 });
      audio.sim.play(notes.map((n) => ({ ...n, velocityDb: rng.gauss(-2, 1.2), condition: state.mute === n.string ? 'dead' : 'ringing' })));
    }
  },
  pluck(string: number, fret: number): void {
    audio.sim?.play([{ time: 0, string, fret, condition: state.mute === string ? 'dead' : 'ringing', duration: 2.5 }]);
  },
};

export function useSim(): SimState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
