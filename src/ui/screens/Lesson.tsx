import { useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import { sim } from '../../app/sim';
import { chordNotes, playNotes } from '../../audio/sounds';
import { headline, tipsFor } from '../../coach/advice';
import { CLEAN_IN_A_ROW } from '../../coach/doctor';
import { itemById, type PathItem } from '../../coach/lessons';
import { recordFailure } from '../../coach/weakspots';
import type { StringState } from '../../engine/chord';
import { CHORDS } from '../../engine/music';
import { Button, ChordDiagram, Notice, useAudioEvents, useKeys } from '../bits';
import { TuneFirst } from '../TuneFirst';
import { go } from '../route';
import { headline as titled } from '../title';
import { TunerView } from '../Tuning';
import { nextAfter, routeOf } from './Play';

export function Lesson(props: { id: string }): ReactNode {
  const status = useInputStatus();
  const app = useApp();
  const item = props.id === 'tuning' ? itemById('f1-tuning') : itemById(props.id);
  if (!item || item.type === 'chart') return <main className="screen"><h1>There’s No Such Lesson</h1><div><Button onClick={() => go('/')}>Home</Button></div></main>;
  if (status.state !== 'on') {
    return (
      <main className="screen">
        <h1>{item.title}</h1>
        <Notice kind="warn">I need to hear your guitar first.</Notice>
        <div><Button kind="main" onClick={() => (app.settings.input ? void actions.startInput() : go('/setup'))}>{app.settings.input ? 'Start Listening' : 'Connect Guitar'}</Button></div>
      </main>
    );
  }
  return item.type === 'tuner' ? <TuningLesson key={item.id} item={item} /> : <ChordLesson key={item.id} item={item} />;
}

function Head(props: { item: PathItem; pass: string }): ReactNode {
  return (
    <div className="row spread">
      <div className="row tight" style={{ marginLeft: '-0.8rem' }}>
        <Button small kind="quiet" onClick={() => go('/path/foundations')}>‹ Foundations</Button>
        <h2>{props.item.title}</h2>
      </div>
      <span className="soft small">{props.pass}</span>
    </div>
  );
}

function TuningLesson(props: { item: PathItem }): ReactNode {
  const { item } = props;
  const app = useApp();
  const [all, setAll] = useState(false);
  const [round, setRound] = useState(0);
  const next = nextAfter(item, app.progress.items);
  const demo = (): void => void playNotes(audio, [0, 1, 2, 3, 4, 5].map((s) => ({ time: s * 0.9, string: s, fret: 0, duration: 0.9 })));
  const retry = (): void => {
    setAll(false);
    setRound(round + 1);
  };
  useKeys({ n: all && next ? () => go(routeOf(next)) : undefined, r: retry, h: demo });
  return (
    <main className="screen">
      <Head item={item} pass="Pass: all six strings within 5 cents." />
      <TunerView key={round} onAllTuned={() => { setAll(true); void actions.recordItem(item.id, { score: 100, passed: true, stars: 3 }); }} />
      {all && <Notice kind="good"><b>All Six in Tune.</b> Do this every time before you play.</Notice>}
      <div className="row" style={{ justifyContent: 'center' }}>
        {all && next && <Button kind="main" hotkey="N" onClick={() => go(routeOf(next))}>Next: {next.title}</Button>}
        <Button hotkey="H" onClick={demo}>Hear the Six Notes</Button>
        <Button kind="quiet" hotkey="R" onClick={retry}>Start Over</Button>
      </div>
    </main>
  );
}

const joinNames = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

function ChordLesson(props: { item: PathItem }): ReactNode {
  const { item } = props;
  const app = useApp();
  const chords = item.chords!;
  const [at, setAt] = useState(0);
  const [clean, setClean] = useState(0);
  const [marks, setMarks] = useState<(StringState | null)[]>([]);
  const [say, setSay] = useState('');
  const [also, setAlso] = useState('');
  const [turn, setTurn] = useState(0);
  const [paused, setPaused] = useState(false);
  const trouble = useRef({ string: -1, times: 0 });
  const [doctor, setDoctor] = useState(false);
  const done = at >= chords.length;
  const id = chords[Math.min(at, chords.length - 1)];
  const chord = CHORDS[id];
  const next = nextAfter(item, app.progress.items);

  useEffect(() => {
    audio.command({ type: 'chord', frets: done || paused ? null : [...chord.frets] });
    return () => audio.command({ type: 'chord', frets: null });
  }, [chord, done, paused]);
  useEffect(() => {
    sim.ask(done || paused ? null : { kind: 'strum', frets: chord.frets, name: id });
  }, [chord, id, done, paused, turn]);
  useEffect(() => () => sim.ask(null), []);

  useAudioEvents((e) => {
    if (e.type !== 'chord' || done || paused) return;
    setTurn((t) => t + 1);
    const r = e.reading;
    if (r.status !== 'heard') {
      setSay(r.status === 'too-quiet' ? 'That was very quiet. A bit harder.' : `That didn’t sound like ${id}. Check your fingers.`);
      setAlso('');
      if (r.status === 'different') setClean(0);
      return;
    }
    const m: (StringState | null)[] = Array<StringState | null>(6).fill(null);
    for (const x of r.strings) m[x.string] = x.state;
    setMarks(m);
    const bad = r.strings.filter((x) => x.state === 'dead' || x.state === 'weak').sort((a, b) => b.absent - a.absent)[0];
    const unclear = r.strings.find((x) => x.state === 'uncertain');
    const worst = bad ?? unclear;
    if (worst) {
      const t = trouble.current;
      t.times = t.string === worst.string ? t.times + 1 : 1;
      t.string = worst.string;
      setDoctor(t.times >= 2);
      setSay(headline(worst.string, worst.state));
      setAlso(bad ? tipsFor(chord, worst.string)[0].text : 'That strum doesn’t count for or against you. Try another.');
      if (bad) {
        setClean(0);
        if (t.times === 2) void actions.updateProgress((p) => ({ ...p, weakSpots: recordFailure(p.weakSpots, id, worst.string, new Date()) }));
      }
      return;
    }
    trouble.current = { string: -1, times: 0 };
    setDoctor(false);
    const n = clean + 1;
    if (n < CLEAN_IN_A_ROW) {
      setClean(n);
      setSay('Every string rings.');
      setAlso(`${CLEAN_IN_A_ROW - n} more like that.`);
      return;
    }
    setClean(0);
    setMarks([]);
    const last = at + 1 >= chords.length;
    setAt(at + 1);
    setSay(last ? `${joinNames(chords)}: all clean.` : `${id} is clean. Now ${chords[at + 1]}.`);
    setAlso(last ? 'That’s the hardest part of the first month.' : 'Take your time to set the fingers.');
    if (last) void actions.recordItem(item.id, { score: 100, passed: true, stars: 3 });
  });

  const retry = (): void => {
    setAt(0);
    setClean(0);
    setMarks([]);
    setSay('');
    setAlso('');
    setTurn((t) => t + 1);
  };
  const demo = (): void => void playNotes(audio, chordNotes(chord, 0, { duration: 2 }));
  const onward = (): void => {
    if (done && next) go(routeOf(next));
  };
  useKeys({ n: onward, r: retry, h: demo, d: () => go(`/doctor/${id}`), p: () => setPaused(!paused), space: () => setPaused(!paused) });

  return (
    <main className="screen">
      <TuneFirst />
      <Head item={item} pass={`Pass: ${CLEAN_IN_A_ROW} clean strums in a row for ${joinNames(chords)}.`} />
      <div className="doctor">
        <ChordDiagram chord={chord} marks={marks} label={`${chord.name}: ${chord.frets.map((f) => f ?? 'x').join(' ')}`} />
        <div className="side">
          <div className={`say ${done ? 'good' : ''}`} role="status" data-testid="say">{titled(paused ? 'Paused' : say || `Strum ${id} and let it ring`)}</div>
          <div className="also" data-testid="also">{also || item.how.join(' ')}</div>
          <div className="steps">{chords.map((c, i) => <span key={c} className={`stepname ${i === at ? 'on' : ''}`}>{i < at ? '✓ ' : ''}{c}</span>)}</div>
          {!done && (
            <div className="pips" aria-label={`${clean} of ${CLEAN_IN_A_ROW} Clean Strums`}>
              {Array.from({ length: CLEAN_IN_A_ROW }, (_, i) => <span key={i} className={`pip ${clean > i ? 'on' : ''}`}>✓</span>)}
              <span className="soft">Clean in a Row</span>
            </div>
          )}
          {doctor && !done && <div><Button kind="main" hotkey="D" onClick={() => go(`/doctor/${id}`)}>Take {id} to the Chord Doctor</Button></div>}
          {done && next && <div><Button kind="main" hotkey="N" onClick={onward}>Next: {next.title}</Button></div>}
          <div className="row tight" style={{ marginLeft: '-0.8rem' }}>
            <Button small kind="quiet" hotkey="H" onClick={demo}>Hear It</Button>
            <Button small kind="quiet" hotkey="R" onClick={retry}>Start Over</Button>
            <Button small kind="quiet" hotkey="P" onClick={() => setPaused(!paused)}>{paused ? 'Go On' : 'Pause'}</Button>
          </div>
        </div>
      </div>
    </main>
  );
}
