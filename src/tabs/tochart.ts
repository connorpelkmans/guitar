/** Turns a tab sheet into a chart the app can play and score. Whatever doesn't carry over is reported. */
import { NO_ROOM, repair, unfold, type Remark } from '../app/importer/convert';
import { placeAll, planStrings } from '../app/importer/strings';
import { CHART_FORMAT, CHART_VERSION, MAX_FRET, barBeats, validateChart, type Chart, type ChartBar, type ChartNote } from '../engine/chart';
import { momentsOf, timeBar, timeCut, writtenLength, type RhythmOptions, type TimedBar } from './rhythm';
import { type ChartOptions, type Sheet, type SheetBar } from './sheet';

export interface TabConversion {
  chart: Chart | null;
  blocked: string | null;
  remarks: Remark[];
  /** What each bar of the sheet became. */
  timed: TimedBar[];
  /** For each bar of the chart, the bar of the sheet it comes from. Repeats are written out. */
  order: number[];
  meter: [number, number];
  /** The sheet didn't say, so this was worked out from the spacing. */
  guessed: { meter: boolean; bpm: boolean };
  /** How the recording is tuned, when the chart leaves that out to spare you the retuning. */
  written?: string;
}

/** Bars whose rhythm deserves a look. */
export const UNSURE = 0.9;
const DEFAULT_BPM = 100;

const mode = (xs: readonly number[]): number => {
  const count = new Map<number, number>();
  for (const x of xs) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
};
const median = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/** A long line without bar lines: put them in every four beats, taking the usual distance as an eighth note. */
export function addBarLines(sheet: Sheet, beats: number): Sheet {
  const played = sheet.bars.filter((b) => b.notes.length > 0);
  const lone = played.length > 0 && played.every((b) => momentsOf(b).length > 16 || b.x1 - b.x0 > 56) && sheet.spacing === 'even';
  if (!lone || sheet.bars.some((b) => b.fixed)) return sheet;
  const gaps = played.flatMap((b) => {
    const xs = momentsOf(b).map((m) => m.x);
    return xs.slice(1).map((x, i) => x - xs[i]);
  });
  const width = Math.max(1, mode(gaps)) * 2 * beats;
  const bars = sheet.bars.flatMap((b): SheetBar[] => {
    const first = b.notes.length ? Math.min(...b.notes.map((n) => n.x)) : b.x0;
    const parts = Math.max(1, Math.round((b.x1 - first) / width));
    return Array.from({ length: parts }, (_, k) => {
      const x0 = k === 0 ? b.x0 : first + k * width;
      const x1 = k === parts - 1 ? b.x1 : first + (k + 1) * width;
      const inside = (x: number): boolean => (x >= x0 || k === 0) && (x < x1 || k === parts - 1);
      return {
        ...(k === 0 ? b : {}), x0, x1, notes: b.notes.filter((n) => inside(n.x)), chords: b.chords.filter((c) => inside(c.x)), rhythm: b.rhythm?.filter((h) => inside(h.x)),
        repeatEnd: k === parts - 1 ? b.repeatEnd : undefined,
      };
    });
  });
  return { ...sheet, bars, remarks: [...sheet.remarks, 'This tab has no bar lines, so I put one in every four beats. Check the rhythm.'] };
}

/**
 * Bars that are typed clearly shorter than the others, in proportion to the full ones: pickups, and the odd bar with
 * fewer beats. Only when nearly all bars have the same width, or it would mean nothing.
 */
function shortBars(sheet: Sheet, lead: number): Map<number, number> {
  const out = new Map<number, number>();
  const widths = sheet.bars.map((b) => b.x1 - b.x0 - lead);
  const full = mode(widths);
  if (sheet.bars.length < 3 || widths.filter((w) => Math.abs(w - full) <= 1).length < sheet.bars.length * 0.5) return out;
  widths.forEach((w, i) => {
    const count = momentsOf(sheet.bars[i]).length;
    if (w < full * 0.9 && w > 0 && (i === 0 || i === widths.length - 1 || count > 1) && count > 0) out.set(i, w / full);
  });
  return out;
}

/** The time signature of a shortened bar, to the nearest eighth note. */
const partMeter = (beats: number): [number, number] => {
  const eighths = Math.max(1, Math.round(beats * 2));
  return eighths % 2 === 0 ? [eighths / 2, 4] : [eighths, 8];
};
const beatsOf = ([n, d]: [number, number]): number => (n * 4) / d;

