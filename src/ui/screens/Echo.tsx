import { useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import { sim } from '../../app/sim';
import { SYNTH_SOUNDS, Synth, type SynthSound } from '../../audio/synth';
import { ALL_NOTES_OFF, Echo as EchoLogic, midiBytes, type EchoMessage } from '../../engine/echo';
import { quantile } from '../../engine/fft';
import { fretMidi, noteName } from '../../engine/music';
import { Button, Notice, useAudioEvents, useKeys } from '../bits';
import { go } from '../route';

type Midi = { state: 'off' | 'asking' | 'denied' | 'unsupported' } | { state: 'on'; access: MIDIAccess };

/** Plays the single notes you play back through a synth, and out to MIDI. */
export function Echo(): ReactNode {
  const app = useApp();
  const status = useInputStatus();
  const [on, setOn] = useState(false);
  const [sound, setSound] = useState<SynthSound>('lead');
  const [shift, setShift] = useState(0);
  const [midi, setMidi] = useState<Midi>({ state: 'midi' in navigator || 'requestMIDIAccess' in navigator ? 'off' : 'unsupported' });
  const [port, setPort] = useState('');
  const [, setPorts] = useState(0);
  const [heard, setHeard] = useState<{ midi: number; lag: number; at: number } | null>(null);
  const [lags, setLags] = useState<number[]>([]);
  const logic = useRef(new EchoLogic());
  const synth = useRef<Synth | null>(null);
  const output = midi.state === 'on' && port ? midi.access.outputs.get(port) : undefined;
  const ready = status.state === 'on';

  const send = (messages: EchoMessage[]): void => {
    for (const m of messages) {
      if (output) output.send(midiBytes(m));
      if (m.type === 'off') synth.current?.off();
      else {
        if (!output) synth.current?.on(m.midi, m.velocity);
        // What you hear: from picking the string to the synth leaving the speakers.
        const lag = (audio.time - m.playedAt) * 1000 + (output ? 0 : status.outputLatency * 1000);
        setHeard({ midi: m.midi, lag, at: m.playedAt });
        setLags((all) => [...all, lag].slice(-50));
      }
    }
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  useAudioEvents((e) => {
    if (on) send(logic.current.handle(e));
  });
  useEffect(() => {
    logic.current.options = { ...logic.current.options, shift };
  }, [shift]);
  useEffect(() => {
    if (synth.current) synth.current.sound = sound;
  }, [sound]);
  // Never leave a note hanging, here or on whatever listens to the MIDI port.
  useEffect(() => {
    if (!on) return;
    synth.current ??= new Synth(audio.ctx!, audio.master!);
    synth.current.sound = sound;
    return () => sendRef.current(logic.current.stop());
  }, [on]);
  useEffect(() => () => output?.send(ALL_NOTES_OFF), [output]);

  // Something for the simulated guitar to play.
  const step = useRef(0);
  useEffect(() => {
    if (!on) return;
    const [string, fret] = [[2, 0], [2, 2], [3, 0], [3, 2], [4, 1], [3, 0], [1, 2], [0, 3]][step.current++ % 8];
    sim.ask({ kind: 'pluck', string, fret });
    return () => sim.ask(null);
  }, [on, heard?.at]);

  const askMidi = async (): Promise<void> => {
    setMidi({ state: 'asking' });
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      access.onstatechange = () => setPorts((n) => n + 1);
      setMidi({ state: 'on', access });
      setPort([...access.outputs.keys()][0] ?? '');
    } catch {
      setMidi({ state: 'denied' });
    }
  };
  const toggle = (): void => {
    if (!ready) void (app.settings.input ? actions.startInput() : go('/setup'));
    else setOn(!on);
  };
  useKeys({ space: toggle });
  const outputs = midi.state === 'on' ? [...midi.access.outputs.values()] : [];

  return (
    <main className="screen">
      <div className="row"><h1>Echo Mode</h1><span className="badge warn">Experimental</span></div>
      <p className="big soft">Play single notes. A synth answers with the same ones.</p>
      <div className="echo" aria-live="off">
        <b data-testid="echo-note">{heard ? noteName(heard.midi) : '–'}</b>
        <span className="soft" data-testid="echo-lag">{heard ? `${Math.round(heard.lag)} ms After You Picked It` : on ? 'Play a Note.' : 'Off'}</span>
        {lags.length > 4 && <span className="soft small">Typically {Math.round(quantile(lags, 0.5))} ms</span>}
      </div>
      <div className="row">
        <Button kind="main" hotkey="Space" onClick={toggle}>{!ready ? 'Start Listening' : on ? 'Stop' : 'Start Echo'}</Button>
        <label className="check">Sound
          <select value={sound} onChange={(e) => setSound(e.target.value as SynthSound)} disabled={!!output}>
            {Object.entries(SYNTH_SOUNDS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="check">Octave
          <select value={shift} onChange={(e) => setShift(Number(e.target.value))}>
            <option value={12}>One Up</option><option value={0}>As Played</option><option value={-12}>One Down</option>
          </select>
        </label>
        {midi.state === 'on' ? (
          <label className="check">MIDI Out
            <select value={port} onChange={(e) => setPort(e.target.value)}>
              <option value="">None, Use the Synth Here</option>
              {outputs.map((o) => <option key={o.id} value={o.id}>{o.name ?? o.id}</option>)}
            </select>
          </label>
        ) : midi.state !== 'unsupported' && <Button onClick={() => void askMidi()} disabled={midi.state === 'asking'}>Send to a MIDI Instrument</Button>}
      </div>
      {midi.state === 'on' && outputs.length === 0 && <Notice kind="warn">No MIDI instrument found. Connect one and it will show up in the list.</Notice>}
      {midi.state === 'denied' && <Notice kind="warn">Chrome didn’t allow MIDI. You can change that under the icon left of the address, then try again. The synth here works without it.</Notice>}
      {midi.state === 'unsupported' && <Notice>This browser can’t send MIDI. The synth here works without it.</Notice>}
      <Notice kind="warn"><b>Wear Headphones.</b> Through speakers, the synth can get back into your guitar and set off new notes.</Notice>
      <Notice><b>Low Notes Lag Most.</b> A low E moves only 82 times a second, so it takes longer to tell which note it is than on the thin strings. Chords don’t work here: one note at a time ({noteName(fretMidi(0, 0))} and up).</Notice>
    </main>
  );
}
