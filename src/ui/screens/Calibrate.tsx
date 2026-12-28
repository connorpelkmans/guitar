import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import { sim } from '../../app/sim';
import { click } from '../../audio/sounds';
import { MUTE_OK_DB, assembleProfile, measureMute, type PluckProblem } from '../../engine/calibrate';
import { median } from '../../engine/fft';
import { STRINGS, centsBetween, midiToHz } from '../../engine/music';
import type { PluckMeasurement } from '../../engine/profile';
import type { SimNote } from '../../engine/sim/guitar';
import { estimateOffset, type OffsetResult } from '../../engine/timing';
import { Button, Notice, useAudioEvents, useKeys } from '../bits';
import { go } from '../route';
import { titleCase } from '../title';
import { TunerView } from '../Tuning';
import { PalmMuteStep } from './PalmMuteStep';

type Step = 'level' | 'tune' | 'strings' | 'timing' | 'done' | 'palm';
const STEPS: { id: Step; name: string }[] = [
  { id: 'level', name: '1 Level' },
  { id: 'tune', name: '2 Tune' },
  { id: 'strings', name: '3 Your Strings' },
  { id: 'timing', name: '4 Timing' },
  { id: 'palm', name: '5 Palm Mute (Optional)' },
];

export function Calibrate(props: { start?: string }): ReactNode {
  const status = useInputStatus();
  const [step, setStep] = useState<Step>(STEPS.some((s) => s.id === props.start) ? (props.start as Step) : 'level');
  const noise = useRef(-66);

  if (status.state !== 'on') {
    return (
      <main className="screen">
        <h1>Calibrate</h1>
        <Notice kind="warn">I’m not listening to anything yet. Connect your guitar first.</Notice>
        <div><Button kind="main" onClick={() => go('/setup')}>Connect Guitar</Button></div>
      </main>
    );
  }
  return (
    <main className={`screen ${step === 'tune' ? '' : 'step'}`}>
      <div className="steps">
        {STEPS.map((s) => (
          <button key={s.id} className={`stepname ${step === s.id ? 'on' : ''}`} aria-current={step === s.id ? 'step' : undefined} onClick={() => setStep(s.id)}>{s.name}</button>
        ))}
      </div>
      {step === 'level' && <LevelStep onDone={(db) => { noise.current = db; setStep('tune'); }} />}
      {step === 'tune' && <TuneStep onDone={() => setStep('strings')} />}
      {step === 'strings' && <StringsStep noise={noise.current} onDone={() => setStep('timing')} />}
      {step === 'timing' && <TimingStep onDone={() => setStep('done')} />}
      {step === 'palm' && <PalmMuteStep onDone={() => go('/')} />}
      {step === 'done' && (
        <div className="stack">
          <h1>That’s Your Guitar, Learned</h1>
          <p className="big soft">Do this again after new strings, a pickup change or a different cable input.</p>
          <div className="row">
            <Button kind="main" onClick={() => go('/doctor/Em')}>Try the Chord Doctor</Button>
            <Button onClick={() => setStep('palm')}>Teach Me Palm Mutes Too</Button>
            <Button kind="quiet" onClick={() => go('/')}>Home</Button>
          </div>
        </div>
      )}
    </main>
  );
}

