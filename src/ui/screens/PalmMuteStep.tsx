import { useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, audio, useApp } from '../../app/state';
import { sim } from '../../app/sim';
import { buildPalmMute } from '../../engine/calibrate';
import { STRINGS, fretMidi, midiToHz } from '../../engine/music';
import { measureMuting, type MuteMeasure } from '../../engine/technique';
import { Button, Notice, useKeys } from '../bits';
import { go } from '../route';
import { titleCase } from '../title';

const LOW = [0, 1, 2];

/** Records open and palm-muted notes on the three thick strings, so mutes are judged by this player's own sound. */
export function PalmMuteStep(props: { onDone: () => void }): ReactNode {
  const app = useApp();
  const [take, setTake] = useState({ n: 0, retry: 0 });
  const [say, setSay] = useState('');
  const [result, setResult] = useState<'good' | 'alike' | null>(null);
  const open = useRef<MuteMeasure[]>([]);
  const muted = useRef<MuteMeasure[]>([]);
  const total = LOW.length * 2;
  const string = LOW[take.n % LOW.length];
  const palm = take.n >= LOW.length;
  const running = !!app.profile && result === null;

  useEffect(() => {
    if (!running) return;
    const stop = new AbortController();
    sim.ask({ kind: 'pluck', string, fret: 0, palmMute: palm });
    audio.request({ type: 'capture', id: `palm-${Date.now()}`, seconds: 0.5, trigger: 'onset' }, 'captured', stop.signal).then((r) => {
      const m = measureMuting(r.samples, r.sampleRate, r.onset ?? 0, 0.3, midiToHz(fretMidi(string, 0)));
      if (!m) {
        setSay('I couldn’t hear that clearly. Once more.');
        setTake({ n: take.n, retry: take.retry + 1 });
        return;
      }
      (palm ? muted : open).current.push(m);
      setSay('Got it.');
      if (take.n + 1 < total) {
        setTake({ n: take.n + 1, retry: 0 });
        return;
      }
      const p = buildPalmMute(open.current, muted.current);
      sim.ask(null);
      if (!p) setResult('alike');
      else void actions.saveProfile({ ...app.profile!, palmMute: p }).then(() => setResult('good'));
    }).catch((e: Error) => {
      if (e.name !== 'AbortError') setSay(e.message);
    });
    return () => stop.abort();
  }, [take, running]);
  useEffect(() => () => sim.ask(null), []);

  const again = (): void => {
    open.current = [];
    muted.current = [];
    setSay('');
    setResult(null);
    setTake((t) => ({ n: 0, retry: t.retry + 1 }));
  };
  useKeys({ n: result === 'good' ? props.onDone : undefined, r: again });

  if (!app.profile) {
    return (
      <div className="stack">
        <h1>Your Strings First</h1>
        <p className="big soft">Palm mutes are compared with your open strings, so do step 3 before this one.</p>
        <div><Button kind="main" onClick={() => go('/calibrate/strings')}>Go to Step 3</Button></div>
      </div>
    );
  }
  return (
    <div className="stack">
      <h1>{result ? (result === 'good' ? 'I Know Your Palm Mute Now' : 'Those Two Sounded the Same') : palm ? `Palm-Mute the ${titleCase(STRINGS[string].name)} String` : `Pick the ${titleCase(STRINGS[string].name)} String, Open and Ringing`}</h1>
      {!result && <div className="also" role="status">{say || (palm ? 'Side of your picking hand on the strings, right at the bridge.' : 'Three strings open, then the same three muted.')}</div>}
      {!result && (
        <div className="pips" aria-label={`${take.n} of ${total} Done`}>
          {Array.from({ length: total }, (_, i) => <span key={i} className={`pip ${take.n > i ? 'on' : ''}`}>✓</span>)}
          <span className="soft">{palm ? 'Muted' : 'Open'}</span>
        </div>
      )}
      {result === 'good' && <Notice kind="good">Palm mutes will be judged by the difference you just showed me.</Notice>}
      {result === 'alike' && <Notice kind="warn">The muted notes rang almost as long as the open ones. Move your hand a little towards the neck, so it really touches the strings, and try again.</Notice>}
      <div className="row">
        {result === 'good' && <Button kind="main" hotkey="N" onClick={props.onDone}>Done</Button>}
        <Button hotkey="R" onClick={again}>Start Over</Button>
        {result !== 'good' && <Button kind="quiet" onClick={props.onDone}>Skip</Button>}
      </div>
    </div>
  );
}
