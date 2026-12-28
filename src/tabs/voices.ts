/**
 * Works out when every note of a bar of ordinary notation starts. One staff can carry two voices, so note lengths can't
 * simply be added up: each new note starts where the earliest of the notes still sounding ends. Lengths that were
 * misread are found by insisting that the bar comes out full.
 */

/** Steps per quarter note: fits 32nds, dotted 16ths and triplets of 16ths. */
const PER = 48;

export interface Timed {
  /** Middle, in any unit; only used to see what stands above each other. */
  x: number;
  options: readonly (readonly [len: number, cost: number])[];
  /** Lasts the whole bar. */
  whole?: boolean;
  rest?: boolean;
  beam?: boolean;
  /** Which way its stem points: notes of a triplet share it. */
  up?: boolean;
  /** Printed as part of a triplet. */
  third?: boolean;
}

export interface Fit {
  at: number[];
  len: number[];
  /** 0 = everything fits as printed. */
  cost: number;
  /** Where the last note ends, in quarter notes. */
  end: number;
}

interface State {
  t: number;
  /** When the notes still sounding end. */
  ends: number[];
  cost: number;
  at: number[];
  len: number[];
  /** The first of the notes that start now. */
  first: number;
  /** The last step in time, and how wide it is on the page. */
  step?: { t: number; x: number };
}

const KEEP = 80;

/** Longer notes get more room. Only decides between readings that are equally good otherwise. */
function roomCost(a: { t: number; x: number } | undefined, b: { t: number; x: number }): number {
  if (!a) return 0;
  const time = b.t / a.t;
  const room = b.x / a.x;
  if (time > 1.2) return room < 0.95 ? 0.15 : 0;
  if (time < 0.83) return room > 1.05 ? 0.15 : 0;
  return room > 1.45 || room < 0.7 ? 0.08 : 0;
}

/** What it costs to believe in a triplet that has neither a 3 nor a beam of its own: a misread length is likelier. */
const MISSING = 1.1;

/** `apart`: anything closer than this stands above each other. `beats` null: whatever it adds up to. */
export function fitBar(events: readonly Timed[], beats: number | null, apart: number): Fit {
  if (events.length === 0) return { at: [], len: [], cost: 0, end: beats ?? 0 };
  const printed = new Set(events.flatMap((e, i) => (e.third ? [i] : [])));
  const plain = search(events, beats, apart, printed);
  if (beats === null || plain.cost < 0.3) return plain;
  // Too much for the bar: triplets without their little "3". Take as many as make up for exactly what is too much.
  const loose = search(events, null, apart, printed);
  const over = Math.round((loose.end - beats) * PER);
  if (over <= 0) return plain;
  let best = plain;
  const starts: { own: number[]; saves: number; cost: number }[] = [];
  /** Which notes of its beam a note is: [how many come before it, how many there are]. */
  const inBeam = (i: number): [number, number] => {
    const same = events.flatMap((e, k) => (!e.rest && e.up === events[i].up ? [k] : []));
    const at = same.indexOf(i);
    let a = at;
    let b = at;
    while (a > 0 && events[same[a - 1]].beam) a--;
    while (b < same.length - 1 && events[same[b]].beam) b++;
    return [at - a, b - a + 1];
  };
  for (let i = 0; i < events.length; i++) {
    if (printed.has(i)) continue;
    // Three in a row of the same length and the same voice.
    const own = [i];
    for (let k = i + 1; k < events.length && own.length < 3; k++) {
      if (!events[k].rest && !events[i].rest && events[k].up !== events[own.find((q) => !events[q].rest) ?? i].up) continue;
      if (printed.has(k) || events[k].x - events[own[own.length - 1]].x < apart) continue;
      own.push(k);
    }
    const each = events[i].options[0][0];
    if (own.length === 3 && each <= 1 && own.every((k) => Math.abs(events[k].options[0][0] - each) < 1e-6)) {
      // Three under a beam of their own are a triplet even without the number.
      const [before, many] = events[i].rest ? [0, 0] : inBeam(i);
      starts.push({ own, saves: Math.round(each * PER), cost: many > 0 && many % 3 === 0 && before % 3 === 0 ? 0 : MISSING });
    }
  }
  let tries = 0;
  const choose = (from: number, left: number, taken: number[], own: Set<number>, odd: number): void => {
    if (left === 0) {
      if (++tries > 60) return;
      const r = search(events, beats, apart, own);
      const cut = taken.filter((k) => events[k].beam && !own.has(k + 1) && own.has(k)).length;
      const cost = r.cost + 0.25 + odd + taken.length * 0.02 + cut * 0.2;
      if (cost < best.cost) best = { ...r, cost };
      return;
    }
    for (let k = from; k < starts.length; k++) {
      const s = starts[k];
      if (s.saves > left || s.own.some((q) => own.has(q))) continue;
      choose(k + 1, left - s.saves, [...taken, ...s.own], new Set([...own, ...s.own]), Math.max(odd, s.cost));
    }
  };
  choose(0, over, [], printed, 0);
  return best;
}

