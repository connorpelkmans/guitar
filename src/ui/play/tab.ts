/**
 * Scrolling tab staff: six lines, high e on top, the music moves past a fixed playhead. Draws whatever
 * the player object says; keeps no time of its own.
 */
import type { Chart, TimedNote, Timeline } from '../../engine/chart';
import type { JudgedNote } from '../../engine/judge';
import { noteName } from '../../engine/music';

export interface Look {
  bg: string;
  staff: string;
  /** The bar being played. */
  now: string;
  line: string;
  cream: string;
  soft: string;
  pilot: string;
  good: string;
  warn: string;
  bad: string;
  unsure: string;
  strings: string[];
  display: string;
  body: string;
}

/** What the tab needs to know; the player has it all, the Test Lab brings its own. */
export interface TabSource {
  line: Timeline;
  chart: Chart;
  /** Left out: the chart's own tempo. */
  bpm?: number;
  marks: ReadonlyMap<number, JudgedNote>;
  /** Seconds into the piece at written tempo. */
  position: number;
  /** Leave out the title strip at the top. */
  bare?: boolean;
  state: { section: { from: number; to: number } | null; count: number | null; last: { verdict: JudgedNote['verdict']; at: number } | null; mode: string };
}

export function readLook(el: HTMLElement): Look {
  const c = getComputedStyle(el);
  const v = (n: string): string => c.getPropertyValue(n).trim();
  return {
    bg: v('--well'), staff: v('--well'), now: '#1c2d26', line: '#466056', cream: v('--cream'), soft: v('--soft'), pilot: v('--pilot'), good: v('--good'), warn: v('--warn'),
    bad: v('--bad'), unsure: v('--unsure'), strings: [0, 1, 2, 3, 4, 5].map((i) => v(`--s${i}`)), display: v('--display'), body: v('--body'),
  };
}

const PLAYHEAD = 0.3;

/** Pixels per second of written music, so that neighbouring numbers never touch. */
export function scaleFor(player: TabSource, digit: number, width: number): number {
  const starts = [...new Set(player.line.notes.map((n) => Math.round(n.time * 1000)))].sort((a, b) => a - b);
  const gaps = starts.slice(1).map((t, i) => (t - starts[i]) / 1000).filter((g) => g > 0.02).sort((a, b) => a - b);
  const tight = gaps.length ? gaps[Math.floor(gaps.length * 0.06)] : 0.5;
  const bar = 240 / (player.bpm ?? player.chart.bpm);
  // About three bars on screen when the music is sparse; more room when it's dense.
  return Math.max((width * 0.36) / bar, (digit * 2.3) / tight);
}

