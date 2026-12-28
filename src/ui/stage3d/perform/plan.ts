/**
 * Turns the music into what each musician has to do, and when. No 3D in here: everything can be tested.
 * Times are seconds at written tempo, the same clock as Player.position.
 */
import { isBass, type BandEvent } from '../../../coach/backing';
import { POP_STYLES, barBeats, type Chart, type TimedNote } from '../../../engine/chart';
import { rootOf, shapeFor, type Shape } from '../../../engine/shapes';

/** The last item that starts at or before `t`, or -1. */
export function lastBefore(items: readonly { time: number }[], t: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].time <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
export const ease = (t: number): number => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

// ----- Drums

export type Piece = 'snare' | 'hat' | 'ride' | 'crash' | 'kick' | 'sticks' | 'shaker';
export interface Hit { time: number; piece: Piece; gain: number; open?: boolean }
export interface DrumPlan { right: Hit[]; left: Hit[]; kick: Hit[]; /** Everything that rings, for the cymbals. */ cymbals: Hit[] }

/** Which hand plays which drum. The right hand keeps time, the left plays the snare; fast snare notes alternate. */
export function drumPlan(events: readonly BandEvent[]): DrumPlan {
  const plan: DrumPlan = { right: [], left: [], kick: [], cymbals: [] };
  const busy = new Set<number>();
  for (const e of events) {
    if (e.sound === 'hat' || e.sound === 'tick' || e.sound === 'open-hat' || e.sound === 'ride' || e.sound === 'shaker') busy.add(Math.round(e.time * 1000));
  }
  let lastSnare: { time: number; right: boolean } | null = null;
  for (const e of events) {
    const { time, gain } = e;
    switch (e.sound) {
      case 'crash': plan.right.push({ time, gain, piece: 'crash' }); break;
      case 'tick': plan.right.push({ time, gain, piece: 'hat' }); break;
      case 'kick': plan.kick.push({ time, gain, piece: 'kick' }); break;
      case 'hat': plan.right.push({ time, gain, piece: 'hat' }); break;
      case 'open-hat': plan.right.push({ time, gain, piece: 'hat', open: true }); break;
      case 'ride': plan.right.push({ time, gain, piece: 'ride' }); break;
      case 'shaker': plan.right.push({ time, gain, piece: 'shaker' }); break;
      case 'click': case 'accent': plan.right.push({ time, gain, piece: 'sticks' }); plan.left.push({ time, gain, piece: 'sticks' }); break;
      case 'snare': case 'big-snare': case 'clap': case 'snap': case 'rim': {
        const quick: boolean = lastSnare !== null && time - lastSnare.time < 0.32;
        const right: boolean = quick && !lastSnare!.right && !busy.has(Math.round(time * 1000));
        plan[right ? 'right' : 'left'].push({ time, gain, piece: 'snare' });
        lastSnare = { time, right };
        break;
      }
    }
  }
  // One hand hits one thing at a time: the crash before the hi-hat, an open hi-hat before a closed one.
  const weight = (h: DrumPlan['right'][number]): number => (h.piece === 'crash' ? 2 : h.open ? 1 : 0);
  plan.right.sort((a, b) => a.time - b.time || weight(b) - weight(a));
  const crashes = plan.right.filter((h) => h.piece === 'crash').map((h) => h.time);
  plan.right = plan.right.filter((h, i, all) => (i === 0 || h.time - all[i - 1].time > 1e-6) && (h.piece === 'crash' || !crashes.some((c) => Math.abs(c - h.time) < 0.05)));
  plan.cymbals = plan.right.filter((h) => h.piece === 'hat' || h.piece === 'ride' || h.piece === 'crash');
  return plan;
}

export interface Strike {
  from: Piece | null;
  to: Piece | null;
  /** 0 at `from`, 1 at `to`. */
  move: number;
  /** Metres above the drum. */
  lift: number;
  /** Seconds since the last hit. */
  since: number;
  gain: number;
}

/**
 * Where a hand is between two hits: it bounces off, travels, waits, and comes down faster and faster.
 * At the time of a hit the lift is exactly 0.
 */
