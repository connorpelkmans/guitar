import { useRef, useState, type ReactNode } from 'react';
import { convert, type Conversion } from '../../app/importer/convert';
import type { Opened } from '../../app/importer/open';
import { PATHS } from '../../coach/lessons';
import type { TuneAs } from '../../app/importer/strings';
import { timeline, type Chart, type PathId } from '../../engine/chart';
import { tuningName } from '../../engine/tuning';
import { Button, Notice, useKeys } from '../bits';
import { Remarks } from './Remarks';
import { newId, saveAndPlay } from './save';

/** Guitar Pro and MusicXML: choose a track, see what won't carry over, save. */
export function Tracks(props: { opened: Extract<Opened, { kind: 'score' }>; path: PathId; onBack: () => void }): ReactNode {
  const { score, tracks, name } = props.opened;
  const [path, setPath] = useState<PathId>(props.path);
  const [chosen, setChosen] = useState<number | null>(() => {
    const first = tracks.findIndex((t) => !t.blocked);
    return first < 0 ? null : first;
  });
  const [tuneAs, setTuneAs] = useState<TuneAs>('easy');
  const [error, setError] = useState('');
  const id = useRef(newId());

  const track = chosen !== null ? tracks[chosen] : null;
  const result: Conversion | null = track ? convert(score, track.track, track.staff, { id: id.current, path, tuneAs }) : null;
  const chart = result?.chart ?? null;
  const save = async (): Promise<void> => {
    if (!chart) return;
    try {
      await saveAndPlay({ ...chart, title: chart.title === 'Untitled' ? name : chart.title, about: tracks.length > 1 ? `From ${name}, ${track!.name}` : `From ${name}` }, path);
    } catch (e) {
      setError(`I couldn’t save it: ${(e as Error).message}`);
    }
  };
  useKeys({ enter: chart ? () => void save() : undefined });

  return (
    <main className="screen addsong">
      <div className="row spread">
        <h1>{chart && chart.title !== 'Untitled' ? chart.title : name}</h1>
        <Button kind="quiet" onClick={props.onBack}>Choose Another File</Button>
      </div>
      {error && <Notice kind="bad">{error}</Notice>}
      <div className="columns">
        <fieldset className="tracks">
          <legend>Which Track Do You Want to Play?</legend>
          {tracks.map((t, i) => (
            <label key={`${t.track}-${t.staff}`} className={t.blocked ? 'off' : chosen === i ? 'on' : ''}>
              <input type="radio" name="track" checked={chosen === i} disabled={!!t.blocked} onChange={() => setChosen(i)} />
              <span className="grow">
                <b>{t.name}</b>
                <span className="soft">{t.tuning} · {t.notes} Notes</span>
                {t.blocked && <span className="why">✕ {t.blocked}</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="stack">
          {chosen === null && <Notice kind="bad">None of these tracks can be used.</Notice>}
          {result?.blocked && <Notice kind="bad">{result.blocked}</Notice>}
          {chart && (
            <>
              <Notice kind="good">{chart.bars.length} bars, {timeline(chart).notes.length} notes, {chart.bpm} beats per minute.</Notice>
              <TuneField chart={chart} written={result!.written} as={tuneAs} onChange={setTuneAs} />
              <PathField path={path} onChange={setPath} />
              <div className="row"><Button kind="main" hotkey="Enter" onClick={() => void save()}>Save and Play</Button></div>
              <Remarks title="What’s Different From the File" remarks={result!.remarks} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}

/** Only for songs that aren't in standard tuning: retune as little as possible, or play along with the recording. */
export function TuneField(props: { chart: Chart | null; written?: string; as: TuneAs; onChange: (t: TuneAs) => void }): ReactNode {
  const { chart, written } = props;
  const now = chart ? tuningName([...(chart.tuning ?? [])].reverse()) : '';
  if (!written) return chart?.tuning ? <label className="field"><span>Tuning</span><output>{now}</output></label> : null;
  return (
    <label className="field">
      <span>Tuning</span>
      <select value={props.as} onChange={(e) => props.onChange(e.target.value as TuneAs)}>
        <option value="easy">{props.as === 'easy' ? (chart?.tuning ? now : 'Standard') : 'Closest to Standard'}, Easiest</option>
        <option value="written">{written}, Like the Recording</option>
      </select>
    </label>
  );
}

export function PathField(props: { path: PathId; onChange: (p: PathId) => void }): ReactNode {
  return (
    <label className="field">
      <span>Put It In</span>
      <select value={props.path} onChange={(e) => props.onChange(e.target.value as PathId)}>
        {PATHS.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
      </select>
    </label>
  );
}