/**
 * Sheets with stems say how long every note is, so most bars add up to the time signature by themselves. That is worth
 * more than a time signature read from the picture, which may only hold for the first bar.
 */
function fromStems(sheet: Sheet): { meter: [number, number]; pickup?: [number, number] } | null {
  if (sheet.spacing !== 'engraved') return null;
  const sums = sheet.bars.map(writtenLength);
  const known = sums.filter((s): s is number => s !== null && s > 0);
  const usual = mode(known);
  if (known.length < 3 || known.filter((s) => s === usual).length < Math.max(3, sheet.bars.filter((b) => b.notes.length > 1).length * 0.4)) return null;
  const eighths = Math.round(usual * 2);
  if (Math.abs(usual * 2 - eighths) > 0.01 || eighths < 2 || eighths > 16) return null;
  const first = sums[0];
  const pickup = first !== null && first < usual && Math.abs(first * 2 - Math.round(first * 2)) < 0.01 ? partMeter(first) : undefined;
  return { meter: partMeter(usual), pickup };
}

/**
 * A first bar that is too short for its notes to fill it, going by the room notes get in the other bars. In quarter
 * notes, or null when it looks like any other bar.
 */
function pickupFromSpacing(sheet: Sheet, timed: TimedBar[], beats: number): number | null {
  const gapsOf = (t: TimedBar, bar: SheetBar): number[] => t.moments.map((m, i) => (t.moments[i + 1]?.x ?? bar.x1) - m.x);
  const first = timed[0];
  // Stems that fill the bar settle it.
  if ((writtenLength(sheet.bars[0]) ?? 0) >= beats) return null;
  const scalesOf = (from: number, to: number): number[] => timed.slice(from, to).flatMap((t, i) =>
    t.misfit < 0.12 && t.moments.length > 2 ? gapsOf(t, sheet.bars[from + i]).slice(0, -1).map((g, k) => g / Math.pow(t.moments[k].len, 0.6)) : []);
  // Every line of a sheet is stretched to the same width, so the bars next to this one are the ones to go by.
  const line = sheet.bars.findIndex((b, i) => i > 0 && b.head);
  const near = scalesOf(1, line < 0 ? timed.length : line);
  const scales = near.length >= 3 ? near : scalesOf(1, timed.length);
  // Programs differ in how much room a long note gets. A bar as wide as a full one with as many notes is full.
  const span = (t: TimedBar, bar: SheetBar): number => gapsOf(t, bar).reduce((a, g) => a + g, 0);
  if (timed.slice(1, line < 0 ? timed.length : line).some((t, i) => t.moments.length > 1 && t.moments.length === first.moments.length && span(first, sheet.bars[0]) > span(t, sheet.bars[i + 1]) * 0.93)) return null;
  if (scales.length < (scales === near ? 3 : 8) || first.moments.length === 0 || first.moments.length > 6) return null;
  const scale = median(scales);
  const sum = gapsOf(first, sheet.bars[0]).reduce((a, g) => a + Math.pow(g / scale, 1 / 0.6), 0);
  const part = Math.max(0.5, Math.round(sum * 2) / 2);
  return sum < beats * 0.7 && part < beats ? part : null;
}

