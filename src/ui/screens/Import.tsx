import { useRef, useState, type ReactNode } from 'react';
import { storage } from '../../app/storage';
import { convert, listTracks, type Conversion, type TrackInfo } from '../../app/importer/convert';
import { FILE_TYPES, readScore } from '../../app/importer/load';
import { PATHS } from '../../coach/lessons';
import { timeline, type PathId } from '../../engine/chart';
import { Button, Notice, useKeys } from '../bits';
import { go } from '../route';

type Loaded = { file: string; score: Awaited<ReturnType<typeof readScore>>; tracks: TrackInfo[] };

const barList = (bars: readonly number[]): string => {
  if (bars.length === 0) return '';
  const shown = bars.slice(0, 8).join(', ');
  return ` (bar${bars.length > 1 ? 's' : ''} ${shown}${bars.length > 8 ? ` and ${bars.length - 8} more` : ''})`;
};

/** Choose a file, choose a track, see what won't carry over, save. */
export function Import(props: { path: PathId }): ReactNode {
  const [path, setPath] = useState<PathId>(props.path);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useRef(`own-${crypto.randomUUID()}`);

  const read = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setBusy(true);
    setError('');
    setLoaded(null);
    try {
      const score = await readScore(new Uint8Array(await file.arrayBuffer()));
      const tracks = listTracks(score);
      setLoaded({ file: file.name, score, tracks });
      const usable = tracks.flatMap((t, i) => (t.blocked ? [] : [i]));
      setChosen(usable.length ? usable[0] : null);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const track = loaded && chosen !== null ? loaded.tracks[chosen] : null;
  let result: Conversion | null = null;
  if (loaded && track) result = convert(loaded.score, track.track, track.staff, { id: id.current, path });
  const chart = result?.chart ?? null;

  const save = async (): Promise<void> => {
    if (!chart) return;
    const title = chart.title === 'Untitled' ? loaded!.file.replace(/\.[^.]+$/, '') : chart.title;
    const own = { ...chart, title, about: loaded!.tracks.length > 1 ? `From ${loaded!.file}, ${track!.name}` : `From ${loaded!.file}` };
    try {
      await storage.saveImport({ id: own.id, path, chart: own, addedAt: new Date().toISOString() });
      go(`/play/${own.id}`);
    } catch (e) {
      setError(`I couldn’t save it: ${(e as Error).message}`);
    }
  };

  useKeys({ escape: () => go(`/path/${path}`), enter: chart ? () => void save() : undefined });

  return (
    <main className="screen import">
      <h1>Add my own song</h1>
      <p className="big soft">Guitar Pro and MusicXML files. They stay on this computer.</p>
      <div
        className={`drop ${over ? 'over' : ''} ${loaded ? 'small' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); }}
      >
        <Button kind={loaded ? undefined : 'main'} onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Reading…' : loaded ? 'Choose another file' : 'Choose a file'}</Button>
        <span className="soft">{loaded ? loaded.file : 'or drop it here'}</span>
        <input ref={input} type="file" accept={FILE_TYPES} hidden data-testid="file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {error && <Notice kind="bad">{error}</Notice>}

      <div className="columns">
      {loaded && (
        <fieldset className="tracks">
          <legend>Which track do you want to play?</legend>
          {loaded.tracks.map((t, i) => (
            <label key={`${t.track}-${t.staff}`} className={t.blocked ? 'off' : chosen === i ? 'on' : ''}>
              <input type="radio" name="track" checked={chosen === i} disabled={!!t.blocked} onChange={() => setChosen(i)} />
              <span className="grow">
                <b>{t.name}</b>
                <span className="soft">{t.tuning} · {t.notes} notes</span>
                {t.blocked && <span className="why">✕ {t.blocked}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="stack">
      {loaded && chosen === null && <Notice kind="bad">None of these tracks can be used.</Notice>}
      {result?.blocked && <Notice kind="bad">{result.blocked}</Notice>}

      {chart && (
        <>
          <Notice kind="good">
            <b>{chart.title}</b>: {chart.bars.length} bars, {timeline(chart).notes.length} notes, {chart.bpm} beats per minute.
          </Notice>
          <label className="field">
            <span>Put it in</span>
            <select value={path} onChange={(e) => setPath(e.target.value as PathId)}>
              {PATHS.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </label>
          <div className="row"><Button kind="main" hotkey="Enter" onClick={() => void save()}>Save and play</Button></div>
          {result!.remarks.length > 0 && (
            <div className="notice warn" data-testid="remarks">
              <span className="mark" aria-hidden>!</span>
              <div className="grow">
                <b>What’s different from the file</b>
                <ul>{result!.remarks.map((r) => <li key={r.text}>{r.bars.length ? `${r.text.replace(/\.$/, "")}${barList(r.bars)}.` : r.text}</li>)}</ul>
              </div>
            </div>
          )}
        </>
      )}
      </div>
      </div>
    </main>
  );
}