export function strikeAt(hits: readonly Hit[], t: number): Strike {
  const i = lastBefore(hits, t);
  const a = i >= 0 ? hits[i] : null;
  const b = i + 1 < hits.length ? hits[i + 1] : null;
  const since = a ? t - a.time : 99;
  const left = b ? b.time - t : 99;
  const gap = Math.min(1.6, (a && b ? b.time - a.time : 1.6));
  const high = Math.min(0.24, 0.03 + gap * 0.34) * (0.55 + 0.75 * (b?.gain ?? 0.3));
  const up = Math.min(gap * 0.5, 0.2);
  const down = Math.min(gap * 0.42, 0.13);
  const rest = 0.07;
  // Long pauses: rest just above the drum and lift again in time.
  const ready = Math.min(gap * 0.5, 0.34);
  let lift = since < up ? high * ease(since / up) ** 0.8 : high;
  if (gap > 0.9 && since >= up) lift = left > ready + down ? rest + (high - rest) * (1 - ease((since - up) / 0.25)) : rest + (high - rest) * ease(1 - (left - down) / ready);
  if (left < down) lift = Math.min(lift, high * (1 - (1 - left / down) ** 2));
  if (!b && since >= up) lift = rest + (high - rest) * (1 - ease((since - up) / 0.4));
  const travel = Math.min(gap * 0.8, 0.3);
  return { from: a?.piece ?? b?.piece ?? null, to: b?.piece ?? a?.piece ?? null, move: b ? ease(1 - (left - down * 0.6) / travel) : 0, lift: Math.max(0, lift), since, gain: a?.gain ?? 0 };
}

/** Swing of a cymbal, radians: every hit pushes it, then it rocks to rest. */
export function cymbalSwing(hits: readonly Hit[], piece: Piece, t: number): number {
  let sum = 0;
  for (let i = lastBefore(hits, t); i >= 0 && t - hits[i].time < 2.5; i--) {
    if (hits[i].piece !== piece) continue;
    const s = t - hits[i].time;
    sum += hits[i].gain * 0.2 * Math.exp(-s * 2.1) * Math.sin(s * (piece === 'ride' ? 13 : 16)) * Math.min(1, s / 0.02);
  }
  return Math.max(-0.22, Math.min(0.22, sum));
}

// ----- Bass

export interface BassNote { time: number; duration: number; string: number; fret: number; /** Index or middle finger of the right hand. */ finger: 1 | 2; gain: number }
export const BASS_TUNING = [28, 33, 38, 43];

/** Puts bass notes on the neck where the hand has to move least. */
export function bassPlan(events: readonly BandEvent[]): BassNote[] {
  let hand = 3;
  let finger: 1 | 2 = 2;
  let before = -9;
  return events.filter((e) => isBass(e.sound) && e.midi !== undefined).map((e) => {
    let best = { cost: Infinity, string: 0, fret: 0 };
    BASS_TUNING.forEach((open, string) => {
      const fret = e.midi! - open;
      if (fret < 0 || fret > 19) return;
      const off = fret === 0 ? 0 : Math.max(0, hand - fret, fret - hand - 3);
      const cost = off * 2 + string * 0.4 + (fret > 12 ? 4 : 0);
      if (cost < best.cost) best = { cost, string, fret };
    });
    if (best.fret > 0) hand = best.fret < hand ? best.fret : best.fret > hand + 3 ? best.fret - 3 : hand;
    finger = e.time - before > 0.9 ? 1 : finger === 1 ? 2 : 1;
    before = e.time;
    return { time: e.time, duration: e.duration ?? 0.3, string: best.string, fret: best.fret, finger, gain: e.gain };
  });
}

// ----- Left hand of a guitarist

export interface Press {
  /** 1 index to 4 little finger. */
  finger: number;
  string: number;
  fret: number;
  /** A barre also covers all higher strings up to this one. */
  to?: number;
}
export interface Hold {
  time: number;
  until: number;
  /** Fret of the index finger. */
  anchor: number;
  presses: Press[];
  /** Semitones, for bent notes. */
  bend: number;
  vibrato: boolean;
}

function fromShape(shape: Shape): Press[] {
  const out: Press[] = [];
  shape.frets.forEach((fret, string) => {
    const finger = shape.fingers[string];
    if (!fret || !finger) return;
    const same = out.find((p) => p.finger === finger && p.fret === fret);
    if (same) same.to = string;
    else out.push({ finger, string, fret });
  });
  return out;
}

