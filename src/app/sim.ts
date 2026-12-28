/**
 * What the simulated guitarist should play next. Screens say what they are asking the player for; the
 * dock at the bottom (or auto-play, or a test) plays it, right or with a chosen mistake.
 */
import { useSyncExternalStore } from 'react';
import type { TimedNote } from '../engine/chart';
import { Rng } from '../engine/rng';
import type { SimNote } from '../engine/sim/guitar';
import { perform, type Flaws } from '../engine/sim/performer';
import { chordNotes } from '../audio/sounds';
import { audio } from './state';

export type SimPrompt =
  | { kind: 'pluck'; string: number; fret: number; muted?: boolean; palmMute?: boolean }
  | { kind: 'strum'; frets: readonly (number | null)[]; name: string; /** Strings to mute on purpose. */ dead?: readonly number[] }
  /** Timed notes on the audio clock, for clicks and charts. */
  | { kind: 'notes'; notes: SimNote[]; at: number }
  /** A piece or part of one, to be played with whatever mistakes are switched on. */
  | { kind: 'piece'; notes: TimedNote[]; at: number; attack: 'pick' | 'finger'; /** Techniques left out on purpose. */ plain?: boolean };

/** Ways the simulated player can get a piece wrong. */
export const FLAWS = {
  none: { name: 'no mistakes', flaws: {} },
  late: { name: 'late', flaws: { shift: 0.1 } },
  uneven: { name: 'uneven', flaws: { jitter: 0.045 } },
  skips: { name: 'skips notes', flaws: { skip: 0.35 } },
  wrong: { name: 'wrong frets', flaws: { wrongFret: 0.35 } },
  plain: { name: 'techniques missing', flaws: { plain: true, bendCents: -90 } },
  quiet: { name: 'melody too quiet', flaws: { melodyDb: -9, bassDb: 2 } },
  short: { name: 'bass cut short', flaws: { cutShort: { voice: 'bass', share: 0.35 } } },
} as const satisfies Record<string, { name: string; flaws: Flaws }>;
export type FlawName = keyof typeof FLAWS;

export interface SimState {
  prompt: SimPrompt | null;
  /** Play every prompt by itself. */
  auto: boolean;
  /** String the simulated player keeps muting in chords and picks, or null. */
  mute: number | null;
  /** How the simulated player gets pieces wrong. */
  flaw: FlawName;
  /** Number of prompts the auto player has answered. */
  played: number;
}

let state: SimState = { prompt: null, auto: false, mute: null, flaw: 'none', played: 0 };
let takes = 0;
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
  setFlaw: (flaw: FlawName): void => set({ flaw }),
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
    timer = setTimeout(() => sim.play(), state.prompt?.kind === 'notes' || state.prompt?.kind === 'piece' ? 0 : 550);
  },
  /** Play what is being asked for. */
  play(): void {
    const p = state.prompt;
    if (!p || !audio.sim || audio.status.kind !== 'sim') return;
    set({ played: state.played + 1 });
    if (p.kind === 'notes') {
      audio.sim.play(p.notes, p.at);
    } else if (p.kind === 'piece') {
      const flaws: Flaws = { ...FLAWS[state.flaw].flaws, ...(p.plain ? { plain: true } : {}), muted: state.mute === null ? [] : [state.mute] };
      audio.sim.play(perform(p.notes, ++takes, p.attack, flaws).notes, p.at);
    } else if (p.kind === 'pluck') {
      const dead = p.muted || state.mute === p.string;
      audio.sim.play([{ time: 0, string: p.string, fret: p.fret, condition: dead ? 'dead' : 'ringing', velocityDb: rng.range(-3, 1), palmMute: p.palmMute, duration: 2.2 }]);
    } else {
      const notes = chordNotes({ frets: p.frets }, 0, { gap: rng.range(0.008, 0.016), duration: 2.2 });
      audio.sim.play(notes.map((n) => ({ ...n, velocityDb: rng.gauss(-2, 1.2), condition: state.mute === n.string || p.dead?.includes(n.string) ? 'dead' : 'ringing' })));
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