/** Times the bars the picture cuts off, by the room notes get in the whole bars. Returns how much of each there is. */
function timeCutBars(sheet: Sheet, timed: TimedBar[], beatsOfBar: readonly number[], unit: number, lead: number): Map<number, number> {
  const out = new Map<number, number>();
  if (!sheet.bars.some((b) => b.cut)) return out;
  const whole = timed.flatMap((t, i) => (!sheet.bars[i].cut && !sheet.bars[i].fixed && t.moments.length > 0 ? [{ t, x1: sheet.bars[i].x1 }] : []));
  const known: { len: number; gap: number; n: number }[] = [];
  const learn = (all: { len: number; gap: number }[]): void => {
    for (const len of new Set(all.map((g) => g.len))) if (!known.some((k) => k.len === len)) {
      const own = all.filter((g) => g.len === len).map((g) => g.gap);
      known.push({ len, gap: median(own), n: own.length });
    }
  };
  const room = (len: number): number => {
    // What the sheet shows for this length, or for the one closest to it.
    const near = known.reduce((a, k) => (Math.abs(Math.log(k.len / len)) + 0.5 / k.n < Math.abs(Math.log(a.len / len)) + 0.5 / a.n ? k : a));
    return near.gap * Math.pow(len / near.len, 0.6);
  };
  const inner = (t: TimedBar): { len: number; gap: number }[] => t.moments.slice(1).map((m, i) => ({ len: t.moments[i].len, gap: m.x - t.moments[i].x }));
  learn(whole.flatMap(({ t }) => inner(t)));
  const ends = whole.map(({ t, x1 }) => ({ len: t.moments[t.moments.length - 1].len, gap: x1 - t.moments[t.moments.length - 1].x }));
  const spares = known.length ? ends.filter((e) => known.some((k) => k.len === e.len)).map((e) => e.gap - room(e.len)) : [];
  const spare = spares.length ? Math.max(0, median(spares)) : 0;
  // Long notes often stand alone in their bars, so only the bar line behind them shows how much room they get.
  learn(ends.map((e) => ({ len: e.len, gap: Math.max(1, e.gap - spare) })));
  // With nothing to go by, the usual distance is an eighth note.
  if (known.length === 0) learn(timed.flatMap(inner).map((g) => ({ ...g, len: 0.5 })));
  if (known.length === 0) return out;
  sheet.bars.forEach((bar, i) => {
    if (!bar.cut || bar.fixed || bar.notes.length === 0) return;
    const { beats, ...t } = timeCut(bar, { beats: beatsOfBar[i], unit, cut: bar.cut, room, spare, lead });
    timed[i] = t;
    out.set(i, beats);
  });
  return out;
}

/**
 * Songs repeat themselves. Where the spacing of a bar says little, because words or a melody pull it about, a bar with the
 * same notes in the same order that did fit tells how it goes.
 */
function fromTwins(sheet: Sheet, timed: TimedBar[], beats: readonly number[]): void {
  const keys = timed.map((t) => t.moments.map((m) => m.notes.map((n) => `${n.line}:${n.dead ? 'x' : n.fret}`).sort()));
  const alike = (a: string[][], b: string[][]): boolean => {
    if (a.length !== b.length || a.length < 3) return false;
    let same = 0;
    let all = 0;
    a.forEach((m, i) => {
      all += Math.max(m.length, b[i].length);
      same += m.filter((k) => b[i].includes(k)).length;
    });
    return same >= all * 0.8;
  };
  timed.forEach((t, i) => {
    const { fixed, loose } = sheet.bars[i];
    if (fixed || (!loose && t.misfit <= UNSURE)) return;
    let twin: TimedBar | null = null;
    timed.forEach((o, k) => {
      if (k !== i && !sheet.bars[k].loose && o.misfit < UNSURE * 0.35 && beats[k] === beats[i] && (!twin || o.misfit < twin.misfit) && alike(keys[i], keys[k])) twin = o;
    });
    const like = twin as TimedBar | null;
    if (like) timed[i] = { moments: t.moments.map((m, k) => ({ ...m, at: like.moments[k].at, len: like.moments[k].len })), misfit: UNSURE * 0.5 };
    else if (loose && t.moments.length > 1) timed[i] = { ...t, misfit: Math.max(t.misfit, UNSURE * 1.1) };
  });
}