/** Fingers for notes that sound together, lowest fret first. */
export function fingersFor(notes: readonly { string: number; fret: number }[], anchor: number): Press[] {
  const down = notes.filter((n) => n.fret > 0).sort((a, b) => a.fret - b.fret || a.string - b.string);
  const out: Press[] = [];
  let next = 1;
  for (let i = 0; i < down.length; i++) {
    const n = down[i];
    const twins = down.filter((q) => q.fret === n.fret);
    // Several notes on the lowest fret: the index finger lies across. Two on a higher one: the ring finger.
    if (twins.length > 1 && twins[0] === n && (next === 1 ? twins.length > 2 || down.length > 4 : down.length - i > 5 - next)) {
      const finger = Math.max(next, Math.min(4, n.fret - anchor + 1));
      out.push({ finger, string: Math.min(...twins.map((q) => q.string)), fret: n.fret, to: Math.max(...twins.map((q) => q.string)) });
      next = finger + 1;
      i += twins.length - 1;
      continue;
    }
    const finger = Math.min(4, Math.max(next, n.fret - anchor + 1));
    if (out.some((p) => p.finger === finger)) continue;
    out.push({ finger, string: n.string, fret: n.fret });
    next = finger + 1;
  }
  return out;
}

export function together<T extends { time: number }>(notes: readonly T[]): T[][] {
  const out: T[][] = [];
  for (const n of notes) {
    const g = out[out.length - 1];
    if (g && n.time - g[0].time < 0.012) g.push(n);
    else out.push([n]);
  }
  return out;
}

/** What the left hand holds through the piece. Chord shapes stay down while their notes are picked one by one. */
export function leftHand(chart: Pick<Chart, 'bars'>, notes: readonly TimedNote[]): Hold[] {
  const chords: (Shape | null)[] = [];
  let name: string | undefined;
  for (const b of chart.bars) {
    name = b.chord ?? name;
    chords.push(name ? shapeFor(name) : null);
  }
  const groups = together(notes);
  const out: Hold[] = [];
  let anchor = 1;
  groups.forEach((g, i) => {
    const time = g[0].time;
    const until = i + 1 < groups.length ? groups[i + 1][0].time : time + Math.max(...g.map((n) => n.duration));
    const bend = Math.max(0, ...g.map((n) => n.bend ?? 0));
    const vibrato = g.some((n) => n.vibrato);
    const shape = chords[g[0].bar];
    const inShape = shape && g.every((n) => shape.frets[n.string] === n.fret || n.dead);
    let presses: Press[];
    if (inShape && shape.frets.some((f) => f)) {
      presses = fromShape(shape);
      anchor = Math.min(...presses.map((p) => p.fret - p.finger + 1).map((a) => Math.max(1, a)));
    } else {
      const frets = g.filter((n) => n.fret > 0).map((n) => n.fret);
      if (frets.length > 0) {
        const lo = Math.min(...frets);
        const hi = Math.max(...frets);
        if (g.length > 1) anchor = lo;
        else if (lo < anchor || hi > anchor + 3) {
          // Move so that the notes that follow also fit under the hand.
          let a = lo;
          let b = hi;
          for (let k = i + 1; k < groups.length && k < i + 7; k++) {
            const fs = groups[k].filter((n) => n.fret > 0).map((n) => n.fret);
            if (fs.length === 0) continue;
            const na = Math.min(a, ...fs);
            const nb = Math.max(b, ...fs);
            if (nb - na > 3) break;
            a = na;
            b = nb;
          }
          anchor = Math.max(1, lo < anchor ? a : Math.max(a, b - 3 > a ? b - 3 : a));
          // Bends want the strong ring finger.
          if (bend > 0) anchor = Math.max(1, hi - 2);
        }
        presses = fingersFor(g, anchor);
        // A finger that still rings on another string stays.
        const prev = out[out.length - 1];
        if (prev && prev.anchor === anchor && g.length === 1) {
          for (const p of prev.presses) if (!presses.some((q) => q.finger === p.finger || q.string === p.string) && notes.some((n) => n.time < time && n.time + n.duration > time + 0.05 && n.string === p.string && n.fret === p.fret)) presses.push(p);
        }
      } else presses = [];
    }
    const prev = out[out.length - 1];
    const key = (p: Press[]): string => p.map((q) => `${q.finger}:${q.string}:${q.fret}:${q.to ?? ''}`).sort().join();
    if (prev && !bend && !vibrato && !prev.bend && !prev.vibrato && prev.anchor === anchor && key(prev.presses) === key(presses)) prev.until = until;
    else out.push({ time, until, anchor, presses, bend, vibrato });
  });
  return out;
}

