import { memo, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import type { Spot } from '../../tabs/edit';
import type { TimedBar } from '../../tabs/rhythm';
import type { SheetBar, SheetNote } from '../../tabs/sheet';

export interface CardProps {
  n: number;
  bar: SheetBar;
  timed: TimedBar;
  beats: number;
  /** Strings on the sheet. */
  lines: number;
  /** Rhythm that was mostly guesswork. */
  loose: boolean;
  text?: readonly string[];
  page?: HTMLCanvasElement;
  selected: Spot | null;
  playing: boolean;
  onSelect: (spot: Spot) => void;
  onAdd: (line: number, at: number) => void;
}

/** One bar: how it looks on the sheet, and under it what I read. */
export const BarCard = memo(function BarCard(props: CardProps): ReactNode {
  const { bar, timed } = props;
  const open = timed.moments.some((m) => m.notes.some((n) => n.doubt));
  return (
    <section className={`barcard ${props.playing ? 'playing' : ''}`} id={`bar-${props.n}`} aria-label={`Bar ${props.n + 1}`}>
      <header>
        <b>Bar {props.n + 1}</b>
        {bar.section && <span className="soft">{bar.section}</span>}
        <span className="grow" />
        {bar.repeatStart && <span className="badge">Repeat From Here</span>}
        {bar.repeatEnd && <span className="badge">Play {bar.repeatEnd} Times</span>}
        {open ? <span className="badge warn">? Check</span> : props.loose && <span className="badge warn">? Rhythm</span>}
      </header>
      {props.page && bar.box ? <Crop page={props.page} bar={bar} /> : props.text && bar.row !== undefined ? <Snippet text={props.text} bar={bar} lines={props.lines} /> : null}
      <ReadBar {...props} />
    </section>
  );
});

/** The piece of the picture this bar was read from. */
export function Crop(props: { page: HTMLCanvasElement; bar: SheetBar }): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null);
  const { page, bar } = props;
  useLayoutEffect(() => {
    const c = ref.current!;
    const b = bar.box!;
    const gap = b.h / 7;
    const side = gap * 0.6;
    // Ordinary notes can stand far above and below their lines.
    const tops = bar.notes.map((n) => (n.box ? n.box.y - gap : b.y));
    const ends = bar.notes.map((n) => (n.box ? n.box.y + n.box.h + gap : b.y));
    const x = b.x - side;
    const y = Math.min(b.y - gap * 0.8, ...tops);
    const w = b.w + side * 2;
    const h = Math.max(b.y + b.h + gap * 0.8, ...ends) - y;
    // Large enough to be sharp, small enough for a hundred bars.
    const zoom = Math.min(2, Math.max(0.5, 900 / w));
    c.width = Math.round(w * zoom);
    c.height = Math.round(h * zoom);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(page, x, y, w, h, 0, 0, c.width, c.height);
    g.lineWidth = Math.max(2, zoom * 2.4);
    g.strokeStyle = '#d14900';
    for (const n of bar.notes) if (n.doubt && n.box) g.strokeRect((n.box.x - x) * zoom - 2, (n.box.y - y) * zoom - 2, n.box.w * zoom + 4, n.box.h * zoom + 4);
  }, [page, bar]);
  return <canvas ref={ref} className="crop" role="img" aria-label="This Bar on Your Sheet" />;
}

/** The characters this bar was read from. */
function Snippet(props: { text: readonly string[]; bar: SheetBar; lines: number }): ReactNode {
  const { text, bar } = props;
  const from = Math.max(0, Math.floor(bar.x0) - 1);
  const to = Math.ceil(bar.x1) + 1;
  const rows = Array.from({ length: props.lines }, (_, k) => (text[bar.row! + k] ?? '').padEnd(to).slice(from, to));
  const doubtful = new Set(bar.notes.filter((n) => n.doubt && n.row !== undefined).map((n) => `${n.row! - bar.row!}/${n.x - from}`));
  return (
    <pre className="snippet" aria-label="This Bar in Your Text">
      {rows.map((r, k) => <div key={k}>{[...doubtful].some((d) => d.startsWith(`${k}/`)) ? [...r].map((c, i) => (doubtful.has(`${k}/${i}`) ? <mark key={i}>{c}</mark> : c)) : r}</div>)}
    </pre>
  );
}