export function drawTab(g: CanvasRenderingContext2D, w: number, h: number, dpr: number, player: TabSource, look: Look, now: number): void {
  const { line, chart, marks } = player;
  const pos = player.position;
  const strip = player.bare ? 0 : 2.6;
  const u = Math.min(h / (18.4 + strip), w / 46);
  const gap = u * 2.05;
  const digit = u * 1.72;
  // Room to spare goes above and below the staff.
  const top = u * (3 + strip) + (h - u * (18.4 + strip)) * 0.42;
  const bottom = top + gap * 5;
  const y = (s: number): number => top + (5 - s) * gap;
  const pps = scaleFor(player, digit * 0.62, w);
  const head = w * PLAYHEAD;
  const x = (t: number): number => head + (t - pos) * pps;
  const from = pos - head / pps - 1;
  const to = pos + (w - head) / pps + 0.5;
  const text = (s: string, px: number, py: number, size: number, color: string, opts: { align?: CanvasTextAlign; font?: string; weight?: number } = {}): void => {
    g.font = `${opts.weight ?? 700} ${size}px ${opts.font ?? look.display}`;
    g.textAlign = opts.align ?? 'left';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(s, px, py);
  };

  g.fillStyle = look.bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = look.staff;
  g.fillRect(0, u * strip, w, h - u * strip);

  const barAt = Math.max(0, line.bars.findIndex((_, i) => pos < (line.bars[i + 1] ?? Infinity) - 1e-3));
  const bar = Math.min(chart.bars.length - 1, barAt);
  // As in print, the bar line stands a little before the first note of the bar.
  const sizes = new Map<number, number>();
  for (const n of line.notes) sizes.set(Math.round(n.time * 1000), (sizes.get(Math.round(n.time * 1000)) ?? 0) + 1);
  const barX = (i: number): number => x(line.bars[i]) - (i === 0 ? 1.2 : (sizes.get(Math.round(line.bars[i] * 1000)) ?? 0) > 3 ? 2.25 : 1.45) * u;
  const bx0 = barX(bar);
  const bx1 = barX(bar + 1);
  g.fillStyle = look.now;
  g.beginPath();
  g.roundRect(bx0, top - u * 2.8, bx1 - bx0, bottom + gap * 0.6 - top + u * 2.8, u * 0.5);
  g.fill();

  // What is outside the practised part stays readable but steps back.
  const section = player.state.section;

  g.lineWidth = Math.max(1, u * 0.09);
  g.strokeStyle = look.line;
  g.beginPath();
  for (let s = 0; s < 6; s++) {
    g.moveTo(Math.max(0, barX(0)), y(s));
    g.lineTo(Math.min(w, x(line.seconds)), y(s));
  }
  g.stroke();

  // Bars, chords, sections, beats.
  chart.bars.forEach((b, i) => {
    const t = line.bars[i];
    if (line.bars[i + 1] < from || t > to) return;
    const bx = barX(i);
    g.strokeStyle = look.soft;
    g.lineWidth = u * 0.12;
    g.beginPath();
    g.moveTo(bx, top);
    g.lineTo(bx, bottom);
    if (b.section && i > 0) {
      g.moveTo(bx - u * 0.45, top);
      g.lineTo(bx - u * 0.45, bottom);
    }
    g.stroke();
    text(String(i + 1), bx, top - u * 0.95, u * 0.95, look.soft, { align: 'center', font: look.body, weight: 600 });
    if (b.chord && b.chord !== chart.bars[i - 1]?.chord) text(b.chord, bx + u * 0.9, top - u * 1.75, u * 1.75, look.cream);
    if (b.section && i !== bar) text(b.section, bx + u * 0.9, top - u * 3.4 + u * 0.1, u * 0.95, look.warn, { font: look.body, weight: 600 });
  });
  for (const b of line.beats) {
    if (b.time < from || b.time > to) continue;
    const bx = x(b.time);
    g.strokeStyle = look.line;
    g.lineWidth = u * 0.1;
    g.beginPath();
    g.moveTo(bx, bottom + u * 0.55);
    g.lineTo(bx, bottom + (b.first ? u * 1.2 : u * 0.9));
    g.stroke();
  }
  const endX = x(line.seconds);
  if (endX < w) {
    g.fillStyle = look.soft;
    g.fillRect(endX - u * 0.35, top, u * 0.35, bottom - top);
    g.fillRect(endX - u * 0.75, top, u * 0.12, bottom - top);
  }

  // Playhead behind the numbers.
  g.strokeStyle = look.pilot;
  g.lineWidth = u * 0.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(head, top - u * 0.7);
  g.lineTo(head, bottom + u * 1.2);
  g.stroke();
  g.lineCap = 'butt';

  const visible = line.notes.filter((n) => n.time + n.duration > from && n.time < to);
  const lower = bottom + u * 2;
  let lastPalm: { x0: number; x1: number } | null = null;
  const palms: { x0: number; x1: number }[] = [];
  const groups = new Map<number, TimedNote[]>();
  for (const n of visible) {
    const key = Math.round(n.time * 1000);
    const list = groups.get(key);
    if (list) list.push(n);
    else groups.set(key, [n]);
  }

  for (const list of groups.values()) {
    const nx = x(list[0].time);
    const dim = !!section && (list[0].time < section.from - 1e-3 || list[0].time >= section.to - 1e-3);
    g.globalAlpha = dim ? 0.35 : 1;
    if (list.length > 3) strumArrow(g, nx - u * 1.35, y(list[0].string), y(list[list.length - 1].string), u, list[0].pick === 'up', look.soft);
    for (const n of list) {
      const ny = y(n.string);
      const mark = marks.get(n.id);
      const label = n.dead ? '✕' : String(n.fret);
      const half = digit * (label.length > 1 ? 0.62 : 0.42);
      // The line stops around the number, as in printed tab.
      g.fillStyle = nx >= bx0 && nx < bx1 ? look.now : look.staff;
      g.fillRect(nx - half, ny - digit * 0.42, half * 2, digit * 0.84);
      badge(g, nx, ny, half, digit, mark, look);
      const solid = mark && mark.verdict !== 'miss' && mark.verdict !== 'uncertain';
      text(label, nx, ny + digit * 0.05, digit, solid ? '#0b1510' : mark?.verdict === 'miss' ? look.bad : mark?.verdict === 'uncertain' ? look.unsure : look.cream, { align: 'center' });
      if (mark && list.length === 1) {
        const word = mark.verdict === 'wrong' && mark.midi !== null ? noteName(mark.midi) : { hit: '', early: 'early', late: 'late', wrong: 'wrong', miss: 'missed', uncertain: 'unsure' }[mark.verdict];
        if (word) text(word, nx, ny - digit * 0.92, u * 0.82, mark.verdict === 'uncertain' ? look.unsure : mark.verdict === 'miss' || mark.verdict === 'wrong' ? look.bad : look.warn, { align: 'center', font: look.body, weight: 600 });
      }
      technique(g, n, line.notes, x, y, u, digit, look, text);
      if (n.palmMute) {
        const end = nx + digit * 0.6;
        if (lastPalm && nx - lastPalm.x1 < pps * (60 / (player.bpm ?? chart.bpm)) * 1.1) lastPalm.x1 = Math.max(lastPalm.x1, end);
        else palms.push((lastPalm = { x0: nx, x1: end }));
      }
    }
    if (list.some((n) => !n.palmMute) && !list.some((n) => n.palmMute)) lastPalm = null;
    // Picking hand, below the staff: fingers or pick direction. A guide, never graded.
    const fingers = list.filter((n) => n.finger);
    if (fingers.length > 0) fingers.forEach((n, i) => text(n.finger!, nx, lower + i * u * 1.15, u * 1.25, look.soft, { align: 'center', font: look.body, weight: 600 }));
    else if (list.length <= 3 && list[0].pick && list[0].how === 'pluck') pickMark(g, nx, lower, u, list[0].pick, look.soft);
    g.globalAlpha = 1;
  }
  for (const p of palms) {
    const py = lower + u * 1.6;
    text('P.M.', p.x0 - digit * 0.4, py, u * 1.05, look.warn, { font: look.body, weight: 600 });
    const a = p.x0 + u * 2.1;
    if (p.x1 > a) {
      g.strokeStyle = look.warn;
      g.lineWidth = u * 0.12;
      g.setLineDash([u * 0.5, u * 0.4]);
      g.beginPath();
      g.moveTo(a, py);
      g.lineTo(p.x1, py);
      g.stroke();
      g.setLineDash([]);
    }
  }

  // The playhead lights up what it is passing, and the music fades in and out at the edges.
  const glow = g.createLinearGradient(head - u * 1.7, 0, head + u * 1.7, 0);
  glow.addColorStop(0, 'rgb(255 139 61 / 0)');
  glow.addColorStop(0.5, 'rgb(255 139 61 / 0.17)');
  glow.addColorStop(1, 'rgb(255 139 61 / 0)');
  g.fillStyle = glow;
  g.fillRect(head - u * 1.7, top - u * 0.7, u * 3.4, bottom - top + u * 1.9);
  const edge = Math.min(w * 0.07, u * 4);
  for (const [x0, x1] of [[0, edge], [w, w - edge]]) {
    const fade = g.createLinearGradient(x0, 0, x1, 0);
    fade.addColorStop(0, look.staff);
    fade.addColorStop(1, `${look.staff}00`);
    g.fillStyle = fade;
    g.fillRect(Math.min(x0, x1), 0, edge, h);
  }

  // Title strip.
  if (strip) {
    g.fillStyle = look.bg;
    g.fillRect(0, 0, w, u * 2.6);
    const name = [...chart.bars.slice(0, bar + 1)].reverse().find((b) => b.section)?.section ?? '';
    text(name, u * 1.1, u * 1.35, u * 1.75, look.cream);
    const lyric = chart.bars[bar].lyric;
    if (lyric) text(lyric, w - u * 1.1, u * 1.35, u * 1.65, look.cream, { align: 'right', font: look.body, weight: 600 });
  }

  const { count, last } = player.state;
  if (count !== null) {
    g.fillStyle = 'rgb(11 20 18 / 0.82)';
    g.beginPath();
    g.arc(head, (top + bottom) / 2, u * 4, 0, 7);
    g.fill();
    text(String(count), head, (top + bottom) / 2 + u * 0.3, u * 6, look.pilot, { align: 'center' });
  } else if (last && now - last.at < 0.7 && player.state.mode === 'perform') {
    const word = { hit: 'Hit', early: 'Early', late: 'Late', wrong: 'Wrong Note', miss: 'Missed', uncertain: 'Unsure' }[last.verdict];
    g.globalAlpha = 1 - Math.max(0, (now - last.at - 0.4) / 0.3);
    text(word, head, u * 1.35, u * 1.75, last.verdict === 'hit' ? look.good : last.verdict === 'uncertain' ? look.unsure : last.verdict === 'miss' || last.verdict === 'wrong' ? look.bad : look.warn, { align: 'center' });
    g.globalAlpha = 1;
  }
  void dpr;
}

