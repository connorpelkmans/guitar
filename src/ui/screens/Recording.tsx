/** Puts someone's own recording behind a piece, shows how well the two fit, and lets the ear have the last word. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useChart } from '../../app/charts';
import { Player } from '../../app/player';
import { actions, audio, useApp, useInputStatus } from '../../app/state';
import { storage, type StoredTrack } from '../../app/storage';
import { openRecording } from '../../app/tracks';
import type { Recording } from '../../audio/recording';
import { barBeats, type Chart } from '../../engine/chart';
import { secondsAt, trackBpm, type TrackMap } from '../../engine/track/fit';
import { Button, Notice, PauseIcon, PlayIcon, useKeys } from '../bits';
import { Stage } from '../play/Stage';
import { go } from '../route';

interface Found {
  file: Blob;
  name: string;
  recording: Recording;
  map: TrackMap;
  sure: boolean;
  bars: (number | null)[];
  /** Kept from before; nothing new was found out. */
  saved?: StoredTrack;
}

const WEAK = 0.4;
const clockText = (s: number): string => `${s < 0 ? '−' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s) % 60)).padStart(2, '0')}`;
/** When nothing fits: even beats at the tab's tempo, for the ear to move. */
const evenly = (chart: Chart, seconds: number): TrackMap => ({ beats: Array.from({ length: Math.max(8, Math.floor((seconds * chart.bpm) / 60)) }, (_, i) => (i * 60) / chart.bpm), first: 0, per: 1, nudge: 0, shift: 0 });

export function RecordingScreen(props: { id: string }): ReactNode {
  const chart = useChart(props.id);
  const app = useApp();
  const status = useInputStatus();
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const on = status.state === 'on';

  useEffect(() => {
    if (!chart || !on) return;
    let live = true;
    void storage.track(chart.id).then(async (saved) => {
      if (!saved || !live) return;
      setBusy('Opening your recording…');
      const recording = await openRecording(chart.id, saved.data, saved.addedAt);
      const bars = await recording.bars(chart, saved.map);
      if (live) setFound({ file: saved.data, name: saved.name, recording, map: saved.map, sure: true, bars, saved });
    }).catch(() => live && setError('I can’t open the recording you saved. Choose it again.')).finally(() => live && setBusy(''));
    return () => {
      live = false;
    };
  }, [chart, on]);

  if (chart === undefined) return <main className="screen" />;
  if (chart === null) return <main className="screen"><h1>That Piece Isn’t Here Any More</h1><div><Button onClick={() => go('/')}>Home</Button></div></main>;

  const add = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setError('');
    setFound(null);
    setBusy('Opening the file…');
    try {
      const recording = await openRecording(chart.id, file);
      if (recording.seconds < 5) throw new Error('short');
      setBusy('Listening for the beat and the chords…');
      const { fit } = await recording.fit(chart);
      const map: TrackMap = fit ? { beats: fit.beats, first: fit.first, per: fit.per, nudge: 0, shift: fit.shift } : evenly(chart, recording.seconds);
      setFound({ file, name: file.name, recording, map, sure: fit?.sure ?? false, bars: fit?.bars ?? await recording.bars(chart, map) });
    } catch (e) {
      setError((e as Error).message === 'short' ? 'That recording is shorter than five seconds.' : 'I can’t play that file. MP3, WAV, M4A, OGG and FLAC work.');
    }
    setBusy('');
  };

  if (!on) {
    return (
      <main className="screen">
        <h1>Play Along With Your Recording</h1>
        <Notice kind="warn">Sound has to be on first.</Notice>
        <div><Button kind="main" onClick={() => (app.settings.input ? void actions.startInput() : go('/setup'))}>{app.settings.input ? 'Start Listening' : 'Connect Guitar'}</Button></div>
      </main>
    );
  }
  if (found) return <Check key={found.name} chart={chart} found={found} onOther={() => setFound(null)} />;
  return (
    <main className="screen addsong">
      <div className="row tight"><Button small kind="quiet" onClick={() => go(`/play/${chart.id}`)}>‹ {chart.title}</Button></div>
      <div>
        <h1>Play Along With Your Recording</h1>
        <p className="big soft">Got this song as a music file? I’ll find its beat and run the tab along with it, in place of my band.</p>
      </div>
      {error && <Notice kind="bad">{error}</Notice>}
      <div
        className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files[0]); }}
      >
        {busy ? <p className="big" role="status">{busy}</p> : (
          <>
            <Button kind="main" onClick={() => input.current?.click()}>Choose a Music File</Button>
            <p className="soft">Or drop it here. MP3, WAV, M4A, OGG and FLAC work.</p>
            <ul className="kinds">
              <li><b>Any Speed</b><span>Slow it down and the pitch stays</span></li>
              <li><b>Any Key</b><span>If it’s tuned lower than the tab, I move it to match</span></li>
              <li><b>Yours Alone</b><span>The file stays on this computer</span></li>
            </ul>
          </>
        )}
        <input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac" hidden data-testid="recording" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <p className="soft">Streaming services don’t give out files, so this needs a song you own as a file.</p>
    </main>
  );
}