/** Which hold is on at a time, and how far the hand is on its way to the next one (0 to 1, there in time for it). */
export function holdAt(holds: readonly Hold[], t: number): { now: Hold | null; next: Hold | null; move: number } {
  const i = lastBefore(holds, t);
  const now = holds[Math.max(0, i)] ?? null;
  if (i < 0) return { now, next: null, move: 0 };
  const next = holds[i + 1] ?? null;
  if (!next) return { now, next: null, move: 0 };
  const far = Math.abs(next.anchor - now.anchor);
  const need = Math.min(0.09 + far * 0.02, 0.3, (next.time - now.time) * 0.6);
  // The hand arrives a moment before the string is struck.
  const move = ease(1 - (next.time - 0.012 - t) / need);
  return { now, next, move };
}

// ----- Right hand of a guitarist

export interface Stroke {
  time: number;
  from: number;
  to: number;
  up: boolean;
  mute: boolean;
  gain: number;
  /** Seconds the pick needs to cross the strings. */
  long: number;
}

export function strokes(notes: readonly TimedNote[]): Stroke[] {
  const out: Stroke[] = [];
  for (const g of together(notes)) {
    const struck = g.filter((n) => n.how === 'pluck');
    if (struck.length === 0) continue;
    const time = struck[0].time;
    const strings = struck.map((n) => n.string);
    const [lo, hi] = [Math.min(...strings), Math.max(...strings)];
    const prev = out[out.length - 1];
    const said = struck.find((n) => n.pick)?.pick;
    // Without marks: down after a pause, otherwise back and forth.
    const gap = prev ? time - prev.time : 9;
    const up = said ? said === 'up' : struck.length > 2 ? gap < 0.42 && !prev!.up : gap < 0.36 && !prev!.up;
    out.push({ time, from: up ? hi : lo, to: up ? lo : hi, up, mute: struck.some((n) => n.palmMute), gain: 0.7, long: struck.length > 1 ? 0.02 + 0.006 * (hi - lo) : 0 });
  }
  return out;
}

/**
 * Where the pick is: `string` counts strings from the lowest (fractions lie between two), `lift` is metres in front of them.
 * It crosses each struck string at the moment it sounds.
 */
export function pickAt(list: readonly Stroke[], t: number): { string: number; lift: number; mute: number; swing: number; since: number } {
  const i = lastBefore(list, t);
  const a = i >= 0 ? list[i] : null;
  const b = i + 1 < list.length ? list[i + 1] : null;
  const over = (s: Stroke): number => (s.long > 0 ? 0.9 : 0.42);
  const start = (s: Stroke): number => s.from + (s.up ? over(s) : -over(s));
  const end = (s: Stroke): number => s.to + (s.up ? -over(s) : over(s));
  if (!a && !b) return { string: 2.5, lift: 0.012, mute: 0, swing: 0, since: 99 };
  const since = a ? t - a.time : 99;
  const after = a ? 0.035 + a.long : 0;
  if (a && since <= after) {
    // The first string sounds at `a.time`; the rest of the way follows.
    const s0 = a.from;
    const u = since / after;
    return { string: s0 + (end(a) - s0) * u, lift: 0, mute: a.mute ? 1 : 0, swing: a.up ? -1 : 1, since };
  }
  if (!b) {
    const e = end(a!);
    const u = ease((since - after) / 0.5);
    return { string: e, lift: 0.012 * u, mute: a!.mute ? 1 - u : 0, swing: 0, since };
  }
  const left = b.time - t;
  const before = Math.min(0.035, a ? (b.time - a.time) * 0.3 : 0.035);
  if (left <= before) {
    const u = 1 - left / before;
    return { string: start(b) + (b.from - start(b)) * u, lift: 0, mute: b.mute ? 1 : 0, swing: b.up ? -1 : 1, since };
  }
  const gap = a ? b.time - a.time - after - before : 1;
  const u = a ? Math.max(0, Math.min(1, (since - after) / Math.max(1e-3, gap))) : Math.max(0, 1 - (left - before) / 0.4);
  const from = a ? end(a) : start(b);
  // Same direction twice: the pick lifts over the strings on its way back.
  const back = a ? Math.sign(start(b) - end(a)) !== 0 && a.up === b.up : false;
  const wait = gap > 0.5 ? ease((u * gap - (gap - 0.34)) / 0.34) : ease(u);
  const lift = Math.sin(Math.PI * wait) * (back ? 0.013 : 0.004) + (gap > 0.5 ? 0.006 * (1 - wait) * Math.min(1, u * 4) : 0);
  return { string: from + (start(b) - from) * wait, lift, mute: a ? (a.mute && b.mute ? 1 : a.mute ? 1 - wait : b.mute ? wait : 0) : b.mute ? wait : 0, swing: 0, since };
}