function LevelStep(props: { onDone: (noiseDb: number) => void }): ReactNode {
  const [phase, setPhase] = useState<'ready' | 'quiet' | 'play'>('ready');
  const [noise, setNoise] = useState<number | null>(null);
  const [peak, setPeak] = useState(-90);
  const [clipped, setClipped] = useState(false);
  const hits = useRef(0);

  const measure = async (): Promise<void> => {
    setPhase('quiet');
    sim.ask(null);
    const r = await audio.request({ type: 'measure-noise', id: `noise-${Date.now()}`, seconds: 2 }, 'noise');
    setNoise(r.db);
    audio.command({ type: 'noise-floor', db: r.db });
    hits.current = 0;
    setPeak(-90);
    setClipped(false);
    setPhase('play');
    sim.ask({ kind: 'strum', frets: [0, 2, 2, 0, 0, 0], name: 'Em' });
  };
  useAudioEvents((e) => {
    if (phase !== 'play') return;
    if (e.type === 'level') {
      setPeak((p) => Math.max(p, e.peakDb));
      if (e.clipped) setClipped(true);
    }
    if (e.type === 'onset') hits.current++;
  });
  useEffect(() => () => sim.ask(null), []);
  const heard = phase === 'play' && peak > (noise ?? -66) + 15;
  const good = heard && !clipped && peak > -30;
  const next = (): void => props.onDone(noise ?? -66);
  useKeys({ n: phase === 'play' ? next : () => void measure(), r: () => void measure() });

  return (
    <div className="stack">
      <h1>{phase === 'ready' ? 'First, Silence' : phase === 'quiet' ? 'Shhh… Listening to Nothing' : 'Now Strum as Hard as You Ever Would'}</h1>
      {phase === 'ready' && <p className="big soft">Turn the guitar’s volume knob all the way up. Lay your hand across the strings so nothing rings.</p>}
      {phase === 'ready' && <div><Button kind="main" hotkey="N" onClick={() => void measure()}>Measure the Silence</Button></div>}
      {phase === 'play' && (
        <>
          {noise !== null && noise > -48 && (
            <Notice kind="warn">There’s a lot of hum ({noise.toFixed(0)} dB). Move away from screens and chargers, turn the guitar a little, or try another cable.</Notice>
          )}
          {!heard && <p className="big soft">Waiting for a strum.</p>}
          {clipped && <Notice kind="bad"><b>Too Loud, It’s Distorting.</b> Turn the gain knob on your interface down, then press R.</Notice>}
          {heard && !clipped && peak <= -30 && <Notice kind="warn"><b>That’s Very Quiet.</b> Turn the gain up until a hard strum almost lights the clip light.</Notice>}
          {good && <Notice kind="good"><b>Good Level.</b> Loudest strum {peak.toFixed(0)} dB, background {noise?.toFixed(0)} dB.</Notice>}
          <div className="row">
            <Button kind={good ? 'main' : undefined} hotkey="N" onClick={next}>Next: Tune</Button>
            <Button kind="quiet" hotkey="R" onClick={() => void measure()}>Measure Again</Button>
          </div>
        </>
      )}
    </div>
  );
}

function TuneStep(props: { onDone: () => void }): ReactNode {
  const [all, setAll] = useState(false);
  useKeys({ n: props.onDone });
  return (
    <>
      <TunerView onAllTuned={() => setAll(true)} />
      <div className="row" style={{ justifyContent: 'center' }}>
        <Button kind={all ? 'main' : undefined} hotkey="N" onClick={props.onDone}>{all ? 'All in Tune. Next' : 'Skip'}</Button>
      </div>
    </>
  );
}

const PROBLEM: Record<PluckProblem, string> = {
  'wrong-pitch': 'That sounded like another string, or it’s out of tune.',
  'too-short': 'That stopped early. Let it ring for two seconds.',
  'too-quiet': 'I could barely hear that. Pick a bit harder.',
  clipped: 'That was too loud and distorted. Turn the gain down a little.',
};

