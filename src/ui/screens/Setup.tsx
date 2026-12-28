import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import type { DeviceInfo } from '../../audio/engine';
import { Button, Notice, useKeys } from '../bits';
import { go } from '../route';

const NAMES: Record<string, string> = {
  echoCancellation: 'echo cancellation',
  noiseSuppression: 'noise suppression',
  autoGainControl: 'automatic gain',
};

function Channels(): ReactNode {
  const status = useInputStatus();
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    const id = setInterval(() => setPeaks([...audio.channelPeaks]), 80);
    return () => clearInterval(id);
  }, []);
  const count = Math.max(status.channels, peaks.length, 1);
  const loudest = peaks.length > 1 ? peaks.indexOf(Math.max(...peaks)) : -1;
  const hint = loudest >= 0 && loudest !== status.channel && peaks[loudest] > 0.02 && peaks[loudest] > (peaks[status.channel] ?? 0) * 4;
  const pick = (c: number): void => {
    audio.setChannel(c);
    const input = { kind: 'device' as const, deviceId: status.deviceId, label: status.label, channel: c };
    void actions.updateSettings({ input });
  };
  return (
    <div className="stack tight">
      <h2>Which Input Is the Guitar On?</h2>
      <p className="soft">Play a string. Pick the row that moves. Inputs are never mixed together.</p>
      {Array.from({ length: count }, (_, c) => {
        const db = 20 * Math.log10((peaks[c] ?? 0) + 1e-6);
        const w = Math.max(0, Math.min(1, (db + 60) / 60));
        return (
          <div className="channel" key={c}>
            <b>Input {c + 1}</b>
            <div className="track"><i style={{ transform: `scaleX(${w})` }} /></div>
            <Button small on={status.channel === c} onClick={() => pick(c)}>{status.channel === c ? 'Using This' : 'Use This'}</Button>
          </div>
        );
      })}
      {hint && <Notice kind="warn">The sound is on input {loudest + 1}, but I’m listening to input {status.channel + 1}.</Notice>}
      {count === 1 && status.kind === 'device' && (
        <p className="soft small">Chrome sees one channel on this device. If your interface has two and the guitar is on input 2, check that the interface isn’t set to mono in your system’s sound settings.</p>
      )}
    </div>
  );
}

const AMPS = [{ id: 'off', name: 'Off' }, { id: 'clean', name: 'Clean' }, { id: 'crunch', name: 'Crunch' }, { id: 'distortion', name: 'Distortion' }] as const;

