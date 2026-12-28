import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import { sim } from '../../app/sim';
import { chordNotes, playNotes } from '../../audio/sounds';
import { tipsFor } from '../../coach/advice';
import { CLEAN_IN_A_ROW, DRILL_PICKS, startDoctor, step, type DoctorEvent, type DoctorState } from '../../coach/doctor';
import { recordChordPass, recordFailure } from '../../coach/weakspots';
import type { StringState } from '../../engine/chord';
import { CHORDS, CHORD_ORDER, STRINGS } from '../../engine/music';
import { Button, ChordDiagram, Notice, useAudioEvents, useKeys } from '../bits';
import { TuneFirst } from '../TuneFirst';
import { go } from '../route';
import { headline } from '../title';

const PHASES: { ids: DoctorState['phase'][]; name: string }[] = [
  { ids: ['strum'], name: 'Strum' },
  { ids: ['pick'], name: 'Find It' },
  { ids: ['fix'], name: 'Fix It' },
  { ids: ['drill'], name: 'Drill' },
  { ids: ['retest', 'passed'], name: 'Retest' },
];

/** A ringing note keeps most of its level for the first 0.4 s; a choked one drops far more. */
const RING_DROP_DB = 15;
/** Gone within 0.15 s: a thud, even if a pitch could just be made out. */
const THUD_DROP_DB = 13;