function StringsStep(props: { noise: number; onDone: () => void }): ReactNode {
  const app = useApp();
  const [at, setAt] = useState({ string: 0, take: 0 });
  const [say, setSay] = useState('');
  const plucks = useRef<PluckMeasurement[][]>([[], [], [], [], [], []]);
  const mutes = useRef<number[]>([]);
  const muteTries = useRef(0);
  const finish = props.onDone;
  const muted = at.take === 3;

  const advance = useCallback(async (string: number) => {
    muteTries.current = 0;
    if (string < 5) {
      setAt({ string: string + 1, take: 0 });
      return;
    }
    const profile = assembleProfile(audio.status.contextRate, props.noise, plucks.current, new Date().toISOString());
    if (mutes.current.length > 0) profile.mute = { residualDb: median(mutes.current) };
    if (app.profile?.palmMute) profile.palmMute = app.profile.palmMute;
    await actions.saveProfile(profile);
    finish();
  }, [app.profile, finish, props.noise]);

  useEffect(() => {
    const stop = new AbortController();
    const { string, take } = at;
    sim.ask({ kind: 'pluck', string, fret: 0, muted: take === 3 });
    const id = `cal-${string}-${take}-${Date.now()}`;
    const run = async (): Promise<void> => {
      if (take < 3) {
        const r = await audio.request({ type: 'calibrate-pluck', id, string }, 'pluck', stop.signal);
        if (!r.check.measurement) {
          const far = r.check.problem === 'wrong-pitch' && r.check.hz ? ` (${Math.round(centsBetween(r.check.hz, midiToHz(STRINGS[string].midi)))} cents away)` : '';
          setSay(PROBLEM[r.check.problem!] + far);
          setAt({ string, take });
          return;
        }
        plucks.current[string][take] = r.check.measurement;
        setSay(take < 2 ? 'Got it. Same again.' : 'Got it.');
        setAt({ string, take: take + 1 });
      } else {
        const r = await audio.request({ type: 'capture', id, seconds: 0.8, trigger: 'onset' }, 'captured', stop.signal);
        const open = plucks.current[string].reduce((a, p) => a + p.rmsDb, 0) / 3;
        const residual = measureMute(r.samples, r.onset ?? 0, r.sampleRate, open);
        if (residual > MUTE_OK_DB && muteTries.current++ < 2) {
          setSay('That one still rang. Rest a finger on the string, then pick it.');
          setAt({ string, take });
          return;
        }
        if (residual <= MUTE_OK_DB) mutes.current.push(residual);
        setSay('');
        await advance(string);
      }
    };
    run().catch((e: Error) => {
      if (e.name !== 'AbortError') setSay(e.message);
    });
    return () => stop.abort();
  }, [at, advance]);
  useEffect(() => () => sim.ask(null), []);

  const redo = (): void => {
    plucks.current[at.string] = [];
    setSay('');
    setAt({ string: at.string, take: 0 });
  };
  // A muted string can be too quiet to notice: let the player move on.
  const skipMute = (): void => void advance(at.string);
  useKeys({ r: redo, n: muted ? skipMute : undefined });

  const s = STRINGS[at.string];
  return (
    <div className="stack">
      <h1>{muted ? `Now Rest a Finger on the ${titleCase(s.name)} String and Pick It` : `Pick the ${titleCase(s.name)} String and Let It Ring`}</h1>
      <div className="also" role="status">{say || (muted ? 'It should just go “thud”.' : 'Nothing else touching, about two seconds each time.')}</div>
      <div className="pips" aria-label={`${at.take} of 3 Open Plucks Done`}>
        {[0, 1, 2].map((i) => <span key={i} className={`pip ${at.take > i ? 'on' : ''}`}>✓</span>)}
        <span className="soft">Then Once Muted</span>
      </div>
      <div className="strings">
        {STRINGS.map((x) => (
          <div key={x.index} className={`stringcard ${x.index < at.string ? 'ok' : ''} ${x.index === at.string ? 'on' : ''}`}>
            {x.letter}<small>{x.index < at.string ? '✓ Learned' : x.name.length > 1 ? titleCase(x.name.split(' ')[0]) : ''}</small>
          </div>
        ))}
      </div>
      <div className="row">
        <Button hotkey="R" onClick={redo}>Redo This String</Button>
        {muted && <Button kind="quiet" hotkey="N" onClick={skipMute}>Nothing to Hear, Move On</Button>}
      </div>
    </div>
  );
}

const CLICKS = 12;
const COUNT_IN = 4;
const BEAT = 60 / 84;