function Check(props: { chart: Chart; found: Found; onOther: () => void }): ReactNode {
  const { chart, found } = props;
  const { recording } = found;
  const [map, setMap] = useState(found.map);
  const [bars, setBars] = useState(found.bars);
  const [error, setError] = useState('');
  const [tapping, setTapping] = useState<number | null>(null);
  const player = useMemo(() => new Player(chart, { speed: 100, track: { recording, map } }), [map]);
  const s = useSyncExternalStore(player.subscribe, () => player.state);
  const touched = map !== found.map;
  useEffect(() => () => player.dispose(), [player]);
  useEffect(() => {
    let live = true;
    if (touched) void recording.bars(chart, map).then((b) => live && setBars(b));
    return () => {
      live = false;
    };
  }, [map]);

  const quarters = chart.bars.reduce((a, b) => a + barBeats(chart, b), 0);
  const bar = barBeats(chart, chart.bars[Math.min(1, chart.bars.length - 1)]) / map.per;
  const start = secondsAt(map, 0);
  const change = (p: Partial<TrackMap>): void => {
    player.stop();
    setTapping(null);
    setMap({ ...map, ...p });
  };
  const listen = (): void => {
    if (tapping !== null) {
      recording.stop();
      setTapping(null);
    } else if (player.running) player.stop();
    else player.start('demo');
  };
  const search = (): void => {
    player.stop();
    player.warmUp();
    recording.output.gain.value = 1;
    const at = audio.ctx!.currentTime + 0.15;
    recording.play(at, 0, recording.seconds);
    setTapping(at);
  };
  const tap = (): void => {
    if (tapping === null) return;
    const t = audio.heardTime - tapping;
    recording.stop();
    let near = 0;
    map.beats.forEach((b, i) => {
      if (Math.abs(b - t) < Math.abs(map.beats[near] - t)) near = i;
    });
    change({ first: near, nudge: 0 });
  };
  const save = async (): Promise<void> => {
    player.stop();
    try {
      await storage.saveTrack({ id: chart.id, name: found.name, data: found.file, map, on: true, addedAt: found.saved?.addedAt ?? new Date().toISOString() });
      go(`/play/${chart.id}`);
    } catch (e) {
      setError(`I couldn’t save it: ${(e as Error).message}`);
    }
  };
  const remove = async (): Promise<void> => {
    player.stop();
    await storage.removeTrack(chart.id);
    go(`/play/${chart.id}`);
  };
  useKeys({
    space: listen, enter: () => void save(), t: tapping === null ? search : tap, arrowleft: () => change({ first: map.first - 1 }), arrowright: () => change({ first: map.first + 1 }),
    '-': () => change({ nudge: map.nudge - 0.01 }), '+': () => change({ nudge: map.nudge + 0.01 }), '=': () => change({ nudge: map.nudge + 0.01 }),
  });

  const weak = stretches(bars);
  const known = bars.filter((b) => b !== null).length;
  const past = bars.length > 0 && secondsAt(map, quarters) > recording.seconds + 1;
  const busy = player.running;
  const bpm = Math.round(trackBpm(map, quarters));
  return (
    <main className="screen wide">
      <div className="row spread">
        <div className="row tight">
          <Button small kind="quiet" onClick={() => { player.stop(); go(`/play/${chart.id}`); }}>‹ {chart.title}</Button>
          <h2 className="title">Your Recording</h2>
          <span className="soft">{found.name}</span>
        </div>
      </div>
      {error && <Notice kind="bad">{error}</Notice>}
      <div className="verdict">
        <div className="grow">
          <div className={`say ${found.sure && !touched ? 'good' : ''}`} role="status" data-testid="fit">
            {tapping !== null ? 'Press T on the First Beat of the Tab' : touched ? 'Moved. Listen Again.' : found.saved ? 'Ready to Play' : found.sure ? '✓ It Fits' : 'My Best Guess. Listen and Check.'}
          </div>
          <div className="also">
            The tab starts at {clockText(start)} and runs at about {bpm} beats per minute.
            {map.shift !== 0 && ` The recording sounds ${Math.abs(map.shift)} ${Math.abs(map.shift) === 1 ? 'semitone' : 'semitones'} ${map.shift > 0 ? 'lower' : 'higher'} than the tab, so I move it to match.`}
          </div>
          {weak.length > 0 && weak.length <= 4 && known > 0 && <div className="also">! {weak.join(', ')} {weak.length === 1 && !weak[0].includes(' to ') ? 'doesn’t' : 'don’t'} sound like the tab. One of them may leave something out there.</div>}
          {weak.length > 4 && <div className="also">! Many bars don’t sound like the tab. Is it the same song and version?</div>}
          {past && <div className="also">! The recording ends before the tab does.</div>}
        </div>
      </div>
      <div className="row tight controls">
        <Button kind={found.sure || touched ? undefined : 'main'} hotkey="Space" onClick={listen}>{busy || tapping !== null ? <PauseIcon /> : <PlayIcon />}{busy || tapping !== null ? 'Stop' : 'Listen With the Tab'}</Button>
        <Button hotkey="Enter" kind={found.sure || touched ? 'main' : undefined} onClick={() => void save()}>Use It</Button>
        <Button hotkey="T" on={tapping !== null} onClick={tapping === null ? search : tap}>{tapping === null ? 'Find the Start Myself' : 'The Tab Starts Here'}</Button>
      </div>
      <Overview recording={recording} chart={chart} map={map} bars={bars} position={() => (tapping !== null ? audio.heardTime - tapping : start + Math.max(0, player.position))} />
      <Stage player={player} view="tab" />
      <div className="under">
        <div className="row controls minor">
          <span className="row tight" role="group" aria-label="Move the Start"><span className="soft">Start</span>
            <Button small onClick={() => change({ first: map.first - bar })}>‹ Bar</Button>
            <Button small hotkey="←" onClick={() => change({ first: map.first - 1 })}>‹ Beat</Button>
            <Button small hotkey="→" onClick={() => change({ first: map.first + 1 })}>Beat ›</Button>
            <Button small onClick={() => change({ first: map.first + bar })}>Bar ›</Button>
          </span>
          <span className="row tight" role="group" aria-label="Fine Tuning"><span className="soft">Fine</span>
            <Button small hotkey="−" onClick={() => change({ nudge: map.nudge - 0.01 })}>10 ms Earlier</Button>
            <Button small hotkey="+" onClick={() => change({ nudge: map.nudge + 0.01 })}>10 ms Later</Button>
          </span>
          <span className="row tight" role="group" aria-label="Counting"><span className="soft">Tab Runs</span>
            <Button small onClick={() => change({ per: map.per / 2 })} disabled={bpm < 50}>Half as Fast</Button>
            <Button small onClick={() => change({ per: map.per * 2 })} disabled={bpm > 220}>Twice as Fast</Button>
          </span>
          <label className="check">Key
            <select aria-label="Key" value={map.shift} onChange={(e) => change({ shift: Number(e.target.value) })}>
              {Array.from({ length: 13 }, (_, i) => 6 - i).map((n) => <option key={n} value={n}>{n === 0 ? 'As Recorded' : `${Math.abs(n)} ${n > 0 ? 'Higher' : 'Lower'}`}</option>)}
            </select>
          </label>
          <Button small kind="quiet" onClick={() => { player.stop(); props.onOther(); }}>Another File</Button>
          {found.saved && <Button small kind="quiet" onClick={() => void remove()}>Remove It</Button>}
        </div>
        <p className="soft small">{s.phase === 'count' ? 'Count along…' : 'You hear your recording, with a simulated guitar playing the tab on top. When both are together, it fits.'}</p>
      </div>
    </main>
  );
}