export function Doctor(props: { chord: string }): ReactNode {
  const id = CHORDS[props.chord] ? props.chord : 'Em';
  const chord = CHORDS[id];
  const app = useApp();
  const status = useInputStatus();
  const [s, setS] = useState<DoctorState>(() => startDoctor(id));
  const [listening, setListening] = useState(false);
  const [paused, setPaused] = useState(false);
  const state = useRef(s);
  state.current = s;
  const pending = useRef<{ time: number; midi: number | null } | null>(null);
  const muteUntil = useRef(0);

  useEffect(() => {
    setS(startDoctor(id));
    setListening(false);
  }, [id]);

  const strumming = s.phase === 'strum' || s.phase === 'retest';
  const picking = s.phase === 'pick' || s.phase === 'drill' || s.phase === 'fix';

  useEffect(() => {
    audio.command({ type: 'chord', frets: strumming && !paused ? [...chord.frets] : null });
    return () => audio.command({ type: 'chord', frets: null });
  }, [strumming, paused, chord, status.state]);

  const send = useCallback(
    (e: DoctorEvent): void => {
      const before = state.current;
      const after = step(before, e);
      state.current = after;
      setS(after);
      if (e.type === 'chord' && after.strums > before.strums) {
        void actions.updateProgress((p) => ({ ...p, chords: { ...p.chords, [id]: { ...p.chords[id], passes: p.chords[id]?.passes ?? 0, strums: (p.chords[id]?.strums ?? 0) + 1 } } }));
      }
      const fresh = after.confirmed.filter((x) => !before.confirmed.includes(x));
      if (fresh.length > 0) {
        void actions.updateProgress((p) => ({ ...p, weakSpots: fresh.reduce((w, x) => recordFailure(w, id, x, new Date()), p.weakSpots) }));
      }
      if (after.phase === 'passed' && before.phase !== 'passed') {
        void actions.updateProgress((p) => ({
          ...p,
          // A string that failed today still needs to prove itself on another day.
          weakSpots: after.confirmed.length > 0 ? p.weakSpots : recordChordPass(p.weakSpots, id, new Date()),
          chords: { ...p.chords, [id]: { strums: p.chords[id]?.strums ?? 0, passes: (p.chords[id]?.passes ?? 0) + 1, lastPass: new Date().toISOString() } },
        }));
      }
    },
    [id],
  );

  // Tell the simulated guitarist what we are waiting for, after every answer.
  useEffect(() => {
    if (paused) sim.ask(null);
    else if (strumming) sim.ask({ kind: 'strum', frets: chord.frets, name: id });
    else if (s.phase === 'pick' && s.asking !== null) sim.ask({ kind: 'pluck', string: s.asking, fret: chord.frets[s.asking]! });
    else if ((s.phase === 'drill' || s.phase === 'fix') && s.patient !== null) sim.ask({ kind: 'pluck', string: s.patient, fret: chord.frets[s.patient]! });
    else sim.ask(null);
  }, [s, paused, strumming, chord, id]);
  useEffect(() => () => sim.ask(null), []);

  useAudioEvents((e) => {
    if (paused || e.type === 'level') return;
    if (e.type === 'strum') setListening(true);
    if (e.type === 'chord') {
      setListening(false);
      if (strumming) {
        muteUntil.current = e.time + e.analysisDelay + 0.1;
        send({ type: 'chord', reading: e.reading });
      }
    }
    if (!picking) return;
    if (e.type === 'note' && e.note.time > muteUntil.current) pending.current = { time: e.note.time, midi: e.note.kind === 'note' ? e.note.midi : null };
    if (e.type === 'ring' && pending.current && Math.abs(pending.current.time - e.time) < 0.02) {
      const p = pending.current;
      pending.current = null;
      const midi = e.earlyDropDb > THUD_DROP_DB ? null : p.midi;
      send({ type: 'pick', midi, rings: midi !== null && e.dropDb < RING_DROP_DB });
    }
  });

  const demo = (): void => {
    if (!audio.ctx) return;
    playNotes(audio, chordNotes(chord, 0, { duration: 2 }));
  };
  const index = CHORD_ORDER.indexOf(id as (typeof CHORD_ORDER)[number]);
  const nextChord = CHORD_ORDER[(index + 1) % CHORD_ORDER.length];
  const retry = (): void => send({ type: 'retry' });
  const next = (): void => {
    if (s.phase === 'passed') go(`/doctor/${nextChord}`);
    else send({ type: 'next' });
  };
  useKeys({
    r: retry,
    n: next,
    t: s.phase === 'fix' ? () => send({ type: 'another-tip' }) : undefined,
    p: () => setPaused(!paused),
    space: () => setPaused(!paused),
    h: demo,
    ...Object.fromEntries(CHORD_ORDER.map((c, i) => [String(i + 1), () => go(`/doctor/${c}`)])),
  });

  if (status.state !== 'on') {
    return (
      <main className="screen">
        <h1>Chord Doctor</h1>
        <Notice kind="warn">I need to hear your guitar first.</Notice>
        <div><Button kind="main" onClick={() => (app.settings.input ? void actions.startInput() : go('/setup'))}>{app.settings.input ? 'Start Listening' : 'Connect Guitar'}</Button></div>
      </main>
    );
  }

  const marks: (StringState | null)[] =
    s.phase === 'pick' || s.phase === 'fix' || s.phase === 'drill'
      // What the strum showed stays up until picking the string on its own says otherwise.
      ? s.picks.map((p, i) => (chord.frets[i] === null ? null : p === null ? s.marks[i] : p === 'rings' ? 'ringing' : p === 'short' ? 'weak' : 'dead'))
      : s.strums > 0 ? s.marks : s.marks.map(() => null);
  const tips = s.patient !== null ? tipsFor(chord, s.patient) : [];

  return (
    <main className="screen">
      <div className="row spread">
        <div className="seg">
          {CHORD_ORDER.map((c, i) => <Button key={c} small on={c === id} onClick={() => go(`/doctor/${c}`)} hotkey={String(i + 1)}>{c}</Button>)}
        </div>
        <div className="steps" aria-label="Progress">
          {PHASES.map((p) => <span key={p.name} className={`stepname ${p.ids.includes(s.phase) ? 'on' : ''}`}>{p.name}</span>)}
        </div>
      </div>
      <TuneFirst />
      {!app.profile && (
        <Notice kind="warn">
          I haven’t learned your guitar yet, so I’ll make more mistakes. <Button small onClick={() => go('/calibrate')}>Calibrate, 3 Minutes</Button>
        </Notice>
      )}
      <div className="doctor">
        <ChordDiagram chord={chord} marks={marks} asking={s.phase === 'pick' ? s.asking : s.phase === 'drill' || s.phase === 'fix' ? s.patient : null} label={`${chord.name}: ${chord.frets.map((f) => f ?? 'x').join(' ')}`} />
        <div className="side">
          <div className={`say ${s.phase === 'passed' ? 'good' : ''}`} role="status" data-testid="say">{headline(paused ? 'Paused' : listening ? 'Listening…' : s.message)}</div>
          <div className="also" data-testid="also">{paused ? 'Press P to go on.' : s.detail}</div>
          {strumming && (
            <div className="pips" aria-label={`${s.clean} of ${CLEAN_IN_A_ROW} Clean Strums`}>
              {Array.from({ length: CLEAN_IN_A_ROW }, (_, i) => <span key={i} className={`pip ${s.clean > i ? 'on' : ''}`}>✓</span>)}
              <span className="soft">Clean in a Row</span>
            </div>
          )}
          {s.phase === 'fix' && tips.length > 0 && (
            <>
              <div className="tip"><div className="soft small">Something to Try</div>{tips[s.tip].text}</div>
              <div className="row">
                <Button kind="main" hotkey="N" onClick={next}>Drill the {STRINGS[s.patient!].name} String</Button>
                <Button hotkey="T" onClick={() => send({ type: 'another-tip' })}>Another Idea</Button>
              </div>
            </>
          )}
          {s.phase === 'drill' && (
            <>
              <div className="pips" aria-label={`${s.drill} of ${DRILL_PICKS} Good Picks`}>
                {Array.from({ length: DRILL_PICKS }, (_, i) => <span key={i} className={`pip ${s.drill > i ? 'on' : ''}`}>✓</span>)}
              </div>
              {!s.detail && <div className="tip"><div className="soft small">Something to Try</div>{tips[s.tip].text}</div>}
            </>
          )}
          {s.phase === 'pick' && (
            <div><Button hotkey="N" onClick={() => send({ type: 'silent' })}>It Made No Sound</Button></div>
          )}
          {s.phase === 'passed' && (
            <div className="row">
              <Button kind="main" hotkey="N" onClick={next}>Next: {nextChord}</Button>
            </div>
          )}
          <div className="row tight" style={{ marginLeft: '-0.8rem' }}>
            <Button small kind="quiet" hotkey="H" onClick={demo}>Hear It</Button>
            <Button small kind="quiet" hotkey="R" onClick={retry}>Start Over</Button>
            <Button small kind="quiet" hotkey="P" onClick={() => setPaused(!paused)}>{paused ? 'Go On' : 'Pause'}</Button>
            {s.phase === 'drill' && <Button small kind="quiet" hotkey="N" onClick={next}>Skip the Drill</Button>}
          </div>
          <p className="soft small">I hear notes, not fingers. When I name a string, I mean its note is missing from the sound.</p>
        </div>
      </div>
    </main>
  );
}