const W = 400;
const LEFT = 16;
const TOP = 26;
const GAP = 21;

export const xOf = (at: number, beats: number): number => LEFT + 10 + (at / beats) * (W - LEFT * 2 - 8);

const markOf = (n: SheetNote): string => [n.hammer && 'h', n.pull && 'p', n.slide && 'sl.', n.bend && (n.bend === 1 ? '½' : n.bend === 2 ? 'full' : `${n.bend / 2}`), n.vibrato && '~', n.palmMute && 'P.M.'].filter(Boolean).join(' ');

/** What was read, spaced by time: beat one on the left, the bar line on the right. */
function ReadBar(props: CardProps): ReactNode {
  const { timed, beats, lines, selected, n: bar } = props;
  const height = TOP + GAP * (lines - 1) + 22;
  const y = (line: number): number => TOP + (line - 1) * GAP;
  const click = (e: MouseEvent<SVGSVGElement>): void => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * height;
    const line = Math.round((py - TOP) / GAP) + 1;
    const at = ((px - LEFT - 10) / (W - LEFT * 2 - 8)) * beats;
    if (line >= 1 && line <= lines && at > -0.2 && at < beats) props.onAdd(line, Math.max(0, at));
  };
  return (
    <svg className="readbar" viewBox={`0 0 ${W} ${height}`} onClick={click}>
      {Array.from({ length: Math.ceil(beats) }, (_, i) => (
        <g key={i}>
          <line x1={xOf(i, beats)} x2={xOf(i, beats)} y1={y(1) - 6} y2={y(lines) + 6} className="beat" />
          <text x={xOf(i, beats)} y={y(lines) + 20} className="count">{i + 1}</text>
        </g>
      ))}
      {Array.from({ length: lines }, (_, i) => i + 1).map((l) => <line key={l} x1={LEFT - 8} x2={W - LEFT + 8} y1={y(l)} y2={y(l)} className="string" />)}
      <line x1={LEFT - 8} x2={LEFT - 8} y1={y(1)} y2={y(lines)} className="edge" />
      <line x1={W - LEFT + 8} x2={W - LEFT + 8} y1={y(1)} y2={y(lines)} className="edge" />
      {timed.moments.map((m, i) => m.notes.map((n) => {
        const on = selected?.bar === bar && selected.moment === i && selected.line === n.line;
        const label = n.dead ? '×' : String(n.fret);
        const w = label.length > 1 ? 25 : 18;
        const x = xOf(m.at, beats);
        const mark = markOf(n);
        return (
          <g
            key={`${i}-${n.line}`} role="button" tabIndex={-1} aria-label={`String ${n.line}, ${n.dead ? 'Dead' : `Fret ${n.fret}`}${n.doubt ? ', Check This' : ''}`}
            className={`note ${on ? 'on' : ''} ${n.doubt ? 'doubt' : ''}`}
            onClick={(e) => { e.stopPropagation(); props.onSelect({ bar, moment: i, line: n.line }); }}
          >
            <rect x={x - w / 2} y={y(n.line) - 10.5} width={w} height={21} rx={6} />
            <text x={x} y={y(n.line) + 6}>{label}</text>
            {n.doubt && <text x={x + w / 2 + 1} y={y(n.line) - 4} className="q">?</text>}
            {mark && <text x={x + w / 2 + 1} y={y(n.line) - (n.doubt ? -9 : 3)} className="how">{mark}</text>}
          </g>
        );
      }))}
      {timed.moments.length === 0 && <text x={W / 2} y={y((lines + 1) / 2) + 5} className="rest">Rest</text>}
    </svg>
  );
}