/** Fingerstyle: when each finger plucks. p = 0, i = 1, m = 2, a = 3. */
export function plucks(notes: readonly TimedNote[]): { time: number; string: number }[][] {
  const out: { time: number; string: number }[][] = [[], [], [], []];
  for (const g of together(notes)) for (const n of g) {
    if (n.how !== 'pluck') continue;
    const f = n.finger ? 'pima'.indexOf(n.finger) : n.voice === 'bass' || n.string < 3 ? 0 : n.string - 2;
    out[f].push({ time: n.time, string: n.string });
  }
  return out;
}

/** The band's rhythm guitarist: strums the chord with the bass drum and snare. */
export function rhythmPart(chart: Chart, events: readonly BandEvent[], bars: readonly number[]): { holds: Hold[]; strokes: Stroke[] } {
  const holds: Hold[] = [];
  const strums: Stroke[] = [];
  const style = chart.backing?.style;
  let name: string | undefined;
  const heavy = style === 'metal' || style === 'punk' || style === 'rock';
  chart.bars.forEach((b, i) => {
    name = b.chord ?? name;
    if (!name) return;
    const root = rootOf(name);
    if (root === null) return;
    const shape = (heavy ? shapeFor(`${/^[A-G][#b]?/.exec(name)![0]}5`) : shapeFor(name)) ?? shapeFor(`${/^[A-G][#b]?/.exec(name)![0]}5`);
    if (!shape) return;
    const presses = fromShape(shape);
    const anchor = Math.max(1, presses.length ? Math.min(...presses.map((p) => p.fret - p.finger + 1)) : 1);
    const last = holds[holds.length - 1];
    if (last && JSON.stringify(last.presses) === JSON.stringify(presses)) last.until = bars[i + 1];
    else holds.push({ time: bars[i], until: bars[i + 1], anchor, presses, bend: 0, vibrato: false });
    const strings = shape.frets.flatMap((f, s) => (f === null ? [] : [s]));
    const [lo, hi] = [strings[0], heavy ? strings[0] + Math.min(2, strings.length - 1) : strings[strings.length - 1]];
    for (const e of events) {
      if (e.time < bars[i] - 1e-3 || e.time >= bars[i + 1] - 1e-3) continue;
      const wanted = style === 'metal' ? e.sound === 'kick' || e.sound === 'snare' : style === 'funk' ? e.sound === 'hat' : isBass(e.sound) || e.sound === 'snare' || e.sound === 'clap' || e.sound === 'snap' || e.sound === 'big-snare';
      const prev = strums[strums.length - 1];
      if (!wanted || (prev && e.time - prev.time < 0.09)) continue;
      const up = !heavy && !!prev && e.time - prev.time < 0.36 && !prev.up;
      strums.push({ time: e.time, from: up ? hi : lo, to: up ? lo : hi, up, mute: style === 'metal' && e.sound === 'kick', gain: 0.6, long: 0.02 + 0.006 * (hi - lo) });
    }
  });
  return { holds, strokes: strums };
}

// ----- Voice

export interface Syllable { time: number; end: number; open: number; round: number }

