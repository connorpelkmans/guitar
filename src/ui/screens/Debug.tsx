import { useEffect, useRef, useState, type ReactNode } from 'react';
import { audio, useApp, useInputStatus } from '../../app/state';
import type { ChordReading } from '../../engine/chord';
import { quantile } from '../../engine/fft';
import { CHORDS, CHORD_ORDER, STRINGS, noteName } from '../../engine/music';
import type { NoteEvent } from '../../engine/notes';
import { Button, ChordDiagram, STATE_LOOK, useAudioEvents, useKeys } from '../bits';
import { sim } from '../../app/sim';

interface Heard {
  note: NoteEvent;
  endToEnd: number;
}

const q = (v: number[], p: number): string => (v.length ? `${quantile(v, p).toFixed(0)} ms` : '–');

/** Live view of everything the detector reports, with both kinds of delay measured separately. */
export function Debug(): ReactNode {
  const status = useInputStatus();
  const app = useApp();
  const [level, setLevel] = useState({ rms: -90, peak: -90 });
  const [pitch, setPitch] = useState<{ hz: number; midi: number; cents: number; clarity: number } | null>(null);
  const [notes, setNotes] = useState<Heard[]>([]);
  const [chordId, setChordId] = useState('G');
  const [chord, setChord] = useState<{ reading: ChordReading; computeMs: number; endToEnd: number } | null>(null);
  const delays = useRef({ analysis: [] as number[], total: [] as number[] });

  useEffect(() => {
    audio.command({ type: 'tuner', on: true });
    return () => audio.command({ type: 'tuner', on: false });
  }, []);
  useEffect(() => {
    audio.command({ type: 'chord', frets: [...CHORDS[chordId].frets] });
    sim.ask({ kind: 'strum', frets: CHORDS[chordId].frets, name: chordId });
    setChord(null);
    return () => {
      audio.command({ type: 'chord', frets: null });
      sim.ask(null);
    };
  }, [chordId]);

  useAudioEvents((e) => {
    if (e.type === 'level') setLevel({ rms: e.rmsDb, peak: e.peakDb });
    else if (e.type === 'pitch') setPitch(e);
    else if (e.type === 'note') {
      // Drawn on the next frame: that is when a player could react to it.
      requestAnimationFrame(() => {
        const endToEnd = (audio.time - e.note.time) * 1000;
        const d = delays.current;
        d.analysis = [...d.analysis, e.note.analysisDelay * 1000].slice(-200);
        d.total = [...d.total, endToEnd].slice(-200);
        setNotes((n) => [{ note: e.note, endToEnd }, ...n].slice(0, 14));
      });
    } else if (e.type === 'chord') {
      requestAnimationFrame(() => setChord({ reading: e.reading, computeMs: e.computeMs, endToEnd: (audio.time - e.time) * 1000 }));
    }
  });
  const reset = (): void => {
    delays.current = { analysis: [], total: [] };
    setNotes([]);
    setChord(null);
  };
  useKeys({ r: reset });

  const d = delays.current;
  const marks = STRINGS.map((s) => chord?.reading.strings.find((x) => x.string === s.index)?.state ?? null);
  return (
    <main className="screen">
      <div className="row spread">
        <h1>Debug View</h1>
        <Button hotkey="R" onClick={reset}>Clear</Button>
      </div>
      <div className="panel">
        <table>
          <tbody>
            <tr><th>Input</th><td>{status.label || 'none'}, channel {status.channel + 1} of {status.channels}, {status.contextRate} Hz{status.deviceRate ? ` (device ${status.deviceRate} Hz)` : ''}</td></tr>
            <tr><th>Chrome Processing</th><td>{status.kind !== 'device' ? 'not used' : status.processingStuck.length ? `STILL ON: ${status.processingStuck.join(', ')}` : 'all off (checked with getSettings)'}</td></tr>
            <tr><th>Level</th><td className="num">{level.rms.toFixed(1)} dB RMS, {level.peak.toFixed(1)} dB peak, noise floor {(app.profile?.noiseFloorDb ?? -66).toFixed(0)} dB</td></tr>
            <tr><th>Pitch</th><td className="num">{pitch ? `${pitch.hz.toFixed(2)} Hz, ${noteName(pitch.midi)} ${pitch.cents >= 0 ? '+' : ''}${pitch.cents.toFixed(0)} cents, clarity ${pitch.clarity.toFixed(2)}` : '–'}</td></tr>
            <tr><th>Profile</th><td>{app.profile ? `calibrated ${new Date(app.profile.createdAt).toLocaleString()}` : 'generic (not calibrated)'}; timing offset {app.timing ? `${app.timing.offsetMs.toFixed(0)} ms` : 'not measured'}</td></tr>
            <tr><th>Analysis Delay</th><td className="num">median {q(d.analysis, 0.5)}, 95% under {q(d.analysis, 0.95)}: sound the detector needs before it can decide</td></tr>
            <tr><th>End-to-End Delay</th><td className="num" data-testid="e2e-delay">median {q(d.total, 0.5)}, 95% under {q(d.total, 0.95)}: from the note reaching Chrome to the screen. Your interface adds its own {status.inputLatency ? `(it reports ${(status.inputLatency * 1000).toFixed(0)} ms)` : 'delay on top'}.</td></tr>
          </tbody>
        </table>
      </div>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="panel grow scroll">
          <h2>Notes</h2>
          <table>
            <thead><tr><th>Time</th><th>Heard</th><th className="r">Cents</th><th className="r">Confidence</th><th className="r">Level</th><th className="r">Analysis</th><th className="r">End to End</th></tr></thead>
            <tbody>
              {notes.map((h) => (
                <tr key={h.note.time}>
                  <td className="num">{h.note.time.toFixed(2)}</td>
                  <td><b>{h.note.kind === 'note' ? noteName(h.note.midi) : 'No Clear Pitch'}</b></td>
                  <td className="r">{h.note.kind === 'note' ? h.note.cents.toFixed(0) : ''}</td>
                  <td className="r">{h.note.confidence.toFixed(2)}</td>
                  <td className="r">{h.note.levelDb.toFixed(0)}</td>
                  <td className="r">{(h.note.analysisDelay * 1000).toFixed(0)} ms</td>
                  <td className="r">{h.endToEnd.toFixed(0)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
          {notes.length === 0 && <p className="soft">Play something.</p>}
        </div>
        <div className="panel" style={{ width: '25rem' }}>
          <div className="row tight spread">
            <h2>Chords</h2>
            <div className="seg">{CHORD_ORDER.map((id) => <Button small key={id} on={id === chordId} onClick={() => setChordId(id)}>{id}</Button>)}</div>
          </div>
          <ChordDiagram chord={CHORDS[chordId]} marks={marks} label={`${chordId} Chord Check`} />
          {chord && (
            <table>
              <tbody>
                {chord.reading.strings.map((s) => (
                  <tr key={s.string}><td>{STRINGS[s.string].name}</td><td style={{ color: STATE_LOOK[s.state].color }}>{s.state}</td><td className="r">silent {(s.absent * 100).toFixed(0)}%</td><td className="r">{s.relativeDb.toFixed(1)} dB</td></tr>
                ))}
                <tr><td colSpan={4} className="soft">{chord.reading.status}; computed in {chord.computeMs.toFixed(0)} ms, shown {chord.endToEnd.toFixed(0)} ms after the strum{chord.reading.extras.length ? `; also heard ${chord.reading.extras.map((x) => x.name).join(', ')}` : ''}</td></tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
    </main>
  );
}
