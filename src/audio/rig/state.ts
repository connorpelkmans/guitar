/** What a rig is, as plain data: saved in the browser, sent to the audio thread, shown on the Tone screen. */
import { AMPS, CABS, PEDALS, ampInfo, defaultsOf, pedalInfo, type CabId, type Control } from './catalog';

export interface RigPedal {
  /** Unique on this board. */
  key: string;
  id: string;
  on: boolean;
  values: Record<string, number>;
}

export interface Tone {
  amp: { id: string; values: Record<string, number> };
  /** `null`: the cabinet that belongs to the amp. */
  cab: CabId | null;
  /** 0 = dark, 10 = bright: where the microphone stands. */
  mic: number;
  /** 0 to 10, 5 = as it is: balances this sound against the others. */
  level: number;
  /** In playing order. The first `front` of them stand before the amp, the others in its effects loop. */
  pedals: RigPedal[];
  front: number;
}

export interface Rig extends Tone {
  on: boolean;
  /** 0 to 10. */
  volume: number;
  /** How hot the guitar goes in, decibels. */
  input: number;
  /** Which preset this came from; cleared by nothing, so the screen can say "changed". */
  preset: string | null;
}

export interface OwnPreset {
  id: string;
  name: string;
  tone: Tone;
}

export const MOST_PEDALS = 9;

export const newPedal = (id: string, values: Record<string, number> = {}, on = true, key = `${id}-${Math.random().toString(36).slice(2, 8)}`): RigPedal => ({ key, id, on, values: { ...defaultsOf(pedalInfo(id)!.controls), ...values } });

const num = (x: unknown, lo: number, hi: number, otherwise: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : otherwise);

function valuesFor(controls: readonly Control[], given: unknown): Record<string, number> {
  const from = (given ?? {}) as Record<string, unknown>;
  return Object.fromEntries(controls.map((c) => [c.id, c.options ? Math.round(num(from[c.id], 0, c.options.length - 1, c.def)) : num(from[c.id], 0, 10, c.def)]));
}

/** Makes sense of whatever was saved, also by an older or newer version. Unknown pedals are left out. */
export function readTone(raw: unknown): Tone {
  const x = (raw ?? {}) as Partial<Tone>;
  const amp = AMPS.find((a) => a.id === x.amp?.id) ?? AMPS[1];
  const all = Array.isArray(x.pedals) ? x.pedals : [];
  const kept = all.map((p, i) => ({ p, before: i < num(x.front, 0, all.length, all.length) })).filter(({ p }) => p && PEDALS.some((q) => q.id === p.id)).slice(0, MOST_PEDALS);
  const seen = new Set<string>();
  const pedals = kept.map(({ p }): RigPedal => {
    const fresh = typeof p.key !== 'string' || seen.has(p.key);
    const pedal: RigPedal = { ...newPedal(p.id, {}, p.on !== false), values: valuesFor(pedalInfo(p.id)!.controls, p.values) };
    if (!fresh) pedal.key = p.key;
    seen.add(pedal.key);
    return pedal;
  });
  return {
    amp: { id: amp.id, values: valuesFor(amp.controls, x.amp?.values) },
    cab: CABS.some((c) => c.id === x.cab) ? x.cab! : null,
    mic: num(x.mic, 0, 10, 5),
    level: num(x.level, 0, 10, 5),
    pedals,
    front: kept.filter((k) => k.before).length,
  };
}

export function readRig(raw: unknown): Rig {
  const x = (raw ?? {}) as Partial<Rig>;
  return { ...readTone(x), on: x.on === true, volume: num(x.volume, 0, 10, 6), input: num(x.input, -12, 24, 0), preset: typeof x.preset === 'string' ? x.preset : null };
}

export const toneOf = (r: Tone): Tone => ({ amp: r.amp, cab: r.cab, mic: r.mic, level: r.level, pedals: r.pedals, front: r.front });

/** Same sound? Where a pedal's key differs doesn't matter. */
export function sameTone(a: Tone, b: Tone): boolean {
  const flat = (t: Tone): string => JSON.stringify([t.amp.id, ampInfo(t.amp.id).controls.map((c) => t.amp.values[c.id]), t.cab, t.mic, t.level, t.front, t.pedals.map((p) => [p.id, p.on, pedalInfo(p.id)!.controls.map((c) => p.values[c.id])])]);
  return flat(a) === flat(b);
}