/** Times every bar, choosing how this sheet was typed and, if it doesn't say, its time signature. */
function timeSheet(sheet: Sheet, meters: [number, number][]): { timed: TimedBar[]; meter: [number, number]; meters: ([number, number] | undefined)[] } {
  const even = sheet.spacing === 'even';
  const leads = sheet.bars.filter((b) => b.notes.length && !b.cut?.start).map((b) => Math.min(...b.notes.map((n) => n.x)) - b.x0);
  // Many bars may start with a rest. The smallest distance that isn't a one-off is where beat one stands.
  const lead = even ? Math.min(...leads.filter((x) => leads.filter((y) => y === x).length >= leads.length * 0.1)) : median(leads);
  // Right behind a clef the first note stands further away than behind a bar line, by about the same in every line.
  const headLeads = even ? [] : sheet.bars.filter((b) => b.head && b.notes.length && !b.cut?.start).map((b) => Math.min(...b.notes.map((n) => n.x)) - b.x0);
  const leadOf = (b: SheetBar): number => (!b.head || b.notes.length === 0 ? lead : headLeads.length > 2 ? Math.max(lead, median(headLeads)) : Math.max(lead, Math.min(Math.min(...b.notes.map((n) => n.x)) - b.x0, lead * 2.2)));
  let best: { timed: TimedBar[]; meter: [number, number]; cost: number } | null = null;
  const short = even ? shortBars(sheet, lead) : new Map<number, number>();
  for (const [k, meter] of meters.entries()) for (const narrow of even ? [false, true] : [false]) {
    const timed = sheet.bars.map((bar, i) => {
      const part = bar.meter ? undefined : short.get(i);
      const whole = barBeats({ meter }, { meter: bar.meter });
      const options: RhythmOptions = { beats: part === undefined ? whole : beatsOf(partMeter(part * whole)), spacing: sheet.spacing, lead: leadOf(bar), narrow };
      return timeBar(bar, options);
    });
    // Bars the picture cuts off don't fill any time.
    const full = timed.filter((t, i) => t.moments.length > 0 && !sheet.bars[i].cut);
    const played = full.length > 0 ? full : timed.filter((t) => t.moments.length);
    const cost = played.reduce((a, t) => a + Math.min(3, t.misfit), 0) / Math.max(1, played.length) + (k > 0 ? (even ? 0.12 : 0.01) : 0) + (narrow ? 0.01 : 0);
    if (!best || cost < best.cost - 1e-9) best = { timed, meter, cost };
  }
  const { timed, meter } = best!;
  const beats = beatsOf(meter);
  if (!even) for (const [i, part] of timeCutBars(sheet, timed, sheet.bars.map((b) => barBeats({ meter }, { meter: b.meter })), meter[1] === 8 ? 0.5 : 1, lead)) short.set(i, part / beats);
  if (!even && !sheet.bars[0].meter && !sheet.bars[0].fixed && !sheet.bars[0].cut) {
    const part = pickupFromSpacing(sheet, timed, beats);
    if (part) {
      short.set(0, part / beats);
      timed[0] = timeBar(sheet.bars[0], { beats: beatsOf(partMeter(part)), spacing: 'engraved', lead: Math.min(...sheet.bars[0].notes.map((n) => n.x)) - sheet.bars[0].x0, narrow: false });
    }
  }
  if (!even) fromTwins(sheet, timed, sheet.bars.map((b, i) => (short.has(i) ? -1 - i : barBeats({ meter }, { meter: b.meter }))));
  return { timed, meter, meters: sheet.bars.map((b, i) => b.meter ?? (short.has(i) && beatsOf(partMeter(short.get(i)! * beats)) !== beats ? partMeter(short.get(i)! * beats) : undefined)) };
}