/** Mouth shapes for the vowels of a line of text. */
export function vowels(text: string): { open: number; round: number }[] {
  const out: { open: number; round: number }[] = [];
  for (const word of text.toLowerCase().normalize('NFD').replace(/[^a-z'\s-]/g, '').split(/[\s-]+/)) {
    const groups = word.replace(/([^aeiou])e$/, '$1').replace(/([^aeiou])es$/, '$1s').match(/[aeiouy]+/g) ?? (word ? word.match(/[aeiouy]+/g) : null);
    if (!groups) continue;
    for (const g of groups) out.push(g[0] === 'a' ? { open: 1, round: 0 } : g.startsWith('oo') || g[0] === 'u' ? { open: 0.45, round: 1 } : g[0] === 'o' ? { open: 0.8, round: 0.7 } : g[0] === 'e' ? { open: 0.6, round: 0 } : { open: 0.42, round: 0 });
  }
  return out;
}

/** Spreads the words of each bar over the tune's notes in it, or evenly when there are too few. */
export function singing(chart: Chart, notes: readonly TimedNote[], bars: readonly number[]): Syllable[] {
  const out: Syllable[] = [];
  chart.bars.forEach((b, i) => {
    const v = b.lyric ? vowels(b.lyric) : b.sung ? b.sung.map(() => ({ open: 0.55, round: 0.9 })) : [];
    if (v.length === 0) return;
    const start = bars[i];
    const end = bars[i + 1];
    const beat = (end - start) / barBeats(chart, b);
    const tune = b.sung ? b.sung.map((n) => start + n.at * beat) : together(notes.filter((n) => n.bar === i && n.voice === 'melody')).map((g) => g[0].time);
    const times = tune.length >= v.length ? Array.from({ length: v.length }, (_, k) => tune[Math.floor((k * tune.length) / v.length)]) : v.map((_, k) => start + ((end - start) * k) / v.length);
    v.forEach((m, k) => {
      const until = k + 1 < times.length ? times[k + 1] : end;
      out.push({ time: times[k], end: times[k] + Math.min(until - times[k] - 0.03, 1.1), ...m });
    });
  });
  return out;
}

export function mouthAt(list: readonly Syllable[], t: number): { open: number; round: number; singing: boolean } {
  const i = lastBefore(list, t + 0.05);
  const s = i >= 0 ? list[i] : null;
  if (!s) return { open: 0, round: 0, singing: false };
  const inn = ease((t - s.time + 0.05) / 0.08);
  const out = 1 - ease((t - s.end + 0.02) / 0.1);
  const k = Math.max(0, Math.min(inn, out));
  return { open: s.open * k, round: s.round * k, singing: t < s.end + 0.6 };
}

// ----- Mood

/** How the playing goes, 0 (many misses) to 1. Calm but friendly in the middle when nothing is known yet. */
export function mood(recent: readonly boolean[], streak: number): number {
  if (recent.length === 0) return 0.5;
  const good = recent.filter(Boolean).length / recent.length;
  const known = Math.min(1, recent.length / 6);
  return Math.max(0, Math.min(1, 0.5 + known * ((good - 0.62) * 0.9 + Math.min(0.2, streak / 150))));
}

export type Setting = 'band' | 'small';
/** Who is on stage for this piece. */
export interface Lineup { setting: Setting; drums: 'kit' | 'cajon' | 'none'; bass: boolean; second: boolean; singer: boolean; seated: boolean }
export function lineup(chart: Chart, events: readonly BandEvent[]): Lineup {
  const has = (s: string): boolean => events.some((e) => e.sound === s);
  const words = chart.bars.some((b) => b.lyric);
  if (chart.path === 'fingerstyle') {
    const pulse = has('kick') || has('shaker');
    return { setting: 'small', drums: pulse ? 'cajon' : 'none', bass: false, second: false, singer: words, seated: true };
  }
  const kit = has('tick') || has('kick') || has('snare') || has('hat') || has('click') || has('accent');
  const loud = ['rock', 'punk', 'metal', 'pop', 'funk', ...POP_STYLES].includes(chart.backing?.style ?? '');
  return { setting: 'band', drums: kit ? 'kit' : 'none', bass: true, second: loud && events.some((e) => isBass(e.sound)), singer: true, seated: false };
}
