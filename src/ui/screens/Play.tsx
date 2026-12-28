import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { itemFor, useChart } from '../../app/charts';
import { useTrack, type OpenTrack } from '../../app/tracks';
import { Player, type PlayerState } from '../../app/player';
import { actions, useApp, useInputStatus } from '../../app/state';
import type { Report } from '../../coach/grade';
import { PATHS, POP, checkPass, itemsOf, nextStep, ruleText, type PathItem } from '../../coach/lessons';
import { IN_A_ROW } from '../../coach/trainer';
import type { Chart, TimedNote } from '../../engine/chart';
import { placeName } from '../../engine/chart';
import { noteName } from '../../engine/music';
import { Button, Notice, PauseIcon, PlayIcon, useKeys } from '../bits';
import { Stage, type View } from '../play/Stage';
import { TuneFirst } from '../TuneFirst';
import { BandStage, tryAgain } from '../stage3d/BandStage';
import { go } from '../route';
import { headline, titleCase } from '../title';

const VIEW_KEY = 'fretcoach-view';

export function Play(props: { id: string; trainer: boolean }): ReactNode {
  const chart = useChart(props.id);
  if (chart === undefined) return <main className="screen" />;
  if (chart === null) return <main className="screen"><h1>That Piece Isn’t Here Any More</h1><div><Button onClick={() => go('/')}>Home</Button></div></main>;
  return <WithTrack chart={chart} trainer={props.trainer} />;
}

function WithTrack(props: { chart: Chart; trainer: boolean }): ReactNode {
  const { track, use } = useTrack(props.chart.id);
  if (track === undefined) return <main className="screen"><h1>{props.chart.title}</h1><p className="big soft" role="status">Opening your recording…</p></main>;
  const on = track?.stored.on ? track : null;
  return <PlayChart key={`${props.chart.id}${props.trainer}${on ? 'recording' : 'band'}`} {...props} track={on} hasTrack={track !== null} useTrack={use} />;
}