/** Shape says as much as colour: disc = right, arrow = early or late, square = wrong, dashed ring = missed. */
function badge(g: CanvasRenderingContext2D, x: number, y: number, half: number, digit: number, mark: JudgedNote | undefined, look: Look): void {
  if (!mark) return;
  const r = Math.max(half, digit * 0.5) + digit * 0.1;
  const v = mark.verdict;
  g.beginPath();
  if (v === 'hit') g.arc(x, y, r, 0, 7);
  else if (v === 'wrong') g.rect(x - r, y - r * 0.9, r * 2, r * 1.8);
  else if (v === 'early' || v === 'late') {
    const d = v === 'early' ? -1 : 1;
    g.moveTo(x - d * r, y - r * 0.9);
    g.lineTo(x + d * r * 0.8, y - r * 0.9);
    g.lineTo(x + d * r * 1.7, y);
    g.lineTo(x + d * r * 0.8, y + r * 0.9);
    g.lineTo(x - d * r, y + r * 0.9);
    g.closePath();
  } else g.arc(x, y, r, 0, 7);
  if (v === 'miss' || v === 'uncertain') {
    g.strokeStyle = v === 'miss' ? look.bad : look.unsure;
    g.lineWidth = digit * 0.09;
    g.setLineDash(v === 'miss' ? [digit * 0.2, digit * 0.16] : []);
    g.stroke();
    g.setLineDash([]);
  } else {
    g.fillStyle = v === 'hit' ? look.good : v === 'wrong' ? look.bad : look.warn;
    g.fill();
  }
}

