/** Six-lane note highway. Notes come towards the strike line; low E is on the left, as on a chord diagram. */
import type { Player } from '../../app/player';
import { STRINGS, pitchClassName } from '../../engine/music';
import type { Look } from './tab';

const AHEAD = 3.2;

export function drawHighway(g: CanvasRenderingContext2D, w: number, h: number, player: Player, look: Look, now: number): void {
  const { line, chart, marks } = player;
  const rate = player.state.speed / 100;
  const pos = player.position;
  const strike = h * 0.83;
  const horizon = h * 0.07;
  const near = Math.min(w * 0.7, h * 1.35);
  const far = near * 0.42;
  const cx = w / 2;
  // Gentle perspective: far notes bunch up a little, but numbers stay readable.
  const depth = (t: number): number => (t - pos) / rate / AHEAD;
  const yAt = (d: number): number => (d <= 0 ? strike - d * h * 0.75 : strike - (strike - horizon) * (1 - Math.pow(1 - Math.min(1, d), 1.45)));
  const widthAt = (y: number): number => far + ((near - far) * (y - horizon)) / (strike - horizon);
  const xAt = (lane: number, y: number): number => cx + ((lane + 0.5) / 6 - 0.5) * widthAt(y);
  const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center', font = look.display): void => {
    g.font = `700 ${size}px ${font}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(s, x, y);
  };

  g.fillStyle = look.bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = look.now;
  g.beginPath();
  g.moveTo(cx - far / 2, horizon);
  g.lineTo(cx + far / 2, horizon);
  g.lineTo(cx + widthAt(h) / 2, h);
  g.lineTo(cx - widthAt(h) / 2, h);
  g.fill();

  for (const b of line.beats) {
    const d = depth(b.time);
    if (d < -0.2 || d > 1) continue;
    const y = yAt(d);
    if (y > h * 0.895) continue;
    const half = widthAt(y) / 2;
    g.strokeStyle = b.first ? look.soft : look.line;
    g.globalAlpha = b.first ? 0.9 : 0.5;
    g.lineWidth = b.first ? 3 : 1.5;
    g.beginPath();
    g.moveTo(cx - half, y);
    g.lineTo(cx + half, y);
    g.stroke();
    if (b.first) {
      const bar = chart.bars[b.bar];
      text(String(b.bar + 1), cx - half - h * 0.035, y, h * 0.028, look.soft, 'right', look.body);
      if (bar.chord && bar.chord !== chart.bars[b.bar - 1]?.chord) text(bar.chord, cx + half + h * 0.035, y, h * 0.06, look.cream, 'left');
      if (bar.section) text(bar.section, cx - half - h * 0.08, y, h * 0.034, look.warn, 'right');
    }
    g.globalAlpha = 1;
  }
  for (let s = 0; s < 6; s++) {
    g.strokeStyle = look.strings[s];
    g.globalAlpha = 0.65;
    g.lineWidth = 6 - s * 0.75;
    g.beginPath();
    g.moveTo(xAt(s, horizon), horizon);
    g.lineTo(xAt(s, h), h);
    g.stroke();
    g.globalAlpha = 1;
  }

  // Strike line with the string names.
  const light = g.createLinearGradient(0, strike - h * 0.07, 0, strike + h * 0.05);
  light.addColorStop(0, 'rgb(255 139 61 / 0)');
  light.addColorStop(0.58, 'rgb(255 139 61 / 0.2)');
  light.addColorStop(1, 'rgb(255 139 61 / 0)');
  g.fillStyle = light;
  g.fillRect(cx - widthAt(strike) / 2, strike - h * 0.07, widthAt(strike), h * 0.12);
  g.fillStyle = look.pilot;
  g.fillRect(cx - widthAt(strike) / 2 - 8, strike - 2.5, widthAt(strike) + 16, 5);
  for (let s = 0; s < 6; s++) {
    const y = h * 0.945;
    g.fillStyle = look.now;
    g.beginPath();
    g.arc(xAt(s, y), y, h * 0.036, 0, 7);
    g.fill();
    text(line.open[s] === STRINGS[s].midi ? STRINGS[s].letter : pitchClassName(line.open[s]).replace('#', '♯'), xAt(s, y), y + 2, h * 0.05, look.strings[s]);
  }

  const visible = line.notes.filter((n) => depth(n.time) < 1 && depth(n.time + n.duration) > -0.16).reverse();
  const place = (n: (typeof visible)[number]) => {
    const d = depth(n.time);
    const mark = marks.get(n.id);
    const good = !!mark && (mark.verdict === 'hit' || mark.verdict === 'early' || mark.verdict === 'late');
    // A note being held rests on the line while its tail runs through.
    const held = good && d < 0;
    const y = yAt(held ? 0 : d);
    const color = mark?.verdict === 'miss' || mark?.verdict === 'wrong' ? '#5a3f3c' : mark?.verdict === 'uncertain' ? '#3d3b5c' : look.strings[n.string];
    return { d, mark, good, held, y, x: xAt(n.string, y), color, size: (near / 6) * 0.42 * (widthAt(y) / near) };
  };
  // Tails first, so they never cover a number.
  for (const n of visible) {
    if (n.duration < 0.3 || n.palmMute || n.dead) continue;
    const p = place(n);
    const end = depth(n.time + n.duration * 0.94);
    if (p.held && end < 0) continue;
    const y1 = yAt(Math.min(1, end));
    g.strokeStyle = p.color;
    g.globalAlpha = 0.45;
    g.lineWidth = p.size * 0.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(xAt(n.string, y1), y1);
    g.stroke();
    g.globalAlpha = 1;
  }
  // Notes already played go underneath: the number that matters is the next one.
  for (const n of [...visible.filter((v) => depth(v.time) < 0), ...visible.filter((v) => depth(v.time) >= 0)]) {
    const { d, mark, good, held, y, x, color, size } = place(n);
    if (held && depth(n.time + Math.max(0.12, n.duration * 0.7)) < 0) continue;
    const tall = size * 0.72;
    g.fillStyle = color;
    g.beginPath();
    if (n.how === 'pluck') g.roundRect(x - size, y - tall, size * 2, tall * 2, size * 0.35);
    else {
      // Not picked: a smaller, pointed shape.
      g.moveTo(x, y - tall * 1.15);
      g.lineTo(x + size * 0.95, y);
      g.lineTo(x, y + tall * 1.15);
      g.lineTo(x - size * 0.95, y);
    }
    g.fill();
    if (held) {
      g.strokeStyle = look.cream;
      g.lineWidth = size * 0.14;
      g.stroke();
    }
    if (n.palmMute || n.dead) {
      g.strokeStyle = look.bg;
      g.lineWidth = size * 0.16;
      g.beginPath();
      g.moveTo(x - size * 0.95, y + tall * 0.72);
      g.lineTo(x + size * 0.95, y + tall * 0.72);
      g.stroke();
    }
    text(n.dead ? '✕' : String(n.fret), x, y + tall * 0.06, tall * 1.55, !mark || good ? '#0b1510' : look.cream);
    const tag = [n.how === 'hammer' ? 'H' : n.how === 'pull' ? 'P' : n.how === 'slide' ? '/' : '', n.bend ? (n.bend === 2 ? '↑full' : n.bend === 1 ? '↑½' : `↑${n.bend / 2}`) : '', n.vibrato ? '~' : '', n.palmMute ? 'PM' : '', n.finger ?? '']
      .filter(Boolean).join(' ');
    if (tag) text(tag, x + size * 1.2, y - tall * 0.7, tall * 0.85, look.cream, 'left', look.body);
    if (mark && !good && d > -0.16) text(mark.verdict === 'uncertain' ? '?' : mark.verdict === 'wrong' ? '✕' : '–', x, y - tall * 1.9, tall * 1.6, mark.verdict === 'uncertain' ? look.unsure : look.bad);
  }

  // Notes come out of the dark.
  const fog = g.createLinearGradient(0, horizon - 2, 0, horizon + h * 0.2);
  fog.addColorStop(0, look.bg);
  fog.addColorStop(1, `${look.bg}00`);
  g.fillStyle = fog;
  g.fillRect(cx - near, 0, near * 2, horizon + h * 0.2);

  const { count, last } = player.state;
  if (count !== null) text(String(count), cx, h * 0.45, h * 0.32, look.pilot);
  else if (last && now - last.at < 0.6 && player.state.mode === 'perform') {
    const word = { hit: 'Hit', early: 'Early', late: 'Late', wrong: 'Wrong Note', miss: 'Missed', uncertain: 'Unsure' }[last.verdict];
    text(word, cx + near / 2 + h * 0.05, strike, h * 0.075, last.verdict === 'hit' ? look.good : last.verdict === 'uncertain' ? look.unsure : last.verdict === 'miss' || last.verdict === 'wrong' ? look.bad : look.warn, 'left');
  }
}
