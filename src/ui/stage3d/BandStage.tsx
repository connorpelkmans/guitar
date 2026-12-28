/** The band above the tab. Loads its 3D code only when it is needed, and steps aside when the computer can't keep up. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Player } from '../../app/player';
import { getRig } from '../../app/rig';
import { useApp } from '../../app/state';
import { mood } from './perform/plan';
import { Governor, isSoftware, LEVELS } from './quality';
import './stage.css';

type State = 'loading' | 'on' | 'slow' | 'none' | 'failed';

const NOTES: Record<Exclude<State, 'loading' | 'on'>, string> = {
  slow: 'The stage is hidden: drawing it takes too long on this computer. The tab always comes first.',
  none: 'The stage is hidden: this browser has no graphics card to draw it with. In Chrome’s settings, turn on graphics acceleration.',
  failed: 'The stage could not be loaded. Everything else works as usual.',
};

/** Found out once per visit. */
let chip: string | null | undefined;
let tooSlow = false;
export const tryAgain = (): void => void (tooSlow = false);

/** For tests and screenshots on machines without a graphics card: draws anyway, at this many frames a second. */
const forced = (): number => Number(localStorage.getItem('fretcoach-stage-force') ?? 0);

/** Where the music starts after a count-in: the bar line that many beats ahead. */
function startOf(player: Player): number {
  const { beats, bars } = player.line;
  const beat = beats.length > 1 ? beats[1].time - beats[0].time : 0.5;
  const about = player.position + (player.state.count ?? 0) * beat;
  return bars.reduce((best, b) => (Math.abs(b - about) < Math.abs(best - about) ? b : best), bars[0] ?? 0);
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function BandStage(props: { player: Player }): ReactNode {
  const { player } = props;
  const box = useRef<HTMLDivElement>(null);
  const { stage } = useApp().settings;
  const [state, setState] = useState<State>('loading');

  useEffect(() => {
    let live = true;
    let raf = 0;
    let end = (): void => {};
    // Its own canvas each time: a canvas that lost its picture can't be used again.
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    box.current?.append(canvas);
    const stop = (why: State): void => {
      if (!live) return;
      setState(why);
      cancelAnimationFrame(raf);
      end();
    };

    const open = async (): Promise<void> => {
      if (tooSlow) return stop('slow');
      const [{ StageScene }, { yourGear }] = await Promise.all([import('./scene'), import('./venue/yours')]);
      chip ??= StageScene.chip(document.createElement('canvas'));
      if (!live) return;
      const force = forced();
      const soft = chip !== null && isSoftware(chip);
      if (chip === null || (soft && !force)) return stop('none');
      // Building takes a moment. It happens in pieces, and never while music is playing.
      const calm = async (): Promise<void> => {
        await pause(0);
        while (live && player.running) await pause(150);
      };
      const still = stage.still || matchMedia('(prefers-reduced-motion: reduce)').matches;
      const scene = await StageScene.create(canvas, { chart: player.chart, line: player.line, events: player.events, guitar: stage.guitar, you: stage.you, still, ...yourGear(getRig().rig) }, calm);
      if (!live) return scene.dispose();
      let over = false;
      end = () => {
        over = true;
        unsubscribe();
        scene.dispose();
      };
      canvas.addEventListener('webglcontextlost', () => !over && stop('failed'));

      const governor = new Governor(soft ? LEVELS.length - 1 : 0);
      scene.setQuality(governor.level);
      let feeling = 0.5;
      let start = 0;
      let cheerUntil = 0;
      let before = player.state.phase;
      const listen = (): void => {
        const s = player.state;
        const heard = [...player.marks.values()].filter((m) => m.verdict !== 'uncertain').slice(-12).map((m) => m.verdict === 'hit' || m.verdict === 'early' || m.verdict === 'late');
        feeling = s.mode === 'perform' ? mood(heard, s.streak) : 0.6;
        if (s.phase !== before) {
          if (s.phase === 'count') start = startOf(player);
          if (s.phase === 'done' && feeling > 0.65) cheerUntil = performance.now() + 3500;
          before = s.phase;
        }
      };
      const unsubscribe = player.subscribe(listen);

      let last = 0;
      let drawn = 0;
      const draw = (now: number): void => {
        raf = requestAnimationFrame(draw);
        const gap = now - last;
        if (gap < 1000 / (force || LEVELS[governor.level].fps) - 4) return;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (w === 0 || h === 0) return;
        last = now;
        const t0 = performance.now();
        const s = player.state;
        scene.update({ position: player.position, running: player.running, counting: s.phase === 'count', start, mood: feeling, cheering: now < cheerUntil }, now / 1000, Math.min(0.1, gap / 1000));
        scene.render(w, h, devicePixelRatio);
        canvas.dataset.frames = String(++drawn);
        if (drawn === 1) setState('on');
        if (force) return;
        const verdict = governor.frame(gap, performance.now() - t0);
        if (verdict === 'lower') scene.setQuality(governor.level);
        else if (verdict === 'hide') {
          tooSlow = true;
          stop('slow');
        }
      };
      raf = requestAnimationFrame(draw);
    };

    setState('loading');
    open().catch((e: unknown) => {
      console.warn('Stage:', e);
      stop('failed');
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      end();
      canvas.remove();
    };
  }, [player, stage.still, stage.you, stage.guitar]);

  const hidden = state !== 'loading' && state !== 'on';
  return (
    <>
      {hidden && <p className="bandnote soft small" role="status">{NOTES[state]}</p>}
      <div ref={box} className={`bandstage ${state}`} hidden={hidden} data-testid="band-stage" data-state={state} role="img" aria-label="Your Band on Stage">
        {state === 'loading' && <span className="soft">The band is setting up…</span>}
      </div>
    </>
  );
}