function strumArrow(g: CanvasRenderingContext2D, x: number, yLow: number, yHigh: number, u: number, up: boolean, color: string): void {
  // Low strings are at the bottom: a downstroke runs from the bottom line to the top one.
  const [a, b] = up ? [yHigh, yLow] : [yLow, yHigh];
  const dir = Math.sign(b - a);
  g.strokeStyle = color;
  g.lineWidth = u * 0.11;
  g.beginPath();
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = x + Math.sin(t * Math.PI * 7) * u * 0.2;
    const py = a - dir * u * 0.4 + (b - a) * t;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x - u * 0.36, b - dir * u * 0.4);
  g.lineTo(x + u * 0.36, b - dir * u * 0.4);
  g.lineTo(x, b + dir * u * 0.45);
  g.fill();
}

/** Printed signs for down (a bracket) and up (a V). */
function pickMark(g: CanvasRenderingContext2D, x: number, y: number, u: number, pick: 'down' | 'up', color: string): void {
  g.strokeStyle = color;
  g.lineWidth = u * 0.16;
  g.beginPath();
  if (pick === 'down') {
    g.moveTo(x - u * 0.42, y + u * 0.42);
    g.lineTo(x - u * 0.42, y - u * 0.36);
    g.lineTo(x + u * 0.42, y - u * 0.36);
    g.lineTo(x + u * 0.42, y + u * 0.42);
  } else {
    g.moveTo(x - u * 0.4, y - u * 0.42);
    g.lineTo(x, y + u * 0.42);
    g.lineTo(x + u * 0.4, y - u * 0.42);
  }
  g.stroke();
}