export function Setup(): ReactNode {
  const app = useApp();
  const amp = app.settings.amp;
  const status = useInputStatus();
  const [devices, setDevices] = useState<DeviceInfo[]>([]);

  const refresh = useCallback(async () => setDevices(await audio.listDevices()), []);
  useEffect(() => {
    void refresh();
    navigator.mediaDevices.addEventListener('devicechange', refresh);
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh);
  }, [refresh, status.state]);

  const useDevice = async (id: string | undefined, label: string): Promise<void> => {
    // Coming back to a device keeps the channel that was chosen for it.
    const saved = app.settings.input;
    const channel = saved?.kind === 'device' && saved.deviceId === id ? saved.channel : 0;
    await audio.openDevice(id, channel);
    if (audio.status.state !== 'on') return;
    await actions.updateSettings({ input: { kind: 'device', deviceId: audio.status.deviceId, label: audio.status.label || label, channel } });
    await refresh();
  };
  const useSim = async (): Promise<void> => {
    await audio.useSim();
    await actions.updateSettings({ input: { kind: 'sim', deviceId: 'sim', label: 'Simulated Guitar', channel: 0 } });
  };
  const on = status.state === 'on';
  const real = on && status.kind === 'device';
  const labelled = devices.some((d) => d.id && !/^Input \d+$/.test(d.label));
  useKeys({ n: on ? () => go(app.profile ? '/' : '/calibrate') : undefined });

  return (
    <main className="screen">
      <h1>Connect Your Guitar</h1>
      <div className="stack">
        {!labelled && (
          <div className="row">
            <Button kind={on ? undefined : 'main'} onClick={() => void useDevice(undefined, '')}>Use My Audio Interface</Button>
            <span className="soft">Chrome will ask to use your microphone. That’s your interface.</span>
          </div>
        )}
        <div className="list">
        {labelled && devices.map((d) => (
          <button key={d.id} className={`item ${real && status.deviceId === d.id ? 'next' : ''}`} onClick={() => void useDevice(d.id, d.label)}>
            <span className="tick" aria-hidden>{real && status.deviceId === d.id ? '●' : '○'}</span>
            <span><b>{d.label}</b></span>
            <span className="soft">{real && status.deviceId === d.id ? 'Listening' : 'Use'}</span>
          </button>
        ))}
        <button className={`item ${on && status.kind === 'sim' ? 'next' : ''}`} onClick={() => void useSim()}>
          <span className="tick" aria-hidden>{on && status.kind === 'sim' ? '●' : '○'}</span>
          <span><b>Simulated Guitar</b><span className="soft">Try everything without an instrument. Its progress is saved separately.</span></span>
          <span className="soft">{on && status.kind === 'sim' ? 'Playing' : 'Use'}</span>
        </button>
        </div>
      </div>

      {real && <div className="panel"><Channels /></div>}
      {real && status.processingStuck.length > 0 && (
        <Notice kind="bad">
          <b>Chrome kept {status.processingStuck.map((k) => NAMES[k]).join(' and ')} switched on.</b> That changes the sound of your guitar and will spoil detection. Look for an “audio enhancements” setting for this device in your system’s sound settings and turn it off.
        </Notice>
      )}
      {real && status.processingStuck.length === 0 && <Notice kind="good">Raw signal: echo cancellation, noise suppression and automatic gain are all off.</Notice>}
      {real && (
        <Notice>
          <b>Listen Through Your Interface, Not Through Here.</b> Turn on “direct monitor” on the interface: it has no delay. Sound that goes through the browser always lags.
          <label className="check" style={{ marginTop: '0.6rem' }}>
            <input type="checkbox" checked={app.settings.monitoring || amp !== 'off'} disabled={amp !== 'off'} onChange={(e) => void actions.updateSettings({ monitoring: e.target.checked })} />
            Play My Guitar Through the Browser Anyway (Delayed, and It Can Feed Back Through Speakers)
          </label>
        </Notice>
      )}
      {on && (
        <div className={`notice ${amp === 'off' ? '' : 'warn'}`}>
          <span className="mark" aria-hidden>{amp === 'off' ? 'i' : '!'}</span>
          <div className="grow">
            <b>Amp Sound</b> <span className="soft">for your ears only. FretCoach always listens to the dry guitar.</span>
            <div style={{ margin: '0.7rem 0 0.2rem' }}><div className="seg" role="group" aria-label="Amp Sound">
              {AMPS.map((a) => <Button key={a.id} small on={amp === a.id} onClick={() => void actions.updateSettings({ amp: a.id })}>{a.name}</Button>)}
            </div></div>
            {amp !== 'off' && real && (
              <span data-testid="amp-warning">
                You’ll hear yourself about {Math.max(10, Math.round(((status.inputLatency ?? 0.01) + status.outputLatency) * 1000))} ms late, because this sound goes through the browser. Turn direct monitoring on your interface off while you use it.{' '}
                <b>Wear Headphones:</b> speakers near the guitar can start to howl, above all with crunch and distortion.
              </span>
            )}
            {amp !== 'off' && !real && <span data-testid="amp-warning">With a real guitar this sound lags a little and can howl through speakers. Wear headphones then.</span>}
          </div>
        </div>
      )}
      {on && (
        <p className="soft small num">
          Analysing at {status.contextRate} Hz{status.deviceRate && status.deviceRate !== status.contextRate ? ` (device runs at ${status.deviceRate} Hz, Chrome converts)` : ''}. Output delay about {Math.round(status.outputLatency * 1000)} ms.
        </p>
      )}
      {on && (
        <div className="row">
          <Button kind="main" hotkey="N" onClick={() => go(app.profile ? '/' : '/calibrate')}>{app.profile ? 'Done' : 'Next: Calibrate'}</Button>
          {app.profile && <Button onClick={() => go('/calibrate')}>Calibrate Again</Button>}
          {!app.profile && <Button kind="quiet" onClick={() => go('/')}>Skip for Now</Button>}
        </div>
      )}
    </main>
  );
}