/** Bars that don't fit, joined into "Bars 5 to 8". */
function stretches(bars: readonly (number | null)[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] === null || bars[i]! >= WEAK) continue;
    const from = i;
    while (i + 1 < bars.length && bars[i + 1] !== null && bars[i + 1]! < WEAK) i++;
    out.push(i === from ? `Bar ${i + 1}` : `Bars ${from + 1} to ${i + 1}`);
  }
  return out;
}

/** The whole recording at a glance, with the tab's bars under it. */
function Overview(props: { recording: Recording; chart: Chart; map: TrackMap; bars: readonly (number | null)[]; position: () => number }): ReactNode {
  const { recording, chart, map, bars } = props;
  const peaks = useMemo(() => recording.peaks(400), [recording]);
  const needle = useRef<SVGLineElement>(null);
  const position = useRef(props.position);
  position.current = props.position;
  useEffect(() => {
    let raf = 0;
    const draw = (): void => {
      raf = requestAnimationFrame(draw);
      const x = (400 * position.current()) / recording.seconds;
      needle.current?.setAttribute('transform', `translate(${Math.max(0, Math.min(400, x)).toFixed(2)} 0)`);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [recording]);
  let q = 0;
  const edges = [0, ...chart.bars.map((b) => (q += barBeats(chart, b)))].map((x) => (400 * secondsAt(map, x)) / recording.seconds);
  return (
    <svg className="overview" viewBox="0 0 400 34" preserveAspectRatio="none" role="img" aria-label="Your Recording, With the Bars of the Tab Below">
      <path className="wave" d={peaks.map((p, i) => `M${i + 0.5} ${11 - p * 10.5}V${11 + p * 10.5}`).join('')} />
      {bars.map((b, i) => (edges[i] < 400 && edges[i + 1] > 0 ? <rect key={i} className={b === null ? 'none' : b < WEAK ? 'weak' : 'fits'} x={edges[i] + 0.2} width={Math.max(0.3, edges[i + 1] - edges[i] - 0.4)} y={b !== null && b < WEAK ? 29 : 25} height={b !== null && b < WEAK ? 4 : 8} /> : null))}
      <line ref={needle} className="needle" x1={0} x2={0} y1={0} y2={34} />
    </svg>
  );
}
