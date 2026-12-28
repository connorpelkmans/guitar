import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Player } from '../../app/player';
import { audio } from '../../app/state';
import { shapeFor } from '../../engine/shapes';
import { drawHighway } from './highway';
import { MiniChord } from './MiniChord';
import { drawTab, readLook, type Look } from './tab';

/** The chord box only helps when the left hand really holds those chords; in a tune they are for the band. */
function usesShapes(player: Player): boolean {
  let inside = 0;
  let all = 0;
  let chord: string | undefined;
  let at = -1;
  for (const n of player.line.notes) {
    for (; at < n.bar; at++) chord = player.chart.bars[at + 1].chord ?? chord;
    const shape = chord ? shapeFor(chord) : null;
    if (!shape || n.palmMute) continue;
    all++;
    if (shape.frets[n.string] === n.fret) inside++;
  }
  const together = new Set(player.line.notes.map((n) => Math.round(n.time * 1000))).size < player.line.notes.length * 0.9;
  return all > 0 && inside / all > 0.62 && (together || player.chart.path === 'fingerstyle');
}

export type View = 'tab' | 'highway';

/** The moving picture: tab staff or highway, chord box, progress line. */
export function Stage(props: { player: Player; view: View; onSeek?: (bar: number) => void }): ReactNode {
  const { player, view } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef<HTMLElement>(null);
  const [chord, setChord] = useState<string | null>(null);
  const [hasChords] = useState(() => usesShapes(player));

  useEffect(() => {
    let raf = 0;
    let look: Look | null = null;
    let shown: string | null | undefined;
    const draw = (): void => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      if (!c) return;
      look ??= readLook(c);
      const dpr = Math.min(2, devicePixelRatio);
      const w = Math.round(c.clientWidth * dpr);
      const h = Math.round(c.clientHeight * dpr);
      if (w === 0 || h === 0) return;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const g = c.getContext('2d')!;
      if (view === 'tab') drawTab(g, w, h, dpr, player, look, audio.time);
      else drawHighway(g, w, h, player, look, audio.time);
      const pos = Math.max(0, player.position);
      if (done.current) done.current.style.transform = `scaleX(${Math.min(1, pos / player.line.seconds)})`;
      // The chord box looks a moment ahead, so there is time to move.
      const ahead = pos + (0.35 * player.state.speed) / 100;
      const bar = player.line.bars.filter((b) => b <= ahead + 1e-3).length - 1;
      const name = player.chart.bars.slice(0, Math.min(player.chart.bars.length, bar + 1)).reverse().find((b) => b.chord)?.chord ?? null;
      if (name !== shown) {
        shown = name;
        setChord(name);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [player, view]);

  const s = player.state.section;
  const total = player.line.seconds;
  return (
    <div className={`playarea ${hasChords ? '' : 'solo'}`}>
      <div className="stage" data-view={view}>
        <canvas ref={canvas} role="img" aria-label={view === 'tab' ? 'Scrolling Tab' : 'Note Highway'} />
      </div>
      {hasChords && chord && <MiniChord name={chord} shape={shapeFor(chord)} />}
      <div className="progress" aria-hidden>
        <i ref={done as React.RefObject<HTMLElement>} />
        {s && <b style={{ left: `${(100 * s.from) / total}%`, width: `${(100 * (s.to - s.from)) / total}%` }} />}
        {player.chart.bars.map((b, i) => (b.section && i > 0 ? <u key={i} style={{ left: `${(100 * player.line.bars[i]) / total}%` }} /> : null))}
      </div>
    </div>
  );
}