type Text = (s: string, x: number, y: number, size: number, color: string, opts?: { align?: CanvasTextAlign; font?: string; weight?: number }) => void;

function technique(
  g: CanvasRenderingContext2D, n: TimedNote, all: readonly TimedNote[], x: (t: number) => number, y: (s: number) => number, u: number, digit: number, look: Look, text: Text,
): void {
  const nx = x(n.time);
  const ny = y(n.string);
  g.strokeStyle = look.cream;
  g.lineWidth = u * 0.15;
  if (n.how !== 'pluck') {
    let from: TimedNote | undefined;
    for (let i = n.id - 1; i >= 0 && !from; i--) if (all[i].string === n.string && all[i].time < n.time) from = all[i];
    if (from) {
      const fx = x(from.time);
      if (n.how === 'slide') {
        const rise = n.fret > from.fret ? 1 : -1;
        g.beginPath();
        g.moveTo(fx + digit * 0.6, ny + rise * digit * 0.26);
        g.lineTo(nx - digit * 0.6, ny - rise * digit * 0.26);
        g.stroke();
      } else {
        const mid = (fx + nx) / 2;
        const lift = Math.min(u * 1.5, (nx - fx) * 0.3 + u * 0.4);
        g.beginPath();
        g.moveTo(fx, ny - digit * 0.52);
        g.quadraticCurveTo(mid, ny - digit * 0.52 - lift, nx, ny - digit * 0.52);
        g.stroke();
        text(n.how === 'hammer' ? 'H' : 'P', mid, ny - digit * 0.6 - lift * 0.5 - u * 0.65, u * 0.95, look.soft, { align: 'center', font: look.body, weight: 600 });
      }
    }
  }
  if (n.bend) {
    const ax = nx + digit * 1.5;
    const ay = ny - u * 1.9;
    g.beginPath();
    g.moveTo(nx + digit * 0.55, ny);
    g.quadraticCurveTo(ax, ny, ax, ay);
    g.stroke();
    g.fillStyle = look.cream;
    g.beginPath();
    g.moveTo(ax - u * 0.38, ay + u * 0.1);
    g.lineTo(ax + u * 0.38, ay + u * 0.1);
    g.lineTo(ax, ay - u * 0.6);
    g.fill();
    text(n.bend === 1 ? '½' : n.bend === 2 ? 'full' : n.bend === 3 ? '1½' : `${n.bend / 2}`, ax, ay - u * 1.15, u * 1.05, look.cream, { align: 'center', font: look.body, weight: 600 });
  }
  if (n.vibrato) {
    const a = nx + digit * (n.bend ? 2.1 : 0.7);
    const b = Math.max(a + u * 2, Math.min(x(n.time + n.duration) - digit * 0.7, a + u * 7));
    g.beginPath();
    for (let px = a; px <= b; px += u * 0.12) {
      const py = ny - digit * 0.55 + Math.sin(((px - a) / u) * 5.2) * u * 0.28;
      if (px === a) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  }
}