function search(events: readonly Timed[], beats: number | null, apart: number, triplet: ReadonlySet<number>): Fit {
  const total = beats === null ? Infinity : Math.round(beats * PER);
  let states: State[] = [{ t: 0, ends: [], cost: 0, at: [], len: [], first: 0 }];
  events.forEach((e, i) => {
    const third = triplet.has(i) ? 2 / 3 : 1;
    const options = e.whole ? [[beats ?? 4, 0] as const] : e.options;
    const next = new Map<string, State>();
    const start = (s: State, t: number, own: number, first: number): void => {
      if (t >= total) return;
      const step = t > s.t ? { t: t - s.t, x: Math.max(1, e.x - events[s.first].x) } : s.step;
      const cost = own + (t > s.t ? roomCost(s.step, step!) : 0);
      const ends = s.ends.filter((q) => q > t);
      for (const [len, odd] of options) {
        const steps = Math.round(len * third * PER);
        const over = Math.max(0, t + steps - total);
        const g: State = {
          t, first, ...(step ? { step } : {}),
          ends: [...new Set([...ends, Math.min(total, t + steps)])].sort((p, q) => p - q),
          cost: s.cost + cost + odd + (over > 0 ? 1.6 + over / PER : 0),
          at: [...s.at, t],
          len: [...s.len, Math.min(total - t, steps)],
        };
        const key = `${t}|${first}|${g.ends.join()}`;
        const known = next.get(key);
        if (!known || g.cost < known.cost) next.set(key, g);
      }
    };
    for (const s of states) {
      if (i === 0) {
        start(s, 0, 0, 0);
        continue;
      }
      const away = e.x - events[s.first].x;
      if (away < apart) start(s, s.t, 0, s.first);
      // Notes of two voices are sometimes printed very close to each other although one comes later.
      if (away >= apart * 0.45) s.ends.filter((q) => q > s.t).slice(0, 3).forEach((t, k) => start(s, t, k * 0.8 + (away < apart ? 0.2 : 0), i));
    }
    // Nothing fits any more: go on from the end of the bar, so that at least the rest keeps its place.
    if (next.size === 0) for (const s of states.slice(0, 1)) {
      const t = Math.min(s.t + PER / 4, total === Infinity ? s.t + PER / 4 : total - 3);
      next.set('', { t, first: i, ends: [Math.min(total, t + PER / 4)], cost: s.cost + 4, at: [...s.at, t], len: [...s.len, PER / 4] });
    }
    states = [...next.values()].sort((p, q) => p.cost - q.cost).slice(0, KEEP);
  });
  let best: State | null = null;
  let bestCost = Infinity;
  for (const s of states) {
    const end = Math.max(...s.ends);
    let cost = s.cost;
    if (total !== Infinity) {
      if (end < total) cost += 1.1 + ((total - end) / PER) * 0.35;
      cost += s.ends.filter((e) => e < end).length * 0.3;
    }
    if (cost < bestCost) {
      best = s;
      bestCost = cost;
    }
  }
  return { at: best!.at.map((v) => v / PER), len: best!.len.map((v) => v / PER), cost: bestCost, end: Math.max(...best!.ends) / PER };
}