function TimingStep(props: { onDone: () => void }): ReactNode {
  const [phase, setPhase] = useState<'ready' | 'running' | 'result'>('ready');
  const [beat, setBeat] = useState(0);
  const [result, setResult] = useState<OffsetResult | null>(null);
  const onsets = useRef<number[]>([]);
  const lag = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useAudioEvents((e) => {
    if (e.type === 'onset') onsets.current.push(e.time);
  });
  useEffect(() => () => { timers.current.forEach(clearTimeout); sim.ask(null); }, []);

  const start = (): void => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    onsets.current = [];
    setResult(null);
    setPhase('running');
    const t0 = audio.time + 0.3;
    const times = Array.from({ length: COUNT_IN + CLICKS }, (_, i) => t0 + i * BEAT);
    times.forEach((t, i) => {
      click(audio, t, i % 4 === 0);
      timers.current.push(setTimeout(() => setBeat(i + 1), (t - audio.time) * 1000));
    });
    const clicks = times.slice(COUNT_IN);
    // The simulated player hears the click after the output delay, and is human about it.
    lag.current = audio.outputDelay;
    const notes: SimNote[] = clicks.map((t, i) => ({ time: t - t0 + lag.current + [4, -6, 9, 0, -9, 6, 2, -3, 7, -5, 1, -2][i % 12] / 1000, string: 3, fret: 0, duration: BEAT * 0.8 }));
    sim.ask({ kind: 'notes', notes, at: t0 });
    timers.current.push(
      setTimeout(() => {
        const r = estimateOffset(clicks, onsets.current);
        setResult(r);
        setPhase('result');
        sim.ask(null);
      }, (times[times.length - 1] - audio.time + 0.6) * 1000),
    );
  };
  const save = (): void => {
    if (!result) return;
    void actions.saveTiming({ offsetMs: result.offsetMs, spreadMs: result.spreadMs, taps: result.used, at: new Date().toISOString(), outputMs: lag.current * 1000 }).then(props.onDone);
  };
  useKeys({ n: phase === 'ready' ? start : phase === 'result' && result && result.used >= 5 ? save : undefined, r: start });

  return (
    <div className="stack">
      <h1>{phase === 'running' ? (beat <= COUNT_IN ? `Listen… ${beat || ''}` : 'Pick on Every Click') : phase === 'result' ? (result?.steady ? 'Nice and Steady' : 'Let’s Try That Again') : 'Play Along With the Clicks'}</h1>
      {phase === 'ready' && <p className="big soft">Four clicks to count you in, then pick any open string on each of the next twelve. This measures the delay of your setup so it’s never held against you.</p>}
      {phase === 'running' && (
        <div className="pips">{Array.from({ length: CLICKS }, (_, i) => <span key={i} className={`pip ${beat - COUNT_IN > i ? 'on' : ''}`} style={{ width: '1.6rem', height: '1.6rem', fontSize: '0.9rem' }}>✓</span>)}</div>
      )}
      {phase === 'result' && result && (
        result.used < 5 ? <Notice kind="warn">I only caught {result.used} of {CLICKS} notes. Pick one string, clearly, on each click.</Notice>
        : result.steady ? <Notice kind="good"><b>Your setup runs {Math.abs(result.offsetMs).toFixed(0)} ms {result.offsetMs >= 0 ? 'late' : 'early'}.</b> I’ll allow for that everywhere. You were within {result.spreadMs.toFixed(0)} ms of the beat.</Notice>
        : <Notice kind="warn">Your notes were {result.spreadMs.toFixed(0)} ms apart from each other on average, so the result is shaky. One more go will help.</Notice>
      )}
      <div className="row">
        {phase === 'ready' && <Button kind="main" hotkey="N" onClick={start}>Start the Clicks</Button>}
        {phase === 'result' && result && result.used >= 5 && <Button kind={result.steady ? 'main' : undefined} hotkey="N" onClick={save}>{result.steady ? 'Save' : 'Use It Anyway'}</Button>}
        {phase !== 'ready' && <Button hotkey="R" onClick={start}>Again</Button>}
        {phase === 'ready' && <Button kind="quiet" onClick={props.onDone}>Skip</Button>}
      </div>
    </div>
  );
}