function PlayChart(props: { chart: Chart; trainer: boolean; track: OpenTrack | null; hasTrack: boolean; useTrack: (on: boolean) => void }): ReactNode {
  const { chart, trainer, track } = props;
  const app = useApp();
  const status = useInputStatus();
  const item = itemFor(chart);
  const done = app.progress.items[chart.id];
  const player = useMemo(() => new Player(chart, { speed: trainer ? (done?.speed ?? 60) : item.speed, trainer, track: track && { recording: track.recording, map: track.stored.map } }), []);
  const s = useSyncExternalStore(player.subscribe, () => player.state);
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'highway' ? 'highway' : 'tab'));
  const [from, setFrom] = useState(0);
  const [count, setCount] = useState(trainer ? Math.min(4, chart.bars.length) : 0);
  const recorded = useRef<Report | null>(null);

  useEffect(() => () => player.dispose(), [player]);
  const listening = status.state === 'on';
  useEffect(() => {
    if (listening) player.warmUp();
  }, [player, listening]);
  // Chrome slows hidden tabs down; better to stop than to lose the beat.
  useEffect(() => {
    const hide = (): void => {
      if (document.hidden) player.pause();
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [player]);

  const section = (a: number, n: number): void => {
    setFrom(a);
    setCount(n);
    if (n === 0) player.setSection(null, false);
    else player.setSection({ from: player.line.bars[a], to: player.line.bars[Math.min(chart.bars.length, a + n)] }, true);
  };
  useEffect(() => {
    if (trainer) section(0, Math.min(4, chart.bars.length));
  }, []);

  const report = s.report;
  const result = report && s.phase === 'done' && s.counts ? checkPass(item.pass, report, s.speed) : null;
  useEffect(() => {
    if (!report || recorded.current !== null) return;
    if (s.phase !== 'done' || !s.counts) return;
    recorded.current = report;
    const r = checkPass(item.pass, report, s.speed);
    void actions.recordItem(chart.id, { score: report.score, passed: r.passed, stars: r.passed ? Math.max(1, report.stars) : 0 });
  }, [report, s.phase]);
  useEffect(() => {
    if (s.phase === 'count') recorded.current = null;
  }, [s.phase]);
  useEffect(() => {
    if (s.trainer?.change) void actions.updateProgress((p) => {
      const old = p.items[chart.id];
      return { ...p, items: { ...p.items, [chart.id]: { ...(old ?? { attempts: 0, best: 0 }), speed: s.trainer!.speed, lastAt: new Date().toISOString() } } };
    });
  }, [s.trainer?.change, s.speed]);

  const next = nextAfter(item, app.progress.items);
  const busy = player.running;
  const start = (mode: 'perform' | 'wait' | 'demo'): void => player.start(mode);
  const toggle = (): void => {
    if (busy) player.pause();
    else if (s.phase === 'paused') player.resume();
    else start(s.mode === 'wait' ? 'wait' : 'perform');
  };
  const flip = (): void => {
    const v = view === 'tab' ? 'highway' : 'tab';
    localStorage.setItem(VIEW_KEY, v);
    setView(v);
  };
  // Lessons and the riff trainer keep the whole screen for the tab.
  const hasStage = item.kind !== 'lesson' && !trainer;
  const flipStage = (): void => {
    if (busy) return;
    tryAgain();
    void actions.updateSettings({ stage: { ...app.settings.stage, on: !app.settings.stage.on } });
  };
  const setSpeed = (v: number): void => player.setSpeed(v);
  const advance = (): void => {
    if (s.mode === 'wait' && s.phase === 'play') player.skip();
    else if (next && !busy) go(routeOf(next));
  };
  useKeys({
    space: toggle, p: toggle, r: () => start(s.mode === 'wait' ? 'wait' : 'perform'), n: advance, v: flip, s: hasStage ? flipStage : undefined, w: () => start('wait'), h: () => (busy && s.mode === 'demo' ? player.stop() : start('demo')),
    '-': () => setSpeed(s.speed - 5), '+': () => setSpeed(s.speed + 5), '=': () => setSpeed(s.speed + 5), b: () => player.setBand(!s.band), t: busy ? undefined : () => go('/tone'),
    l: () => (s.section ? section(0, 0) : section(currentBar(player), Math.min(4, chart.bars.length - currentBar(player)))),
    m: s.trainer && player.trouble().length > 0 ? () => player.loopTrouble() : undefined,
  });

  if (status.state !== 'on') {
    return (
      <main className="screen">
        <h1>{chart.title}</h1>
        <Notice kind="warn">I need to hear your guitar first.</Notice>
        <div><Button kind="main" onClick={() => (app.settings.input ? void actions.startInput() : go('/setup'))}>{app.settings.input ? 'Start Listening' : 'Connect Guitar'}</Button></div>
      </main>
    );
  }

  const trouble = player.trouble();
  const path = PATHS.find((p) => p.id === item.path)!;
  // While the music runs, everything makes room for the tab.
  const focus = busy && s.mode !== 'wait';
  const showMessage = !focus || (s.loop && (s.report !== null || s.trainer !== null)) || s.mode === 'demo';
  return (
    <main className={`screen wide play ${focus ? 'focus' : busy ? 'waiting' : ''}`}>
      <div className="row spread">
        <div className="row tight">
          <Button small kind="quiet" onClick={() => go(item.shelf ? '/pop' : `/path/${item.path}`)}>‹ {item.shelf ? 'Pop' : path.title}</Button>
          <h2 className="title">{chart.title}</h2>
          {done?.passedAt && <span className="badge good">✓ Passed, Best {done.best}</span>}
          {trainer && <span className="badge warn">Riff Trainer</span>}
        </div>
        <div className="hud" aria-label="Score">
          {s.mode === 'perform' && (
            <>
              <span><small>Score</small><b data-testid="points">{s.points.toLocaleString('en')}</b></span>
              <span><small>Streak</small><b data-testid="streak">{s.streak}</b>{player.multiplier > 1 && ` ×${player.multiplier}`}</span>
            </>
          )}
          <span><small>Speed</small><b data-testid="speed">{s.speed} %</b></span>
        </div>
      </div>

      {!busy && <TuneFirst chart={chart} id={chart.id} />}
      {hasStage && app.settings.stage.on && <BandStage player={player} />}
      <Stage player={player} view={view} />

      <div className="under">
        {showMessage && <Message s={s} item={item} result={result} trouble={trouble} />}
        <div className="row tight controls">
          <Button kind={s.phase === 'done' && next && result?.passed ? undefined : 'main'} hotkey="Space" onClick={toggle}>{busy ? <PauseIcon /> : <PlayIcon />}{busy ? 'Pause' : s.phase === 'paused' ? 'Go On' : s.phase === 'done' ? 'Play Again' : 'Play'}</Button>
          <Button hotkey="R" onClick={() => start(s.mode === 'wait' ? 'wait' : 'perform')}>From the Top</Button>
          {!trainer && <Button hotkey="W" on={s.mode === 'wait'} onClick={() => (s.mode === 'wait' && busy ? player.stop() : start('wait'))}>Wait for Me</Button>}
          <Button hotkey="H" on={s.mode === 'demo' && busy} onClick={() => (busy && s.mode === 'demo' ? player.stop() : start('demo'))}>Hear It</Button>
          {s.mode === 'wait' && s.phase === 'play' && <Button hotkey="N" onClick={() => player.skip()}>Skip This Note</Button>}
          {s.phase === 'done' && next && <Button hotkey="N" kind={result?.passed ? 'main' : undefined} onClick={() => go(routeOf(next))}>Next: {next.title}</Button>}
          {!trainer && !busy && item.path === 'riffs' && item.kind !== 'lesson' && <Button onClick={() => go(`/train/${chart.id}`)}>Riff Trainer</Button>}
          {focus && <Speed s={s} setSpeed={setSpeed} />}
          {trainer && trouble.length > 0 && <Button hotkey="M" onClick={() => player.loopTrouble()}>Loop the {trouble.length === 1 ? 'Note' : `${trouble.length} Notes`} I Miss</Button>}
        </div>
        {!focus && !busy && <div className="row controls minor">
          <Speed s={s} setSpeed={setSpeed} />
          <label className="check">Loop
            <select aria-label="Loop Length" value={count} onChange={(e) => section(from, Number(e.target.value))}>
              {!trainer && <option value={0}>Off</option>}
              {(trainer ? [1, 2, 3, 4] : [1, 2, 3, 4, 8]).filter((n) => n <= chart.bars.length).map((n) => <option key={n} value={n}>{n} {n === 1 ? 'Bar' : 'Bars'}</option>)}
            </select>
          </label>
          {count > 0 && (
            <label className="check">From Bar
              <select aria-label="Loop From Bar" value={from} onChange={(e) => section(Number(e.target.value), count)}>
                {chart.bars.map((b, i) => <option key={i} value={i}>{i + 1}{b.section ? `, ${b.section}` : ''}</option>)}
              </select>
            </label>
          )}
          <Button small hotkey="V" onClick={flip}>{view === 'tab' ? 'Show Highway' : 'Show Tab'}</Button>
          <Button small hotkey="B" on={s.band} onClick={() => player.setBand(!s.band)}>{track ? (s.band ? 'Recording On' : 'Recording Off') : s.band ? 'Band On' : 'Band Off'}</Button>
          {props.hasTrack && <Button small onClick={() => props.useTrack(!track)}>{track ? 'Use the Band' : 'Use My Recording'}</Button>}
          {item.kind !== 'lesson' && <Button small onClick={() => go(`/recording/${chart.id}`)}>{props.hasTrack ? 'Change Recording' : 'Add My Recording'}</Button>}
          {hasStage && <Button small hotkey="S" on={app.settings.stage.on} onClick={flipStage}>{app.settings.stage.on ? 'Stage On' : 'Stage Off'}</Button>}
          <Button small hotkey="T" onClick={() => go('/tone')}>Tone</Button>
          {hasStage && <Button small onClick={() => go(`/guitars/${chart.id}`)}>Guitars</Button>}
          {!app.timing && <span className="badge warn">Timing Not Calibrated</span>}
        </div>}
      </div>
    </main>
  );
}

const Speed = (props: { s: PlayerState; setSpeed: (v: number) => void }): ReactNode => (
  <span className="row speed">
    <Button small onClick={() => props.setSpeed(props.s.speed - 5)} hotkey="−">Slower</Button>
    <Button small onClick={() => props.setSpeed(props.s.speed + 5)} hotkey="+">Faster</Button>
  </span>
);

const currentBar = (p: Player): number => Math.max(0, Math.min(p.chart.bars.length - 1, p.line.bars.filter((b) => b <= p.position + 1e-3).length - 1));
export const routeOf = (i: PathItem): string => (i.type === 'tuner' ? '/lesson/tuning' : i.type === 'chords' ? `/lesson/${i.id}` : `/play/${i.id}`);

/** What to suggest once this one is done. */
export function nextAfter(item: PathItem, done: Record<string, { passedAt?: string }>): PathItem | null {
  if (item.shelf) return POP[POP.findIndex((x) => x.id === item.id) + 1] ?? null;
  const step = nextStep(item.path, done);
  if (step && step.id !== item.id) return step;
  const all = itemsOf(item.path);
  const i = all.findIndex((x) => x.id === item.id);
  return all[i + 1] ?? null;
}

const notesText = (g: readonly TimedNote[]): string => (g.length === 1 ? `${g[0].dead ? 'a dead note on the ' : ''}${placeName(g[0])}` : g.length > 3 ? 'the whole chord' : g.map(placeName).join(' and '));

function Message(props: { s: PlayerState; item: PathItem; result: { passed: boolean; reason: string } | null; trouble: TimedNote[] }): ReactNode {
  const { s, item, result } = props;
  const r = s.report;
  let say = '';
  let also = '';
  let good = false;
  if (s.phase === 'paused') {
    say = 'Paused.';
    also = 'I’ll go on from the start of this bar.';
  } else if (s.mode === 'demo' && s.phase !== 'ready') say = 'Listen.';
  else if (s.mode === 'wait' && s.phase === 'play' && s.waitingFor) {
    say = `Play ${notesText(s.waitingFor)}.`;
    also = s.heardInstead !== null ? `I heard ${noteName(s.heardInstead)}. No hurry.` : 'I’ll wait for you.';
  } else if (r && (s.phase === 'done' || s.loop)) {
    good = !!result?.passed;
    say = s.trainer?.change === 'up' ? `Clean. Up to ${s.speed} %.` : s.trainer?.change === 'down' ? `Down to ${s.speed} %. Slow is fine.` : s.trainer?.change === 'mastered' ? 'Full speed, three times clean!' : r.feedback.text;
    also = r.feedback.tip;
  } else if (s.phase === 'ready') {
    say = item.goal;
    also = item.how.join(' ');
  }
  return (
    <div className="verdict">
      <div className="grow">
        <div className={`say ${good ? 'good' : ''}`} role="status" data-testid="say">{headline(say)}</div>
        <div className="also" data-testid="also">{also}</div>
        {s.phase === 'ready' && item.type === 'chart' && <div className="soft small">{ruleText(item.pass)}</div>}
        {s.trainer && (
          <div className="pips" aria-label={`${s.trainer.clean} of ${IN_A_ROW} Clean Passes`}>
            {Array.from({ length: IN_A_ROW }, (_, i) => <span key={i} className={`pip ${s.trainer!.clean > i ? 'on' : ''}`}>✓</span>)}
            <span className="soft">Clean Passes, Then +5 %{s.trainer.failed > 0 ? ` · ${s.trainer.failed} of ${IN_A_ROW} Rough Ones` : ''}</span>
          </div>
        )}
      </div>
      {r && (s.phase === 'done' || s.loop) && <Numbers r={r} mode={s.mode} result={result} />}
    </div>
  );
}

function Numbers(props: { r: Report; mode: string; result: { passed: boolean; reason: string } | null }): ReactNode {
  const { r, result } = props;
  const rows: [string, string][] = [];
  if (r.voices.bass && r.voices.melody) {
    rows.push(['Bass', `${Math.round(r.voices.bass.accuracy * 100)} %`], ['Melody', `${Math.round(r.voices.melody.accuracy * 100)} %`]);
    if (r.balanceDb !== null) rows.push(['Balance', Math.abs(r.balanceDb) < 2 ? 'Even' : `Melody ${Math.abs(r.balanceDb).toFixed(0)} dB ${r.balanceDb > 0 ? 'Louder' : 'Softer'}`]);
  }
  if (r.timing) rows.push(['Timing', `${Math.abs(r.timing.offsetMs) < 12 ? 'On the Beat' : `${Math.round(Math.abs(r.timing.offsetMs))} ms ${r.timing.offsetMs > 0 ? 'Late' : 'Early'}`}, ±${Math.round(r.timing.spreadMs)} ms`]);
  if (r.cutShort.length > 0) rows.push(['Cut Short', String(r.cutShort.length)]);
  for (const [name, t] of Object.entries(r.techniques)) rows.push([titleCase(`${name.replace('palm-', 'palm ').replace('dead-', 'dead ')}${name === 'vibrato' ? '' : 's'}`), `${t.ok} Good${t.off ? `, ${t.off} Not Yet` : ''}${t.uncertain ? `, ${t.uncertain} Unsure` : ''}${name === 'bend' && t.value !== null ? `, ${t.value > 0 ? '+' : ''}${Math.round(t.value)} cents` : ''}`]);
  return (
    <div className="numbers" data-testid="report">
      <div className="bigscore"><b data-testid="score">{r.score}</b><small>of 100</small></div>
      <div className="stack tight">
        {result && <div className={result.passed ? 'passed' : 'soft'}>{result.passed ? <>✓ Passed {'★'.repeat(Math.max(1, r.stars))}</> : result.reason}</div>}
        <div className="small num">
          {([['hit', r.hit], ['early', r.early], ['late', r.late], ['wrong', r.wrong], ['missed', r.miss], ['unsure', r.uncertain]] as const).filter(([, n]) => n > 0).map(([w, n]) => <span key={w} className={`tally ${w}`}>{n} {titleCase(w)}</span>)}
        </div>
        {rows.length > 0 && <div className="facts small">{rows.map(([k, v]) => <span key={k}><span className="soft">{k}</span> {v}</span>)}</div>}
      </div>
    </div>
  );
}
