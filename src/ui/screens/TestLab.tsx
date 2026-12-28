import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lab, listen, record, type Recorded, type TakeNote } from '../../app/lab';
import { sim } from '../../app/sim';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import { COUNT_IN, LAB_GROUPS, LAB_PROMPTS, timingOf, type LabPrompt } from '../../coach/testlab';
import { timeline } from '../../engine/chart';
import { CHORDS } from '../../engine/music';
import type { TakeScore, Verdict } from '../../engine/score';
import { Button, ChordDiagram, Notice, useKeys } from '../bits';
import { drawTab, readLook, type Look, type TabSource } from '../play/tab';
import { go } from '../route';
import { headline, titleCase } from '../title';

type Phase = 'ready' | 'recording' | 'check' | 'kept';
const MARKS: Record<Verdict, string> = { correct: '✓', wrong: '✕', missed: '✕', uncertain: '?' };

/** Asks for specific things, records them, and hands them over as labelled files for tuning the detector. */
export function TestLab(): ReactNode {
  const app = useApp();
  const status = useInputStatus();
  const [all, setAll] = useState(false);
  const [id, setId] = useState(LAB_PROMPTS[0].id);
  const [phase, setPhase] = useState<Phase>('ready');
  const [zero, setZero] = useState<number | null>(null);
  const [takes, setTakes] = useState<TakeNote[]>([]);
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const [score, setScore] = useState<TakeScore | null>(null);
  const [error, setError] = useState('');
  const [clearing, setClearing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const quiet = useRef<(() => void) | null>(null);

  const source = status.kind === 'sim' ? 'simulated' : 'real';
  const list = useMemo(() => LAB_PROMPTS.filter((p) => all || p.first), [all]);
  const prompt = LAB_PROMPTS.find((p) => p.id === id)!;
  const count = (p: LabPrompt): number => takes.filter((t) => t.prompt === p.id && t.source === source).length;
  const finished = list.filter((p) => count(p) >= p.takes).length;

  useEffect(() => void lab.list().then(setTakes), []);
  const cancel = (): void => {
    stop.current?.abort();
    stop.current = null;
    quiet.current?.();
    quiet.current = null;
    sim.ask(null);
  };
  useEffect(() => cancel, []);

  const choose = (next: string): void => {
    cancel();
    setId(next);
    setPhase('ready');
    setRecorded(null);
    setScore(null);
    setError('');
  };
  const start = (): void => {
    cancel();
    setError('');
    setRecorded(null);
    setScore(null);
    const c = new AbortController();
    stop.current = c;
    setPhase('recording');
    const r = record(prompt, c.signal);
    setZero(r.zero);
    r.done.then((got) => {
      if (c.signal.aborted) return;
      sim.ask(null);
      if (got.problem) {
        setError(got.problem);
        setPhase('ready');
        return;
      }
      setRecorded(got);
      setPhase('check');
    }).catch((e: Error) => {
      if (e.name === 'AbortError') return;
      setError(e.message);
      setPhase('ready');
    });
  };
  const keep = async (): Promise<void> => {
    if (!recorded) return;
    quiet.current?.();
    try {
      const r = await lab.keep(recorded, prompt.id);
      setTakes(r.takes);
      setScore(r.score);
      setPhase('kept');
    } catch (e) {
      setError(`I couldn’t save that take: ${(e as Error).message}`);
    }
  };
  const next = (): void => {
    // Stay until there are enough takes, then go to the next prompt that still needs some.
    if (count(prompt) < prompt.takes) {
      start();
      return;
    }
    const at = list.findIndex((p) => p.id === id);
    const open = [...list.slice(at + 1), ...list.slice(0, at + 1)].find((p) => count(p) < p.takes);
    choose((open ?? list[(at + 1) % list.length]).id);
  };
  const download = async (): Promise<void> => {
    setExporting(true);
    try {
      const { blob, name } = await lab.export();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    } catch (e) {
      setError(`Export failed: ${(e as Error).message}`);
    }
    setExporting(false);
  };

  const ready = status.state === 'on';
  useKeys({
    space: !ready ? undefined : phase === 'ready' ? start : phase === 'recording' ? () => { cancel(); setPhase('ready'); } : phase === 'check' ? () => void keep() : next,
    k: phase === 'check' ? () => void keep() : undefined,
    r: ready && phase !== 'ready' ? start : undefined,
    n: phase === 'kept' ? next : undefined,
    l: phase === 'check' ? () => { quiet.current?.(); quiet.current = listen(recorded!); } : undefined,
  });

  if (!ready) {
    return (
      <main className="screen">
        <h1>Test Lab</h1>
        <Notice kind="warn">I need to hear your guitar first.</Notice>
        <div><Button kind="main" onClick={() => (app.settings.input ? void actions.startInput() : go('/setup'))}>{app.settings.input ? 'Start Listening' : 'Connect Guitar'}</Button></div>
      </main>
    );
  }
  const w = prompt.what;
  const right = score?.checks.filter((c) => c.verdict === 'correct').length ?? 0;
  return (
    <main className="screen lab">
      <div className="row spread">
        <div><h1>Test Lab</h1><p className="soft">Record exactly what I ask. The files show how well I hear your guitar.</p>
          {source === 'simulated' && <p className="simnote">Simulated guitar: these takes are labelled that way and say nothing about a real one.</p>}</div>
        <div className="row">
          <Button onClick={() => void download()} disabled={takes.length === 0 || exporting}>{exporting ? 'Packing…' : `Export ${takes.length} ${takes.length === 1 ? 'take' : 'takes'}`}</Button>
          {takes.length > 0 && (clearing
            ? <><Button small onClick={() => void lab.removeAll().then(() => { setTakes([]); setClearing(false); })}>Delete All {takes.length}</Button><Button small onClick={() => setClearing(false)}>Keep Them</Button></>
            : <Button small kind="quiet" onClick={() => setClearing(true)}>Delete All</Button>)}
        </div>
      </div>
      {!app.profile && <Notice kind="warn">Calibrate your guitar first: your profile is saved with every take, and without it the chord checks are less reliable. <Button small onClick={() => go('/calibrate')}>Calibrate</Button></Notice>}
      {app.profile && !app.timing && w.kind === 'timed' && <Notice kind="warn">This one is played to clicks. Do the timing step of the calibration first, or notes may be labelled a little off. <Button small onClick={() => go('/calibrate/timing')}>Timing</Button></Notice>}

      <div className="labgrid">
        <section className={w.kind === 'strum' ? 'withchord' : undefined} aria-label="Prompt">
          <div className="stack">
          <div className="asked">
            <span className="soft">{list.findIndex((p) => p.id === id) + 1} of {list.length} · {prompt.group} · Take {Math.min(prompt.takes, count(prompt) + (phase === 'kept' ? 0 : 1))} of {prompt.takes}</span>
            <h2 data-testid="prompt">{prompt.title}</h2>
            <p className="big soft">{prompt.tip}</p>
          </div>
          <div role="status" className="say" data-testid="say">
            {headline(phase === 'ready' ? (w.kind === 'timed' ? 'Four clicks, then play.' : w.kind === 'strum' ? 'Press record, then strum.' : 'Press record, then keep still.')
              : phase === 'recording' ? (w.kind === 'strum' ? 'Strum now.' : w.kind === 'silence' ? 'Recording silence…' : 'Recording…')
              : phase === 'check' ? 'Did you play it like that?'
              : `I heard ${right} of ${score!.checks.length} right.`)}
          </div>
          {error && <Notice kind="bad">{error}</Notice>}
          {phase === 'check' && <p className="soft">Keep it if you played it right, even if you think I won’t get it. Those takes teach me most.</p>}
          <div className="row tight">
            {phase === 'ready' && <Button kind="main" hotkey="Space" onClick={start}>Record</Button>}
            {phase === 'recording' && <Button kind="main" hotkey="Space" onClick={() => { cancel(); setPhase('ready'); }}>Stop</Button>}
            {phase === 'check' && <>
              <Button kind="main" hotkey="K" onClick={() => void keep()}>Yes, Keep It</Button>
              <Button hotkey="R" onClick={start}>No, Again</Button>
              <Button hotkey="L" onClick={() => { quiet.current?.(); quiet.current = listen(recorded!); }}>Listen</Button>
            </>}
            {phase === 'kept' && <>
              <Button kind="main" hotkey="N" onClick={next}>{count(prompt) < prompt.takes ? `Take ${count(prompt) + 1}` : 'Next'}</Button>
              <Button hotkey="R" onClick={start}>One More Take</Button>
            </>}
          </div>
          {!score && w.kind === 'timed' && <LabTab key={prompt.id} prompt={prompt} zero={phase === 'recording' ? zero : null} />}
          {score && (
            <ul className="checks" data-testid="checks">
              {score.checks.map((c, i) => <li key={i} className={c.verdict}><b aria-label={c.verdict}>{MARKS[c.verdict]}</b> {titleCase(`${c.what}: ${c.heard}`)}{c.verdict !== 'correct' && <span className="soft"> (Played: {titleCase(c.expected)})</span>}</li>)}
            </ul>
          )}
          </div>
          {w.kind === 'strum' && <div className="labchord"><ChordDiagram chord={CHORDS[w.chord]} marks={CHORDS[w.chord].frets.map((_, s) => (w.dead.includes(s) ? 'dead' : null))} label={prompt.title} /></div>}
        </section>

        <section className="stack tight" aria-label="All Prompts">
          <div className="row">
            <div className="seg"><Button small on={!all} onClick={() => { setAll(false); if (!prompt.first) choose(LAB_PROMPTS[0].id); }}>First Session</Button>
            <Button small on={all} onClick={() => setAll(true)}>Everything</Button></div>
            <span className="soft num" data-testid="finished">{finished} of {list.length} Done</span>
          </div>
          <div className="prompts">
            {LAB_GROUPS.filter((g) => list.some((p) => p.group === g)).map((g) => (
              <div key={g}>
                <h3>{g}</h3>
                {list.filter((p) => p.group === g).map((p) => (
                  <button key={p.id} className={p.id === id ? 'on' : ''} aria-current={p.id === id} onClick={() => choose(p.id)}>
                    <span className="num">{count(p) >= p.takes ? '✓' : `${count(p)}/${p.takes}`}</span> {p.title}{p.attack === 'fingers' ? ', Fingers' : ''}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

/** The same scrolling tab as in songs, driven by the recording's clock. */
function LabTab(props: { prompt: LabPrompt; zero: number | null }): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const zero = useRef(props.zero);
  zero.current = props.zero;
  const w = props.prompt.what;
  useEffect(() => {
    if (w.kind !== 'timed') return;
    const line = timeline(w.chart);
    const { beat, lead } = timingOf(w.chart);
    // Shown as it should be played, so without the signs of what must be left out.
    const shown = w.plain ? { ...line, notes: line.notes.map((n) => ({ ...n, how: 'pluck' as const, fromFret: null, palmMute: false, vibrato: false, bend: null })) } : line;
    let look: Look | null = null;
    let raf = 0;
    const draw = (): void => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      if (!c) return;
      look ??= readLook(c);
      const dpr = Math.min(2, devicePixelRatio);
      const width = Math.round(c.clientWidth * dpr);
      const height = Math.round(c.clientHeight * dpr);
      if (!width || !height) return;
      if (c.width !== width || c.height !== height) {
        c.width = width;
        c.height = height;
      }
      const t = zero.current === null ? null : audio.heardTime - zero.current;
      const count = t !== null && t < 0 && t > -lead ? Math.min(COUNT_IN, Math.floor((t + lead) / beat) + 1) : null;
      const view: TabSource = { line: shown, chart: w.chart, marks: new Map(), bare: true, position: t === null ? 0 : Math.max(0, Math.min(line.seconds, t)), state: { section: null, count, last: null, mode: 'demo' } };
      drawTab(c.getContext('2d')!, width, height, dpr, view, look, audio.time);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [w]);
  return <div className="stage labtab"><canvas ref={canvas} role="img" aria-label="What to Play, as Tab" /></div>;
}