export function sheetToChart(source: Sheet, options: ChartOptions): TabConversion {
  const found = new Map<string, Set<number>>();
  const say = (text: string, bar?: number): void => {
    const set = found.get(text) ?? new Set<number>();
    if (bar !== undefined) set.add(bar + 1);
    found.set(text, set);
  };
  const stems = fromStems(source);
  const wanted = options.meter ?? (stems && beatsOf(source.meter ?? [1, 64]) !== beatsOf(stems.meter) ? stems.meter : source.meter);
  let sheet = addBarLines(source, wanted ? beatsOf(wanted) : 4);
  if (stems?.pickup && !sheet.bars[0].meter && wanted && beatsOf(stems.pickup) < beatsOf(wanted)) sheet = { ...sheet, bars: sheet.bars.map((b, i) => (i === 0 ? { ...b, meter: stems.pickup } : b)) };
  // A short time signature misread at the start would squeeze everything. What the stems add up to counts for more.
  if (stems) sheet = { ...sheet, bars: sheet.bars.map((b) => {
    const long = b.meter && writtenLength(b);
    return long && b.meter && Math.abs(long - beatsOf(b.meter)) > 0.01 && Math.abs(long - beatsOf(stems.meter)) < 0.01 ? { ...b, meter: undefined } : b;
  }) };
  for (const r of sheet.remarks) say(r);

  const { timed, meter, meters } = timeSheet(sheet, wanted ? [wanted] : [[4, 4], [3, 4]]);
  const used = new Map<number, number>();
  for (const b of sheet.bars) for (const n of b.notes) used.set(n.line, (used.get(n.line) ?? 0) + 1);
  const strings = planStrings(sheet, used, options.tuneAs);
  for (const r of strings.remarks) say(r);
  const result = (chart: Chart | null, blocked: string | null, order: number[] = []): TabConversion => ({
    chart, blocked, remarks: [...found].map(([text, set]) => ({ text, bars: [...set].sort((a, b) => a - b) })), timed, order, meter,
    guessed: { meter: !wanted, bpm: !options.bpm && !sheet.bpm }, written: strings.written,
  });

  const order = unfold(sheet.bars.map((b) => ({ isRepeatStart: !!b.repeatStart, repeatCount: b.repeatEnd ?? 0, alternateEndings: b.endings ?? 0 })));
  const bars = order.map((i): ChartBar => {
    const from = sheet.bars[i];
    const bar: ChartBar = { notes: [] };
    const own = meters[i];
    if (own && (own[0] !== meter[0] || own[1] !== meter[1])) bar.meter = [...own];
    if (own && !from.meter) say(from.cut ? 'The picture cuts this bar off, so I only counted the part I can see.' : 'Shorter than the other bars, so I counted fewer beats.', i);
    if (from.section) bar.section = from.section;
    if (from.chords[0]) bar.chord = from.chords[0].name;
    if (from.lyric) bar.lyric = from.lyric;
    for (const m of timed[i].moments) for (const { note: n, spot } of placeAll(m.notes, strings)) {
      if (!spot) {
        say(n.fret > MAX_FRET ? `Notes above fret ${MAX_FRET} are left out.` : NO_ROOM, i);
        continue;
      }
      const c: ChartNote = { at: m.at, len: n.len ?? m.len, string: spot.string, fret: n.dead ? 0 : spot.fret };
      if (n.dead) c.dead = true;
      else {
        if (n.palmMute) c.palmMute = true;
        else if (n.letRing) c.letRing = true;
        if (n.vibrato) c.vibrato = true;
        if (n.bend && n.fret > 0) c.bend = Math.min(3, n.bend);
        if (n.hammer) c.hammerOn = true;
        else if (n.pull) c.pullOff = true;
        else if (n.slide) c.slide = true;
      }
      if (options.path === 'fingerstyle') c.voice = spot.string >= 4 ? 'bass' : 'melody';
      bar.notes.push(c);
    }
    return bar;
  });
  if (bars.every((b) => b.notes.length === 0)) return result(null, 'There are no notes to play in this tab.', order);

  const bpm = Math.round(Math.min(320, Math.max(20, options.bpm ?? sheet.bpm ?? DEFAULT_BPM)));
  const chart: Chart = {
    format: CHART_FORMAT, version: CHART_VERSION, id: options.id, title: (options.title ?? sheet.title)?.trim() || 'Untitled', path: options.path, kind: 'song', level: 3,
    composer: sheet.artist ?? '', rights: 'Imported by you, stays on this computer', bpm, meter, bars, backing: { style: 'click' }, ...(strings.tuning ? { tuning: strings.tuning } : {}), ...(strings.capo ? { capo: strings.capo } : {}),
  };
  stretchSlurs(chart);
  repair(chart, (text, bar) => say(text, order[bar]));
  const problems = validateChart(chart);
  for (const p of problems) if (p.hand) say('Hard or impossible for one hand, by my rules. Check whether I read it right.', p.bar === null ? undefined : order[p.bar]);
  const broken = problems.find((p) => !p.hand);
  if (broken) return result(null, `I couldn’t turn this into a playable song: ${broken.message}${broken.bar === null ? '' : ` (bar ${order[broken.bar] + 1})`}.`, order);
  return result(chart, null, order);
}

/** On a sheet a slur can start in one bar and end in the next. The first note then has to ring over the bar line. */
function stretchSlurs(chart: Chart): void {
  chart.bars.forEach((bar, b) => bar.notes.forEach((n) => {
    if (!(n.hammerOn || n.pullOff || n.slide) || bar.notes.some((m) => m.string === n.string && m.at < n.at)) return;
    const before = chart.bars[b - 1]?.notes.filter((m) => m.string === n.string).at(-1);
    if (before && !before.dead && !before.palmMute) before.letRing = true;
  }));
}
