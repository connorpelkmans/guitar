import { useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, audio, useApp, useInputStatus } from '../app/state';
import { FLAWS, sim, useSim, type FlawName } from '../app/sim';
import { CHORDS, CHORD_ORDER, STRINGS } from '../engine/music';
import { Button, Notice, useAudioEvents, useKeys } from './bits';
import { titleCase } from './title';
import { go } from './route';

type LevelWord = { text: string; tone: '' | 'warn' | 'bad' };

/** A string that vibrates with the input: level meter, clip light and "is it plugged in?" in one. */
function LevelString(): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const level = useRef({ rms: -90, clippedAt: -10, peak: -90, noteAt: -10 });
  const [word, setWord] = useState<LevelWord>({ text: '', tone: '' });
  const status = useInputStatus();

  useAudioEvents((e) => {
    const l = level.current;
    if (e.type === 'level') {
      l.rms = e.rmsDb;
      l.peak = Math.max(e.peakDb, l.peak - 0.6);
      if (e.clipped) l.clippedAt = e.time;
      const next: LevelWord =
        e.time - l.clippedAt < 2.5 ? { text: 'Too Loud: Turn Gain Down', tone: 'bad' }
        : e.time - l.noteAt < 2.5 && l.peak < -34 ? { text: 'Quiet: Turn Gain Up', tone: 'warn' }
        : e.time - l.noteAt < 2.5 ? { text: 'Good Level', tone: '' }
        : { text: 'Listening', tone: '' };
      setWord((w) => (w.text === next.text ? w : next));
    } else if (e.type === 'onset') l.noteAt = e.time;
  });

  useEffect(() => {
    let raf = 0;
    let shown = 0;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = getComputedStyle(canvas.current!);
    const colors = { still: css.getPropertyValue('--line'), '': css.getPropertyValue('--pilot'), warn: css.getPropertyValue('--warn'), bad: css.getPropertyValue('--bad') };
    const draw = (t: number): void => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      if (!c) return;
      const dpr = Math.min(2, devicePixelRatio);
      const w = Math.round(c.clientWidth * dpr);
      const h = Math.round(c.clientHeight * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const target = Math.max(0, Math.min(1, (level.current.rms + 58) / 50));
      shown += (target - shown) * (target > shown ? 0.6 : 0.12);
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, w, h);
      const wobble = calm ? 0 : Math.sin(t / 21);
      g.beginPath();
      for (let i = 0; i <= 72; i++) {
        const u = i / 72;
        g.lineTo(u * w, h / 2 + Math.sin(Math.PI * u) * wobble * shown * h * 0.42 * (0.75 + 0.25 * Math.sin(Math.PI * 3 * u + t / 90)));
      }
      const stroke = (color: string, width: number, alpha: number): void => {
        g.globalAlpha = alpha;
        g.strokeStyle = color;
        g.lineWidth = width * dpr;
        g.stroke();
      };
      stroke(colors.still, 1.5, 1);
      // A still string is grey; the harder you play, the more it lights up.
      const glow = Math.min(1, shown * 2.2);
      if (glow > 0.02) {
        stroke(colors[tone.current], 9, glow * 0.16);
        stroke(colors[tone.current], 2.6, glow);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const tone = useRef<LevelWord['tone']>('');
  tone.current = word.tone;
  return (
    <div className="meter" aria-label="Input Level">
      <span className={`word ${word.tone}`} role="status">{status.state === 'on' ? word.text : 'Not Listening'}</span>
      <canvas ref={canvas} />
    </div>
  );
}

function SimDock(): ReactNode {
  const s = useSim();
  const { settings } = useApp();
  const [free, setFree] = useState(false);
  const [fret, setFret] = useState(0);
  useKeys({ g: () => sim.play() });
  return (
    <div className="dock" aria-label="Simulated Guitar">
      <span className="tag">Simulated Guitar</span>
      <Button small onClick={() => sim.play()} disabled={!s.prompt} hotkey="G">Play What's Asked</Button>
      <label className="check">
        Muted String
        <select value={s.mute ?? ''} onChange={(e) => sim.setMute(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">None</option>
          {STRINGS.map((x) => <option key={x.index} value={x.index}>{titleCase(x.name)}</option>)}
        </select>
      </label>
      <label className="check">
        In Songs
        <select value={s.flaw} onChange={(e) => sim.setFlaw(e.target.value as FlawName)}>
          {Object.entries(FLAWS).map(([id, f]) => <option key={id} value={id}>{f.name}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={s.auto} onChange={(e) => sim.setAuto(e.target.checked)} />Auto-Play</label>
      <label className="check"><input type="checkbox" checked={settings.simAudible} onChange={(e) => void actions.updateSettings({ simAudible: e.target.checked })} />Hear It</label>
      <Button small kind="quiet" on={free} onClick={() => setFree(!free)}>Free Play</Button>
      {free && (
        <>
          <select aria-label="Fret" value={fret} onChange={(e) => setFret(Number(e.target.value))}>
            {Array.from({ length: 13 }, (_, i) => <option key={i} value={i}>Fret {i}</option>)}
          </select>
          {STRINGS.map((x) => <Button small key={x.index} onClick={() => sim.pluck(x.index, fret)}>{x.name}</Button>)}
          {CHORD_ORDER.map((id) => (
            <Button small key={id} onClick={() => { const old = sim.get().prompt; sim.ask({ kind: 'strum', frets: CHORDS[id].frets, name: id }); sim.play(); sim.ask(old); }}>{id}</Button>
          ))}
        </>
      )}
    </div>
  );
}

/** Things that stick to the bottom need to know how high the bar of the simulated guitar is. */
const useDockHeight = (shown: boolean): void => useEffect(() => {
  const dock = shown ? document.querySelector('.dock') : null;
  if (!dock) return;
  const watch = new ResizeObserver(() => document.documentElement.style.setProperty('--dock', `${dock.getBoundingClientRect().height}px`));
  watch.observe(dock);
  return () => watch.disconnect();
}, [shown]);

export function Shell(props: { children: ReactNode }): ReactNode {
  const status = useInputStatus();
  const app = useApp();
  useKeys({ escape: () => go('/') }, true);
  // A clicked button would show a focus ring at the next shortcut key. Tab still starts from where the click was.
  useEffect(() => {
    const drop = (e: MouseEvent): void => {
      const el = document.activeElement as HTMLElement | null;
      if (e.detail > 0 && el?.matches('button, input[type="checkbox"], input[type="radio"]')) el.blur();
    };
    addEventListener('click', drop);
    return () => removeEventListener('click', drop);
  }, []);
  const p = status.problem;
  useDockHeight(status.kind === 'sim' && status.state === 'on');
  return (
    <>
      <header className="top">
        <button className="brand" onClick={() => go('/')} title="Home (Esc)">FretCoach</button>
        <LevelString />
        <div className="source">
          {status.state === 'on' ? (
            <>
              <b title={status.label}>{status.label}</b>
              {status.kind === 'device' && <span>input {status.channel + 1}</span>}
              <Button small kind="quiet" onClick={() => go('/setup')}>Change</Button>
            </>
          ) : app.settings.input ? (
            <Button small onClick={() => void actions.startInput()}>{status.state === 'starting' ? 'Starting…' : 'Start Listening'}</Button>
          ) : (
            <Button small onClick={() => go('/setup')}>Connect Guitar</Button>
          )}
        </div>
      </header>
      {p && (
        <div style={{ padding: '0.8rem 1.8rem 0' }}>
          <Notice kind="bad">
            <b>
              {p.kind === 'denied' && 'Chrome Isn’t Allowed to Use Your Audio Input.'}
              {p.kind === 'no-device' && 'That Audio Input Can’t Be Found.'}
              {p.kind === 'in-use' && 'Another Program Is Holding on to Your Audio Interface.'}
              {p.kind === 'unplugged' && `${p.label || 'Your interface'} Was Unplugged.`}
              {p.kind === 'failed' && 'The Audio Input Didn’t Start.'}
            </b>{' '}
            {p.kind === 'denied' && 'Click the icon left of the address, allow the microphone, then try again. (Chrome calls every audio input a microphone.)'}
            {p.kind === 'no-device' && 'Check the cable, or pick another input in setup.'}
            {p.kind === 'in-use' && 'Close your recording software or its exclusive mode, then try again.'}
            {p.kind === 'unplugged' && 'Plug it back in and I’ll carry on by myself.'}
            {p.kind === 'failed' && p.message}
            <div className="row tight" style={{ marginTop: '0.6rem' }}>
              <Button small onClick={() => void actions.startInput()}>Try Again</Button>
              <Button small kind="quiet" onClick={() => go('/setup')}>Input Setup</Button>
            </div>
          </Notice>
        </div>
      )}
      {props.children}
      {status.kind === 'sim' && status.state === 'on' && <SimDock />}
    </>
  );
}

/** Browsers only allow sound after a click or key press, so the first one starts listening. */
export function useAutoStart(): void {
  const { loaded, settings } = useApp();
  useEffect(() => {
    if (!loaded || !settings.input || audio.status.state !== 'off') return;
    const begin = (): void => {
      removeEventListener('pointerdown', begin);
      removeEventListener('keydown', begin);
      if (audio.status.state === 'off') void actions.startInput();
    };
    addEventListener('pointerdown', begin);
    addEventListener('keydown', begin);
    return () => {
      removeEventListener('pointerdown', begin);
      removeEventListener('keydown', begin);
    };
  }, [loaded, settings.input]);
}
