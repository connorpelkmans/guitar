import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Opened } from '../../app/importer/open';
import type { TuneAs } from '../../app/importer/strings';
import { MAX_FRET, barBeats, type PathId } from '../../engine/chart';
import { pitchClassName } from '../../engine/music';
import { STANDARD_LINES } from '../../engine/tuning';
import { STEP, addNote, confirmNote, doubts, linesOf, moveNote, removeNote, setNote, shiftMoment, type Spot } from '../../tabs/edit';
import type { NoteMarks, Sheet, SheetNote } from '../../tabs/sheet';
import { UNSURE, addBarLines, sheetToChart } from '../../tabs/tochart';
import { Button, Notice, useKeys } from '../bits';
import { BarCard } from './BarCard';
import { useListen } from './listen';
import { Remarks } from './Remarks';
import { newId, saveAndPlay, titleFromName } from './save';
import { PathField, TuneField } from './Tracks';

const METERS: [number, number][] = [[4, 4], [3, 4], [2, 4], [6, 8], [12, 8], [5, 4], [7, 8], [2, 2]];
const HOW: { name: string; marks: NoteMarks }[] = [
  { name: 'Plain', marks: {} }, { name: 'Hammer-On', marks: { hammer: true } }, { name: 'Pull-Off', marks: { pull: true } }, { name: 'Slide', marks: { slide: true } },
  { name: 'Bend ½', marks: { bend: 1 } }, { name: 'Bend Full', marks: { bend: 2 } }, { name: 'Vibrato', marks: { vibrato: true } },
  { name: 'Palm Mute', marks: { palmMute: true } }, { name: 'Let Ring', marks: { letRing: true } },
];
const howOf = (n: SheetNote): number => Math.max(0, HOW.findIndex(({ marks }) => Object.entries(marks).length > 0 && Object.entries(marks).every(([k, v]) => n[k as keyof NoteMarks] === v)));

/** The original next to what was read, bar by bar. Everything can be corrected before it's saved. */
export function Review(props: { opened: Extract<Opened, { kind: 'sheet' }>; path: PathId; onBack: () => void; back?: string }): ReactNode {
  const { opened } = props;
  const id = useRef(newId());
  const [sheet, setSheet] = useState<Sheet>(() => addBarLines(opened.sheet, opened.sheet.meter ? (opened.sheet.meter[0] * 4) / opened.sheet.meter[1] : 4));
  const [past, setPast] = useState<Sheet[]>([]);
  const [path, setPath] = useState<PathId>(props.path);
  const [title, setTitle] = useState(opened.sheet.title ?? (opened.name === 'Pasted Tab' ? '' : titleFromName(opened.name)));
  const [bpm, setBpm] = useState<string>(opened.sheet.bpm ? String(opened.sheet.bpm) : '');
  const [meter, setMeter] = useState<[number, number] | undefined>(opened.sheet.meter);
  const [tuneAs, setTuneAs] = useState<TuneAs>('easy');
  const [spot, setSpot] = useState<Spot | null>(null);
  const [error, setError] = useState('');
  const typed = useRef({ at: 0, digits: '' });
  const listen = useListen();

  const tempo = Number(bpm) >= 20 && Number(bpm) <= 320 ? Number(bpm) : undefined;
  const result = useMemo(() => sheetToChart(sheet, { id: id.current, path, title: title || undefined, bpm: tempo, meter, tuneAs }), [sheet, path, title, tempo, meter, tuneAs]);
  const lines = linesOf(sheet);
  const lineName = (line: number): string => `${pitchClassName((sheet.tuning ?? STANDARD_LINES)[line - 1]).replace('#', '♯')}${line === 1 ? ', Thinnest' : line === lines ? ', Thickest' : ''}`;
  const { timed, chart } = result;
  const open = useMemo(() => doubts(timed), [timed]);
  const loose = useMemo(() => timed.map((t) => t.misfit > UNSURE), [timed]);
  const looseCount = loose.filter(Boolean).length;
  const beatsOf = (bar: number): number => (chart ? barBeats(chart, chart.bars[result.order.indexOf(bar)] ?? {}) : (result.meter[0] * 4) / result.meter[1]);

  const edit = (next: Sheet): void => {
    if (next === sheet) return;
    setPast((p) => [...p.slice(-60), sheet]);
    setSheet(next);
  };
  const show = (s: Spot | null): void => {
    setSpot(s);
    typed.current.digits = '';
    if (s) document.getElementById(`bar-${s.bar}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const nextDoubt = (after: Spot | null = spot, list = open): void => {
    const later = after ? list.find((d) => d.spot.bar > after.bar || (d.spot.bar === after.bar && (d.spot.moment > after.moment || (d.spot.moment === after.moment && d.spot.line > after.line)))) : list[0];
    show((later ?? list[0])?.spot ?? null);
  };

  const note = spot ? timed[spot.bar]?.moments[spot.moment]?.notes.find((n) => n.line === spot.line) : undefined;
  const here = spot && note ? timed[spot.bar] : null;
  const act = {
    fret: (f: number) => here && f >= 0 && f <= MAX_FRET && edit(setNote(sheet, here, spot!, { fret: f, dead: undefined })),
    dead: () => here && edit(setNote(sheet, here, spot!, note!.dead ? { dead: undefined, fret: 0 } : { dead: true })),
    how: (k: number) => here && edit(setNote(sheet, here, spot!, { marks: HOW[k].marks })),
    right: () => {
      if (!here) return;
      const rest = open.filter((d) => !(d.spot.bar === spot!.bar && d.spot.moment === spot!.moment && d.spot.line === spot!.line));
      edit(confirmNote(sheet, here, spot!));
      nextDoubt(spot, rest);
    },
    remove: () => {
      if (!here) return;
      edit(removeNote(sheet, here, spot!));
      setSpot(null);
    },
    string: (by: 1 | -1) => {
      if (!here) return;
      const r = moveNote(sheet, here, spot!, by);
      edit(r.sheet);
      setSpot(r.spot);
    },
    time: (by: number) => here && edit(shiftMoment(sheet, here, spot!, by, beatsOf(spot!.bar))),
    step: (by: 1 | -1) => {
      if (!spot) return;
      const all = timed.flatMap((t, bar) => t.moments.flatMap((m, moment) => m.notes.map((n): Spot => ({ bar, moment, line: n.line }))));
      const i = all.findIndex((s) => s.bar === spot.bar && s.moment === spot.moment && s.line === spot.line);
      show(all[Math.min(all.length - 1, Math.max(0, i + by))]);
    },
  };
  const digit = (d: string): void => {
    if (!here) return;
    const now = performance.now();
    const both = now - typed.current.at < 900 ? typed.current.digits + d : d;
    const use = Number(both) <= MAX_FRET ? both : d;
    typed.current = { at: now, digits: use };
    act.fret(Number(use));
  };
  const save = async (): Promise<void> => {
    if (!chart) return;
    try {
      await saveAndPlay({ ...chart, title: title.trim() || 'My Song', about: opened.name === 'Pasted Tab' ? 'From a Pasted Tab' : `From ${opened.name}` }, path);
    } catch (e) {
      setError(`I couldn’t save it: ${(e as Error).message}`);
    }
  };
  const undo = (): void => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    setSheet(last);
  };
  const hear = (): void => {
    if (listen.bar !== null) listen.stop();
    else if (chart) listen.start(chart, spot ? Math.max(0, result.order.indexOf(spot.bar)) : 0);
  };

  useKeys({
    n: open.length ? () => nextDoubt() : undefined, space: chart ? hear : undefined, u: past.length ? undo : undefined,
    enter: note ? act.right : chart ? () => void save() : undefined, escape: () => setSpot(null),
    ...(note ? {
      ...Object.fromEntries([...'0123456789'].map((d) => [d, () => digit(d)])), x: act.dead, delete: act.remove, backspace: act.remove,
      arrowup: () => act.string(-1), arrowdown: () => act.string(1), arrowleft: () => act.step(-1), arrowright: () => act.step(1), ',': () => act.time(-STEP), '.': () => act.time(STEP),
    } : {}),
  });
  // After an undo the selected note may be gone.
  useEffect(() => {
    if (spot && !note) setSpot(null);
  }, [spot, note]);

  const heardBar = listen.bar === null ? null : (result.order[listen.bar] ?? null);
  useEffect(() => {
    if (heardBar !== null) document.getElementById(`bar-${heardBar}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [heardBar]);

  const count = timed.reduce((a, t) => a + t.moments.reduce((b, m) => b + m.notes.length, 0), 0);
  const guesses = [
    result.guessed.bpm && !tempo && (opened.source === 'text' ? 'The tab doesn’t say how fast it goes, so I start at 100.' : 'I found no speed on the sheet, so I start at 100. If it shows one, type it in above.'),
    result.guessed.meter && !meter && `I found no time signature; ${result.meter.join('/')} fits best.`,
    looseCount > 0 && `In ${looseCount} ${looseCount === 1 ? 'bar' : 'bars'} the rhythm is my best guess from the spacing. Listen, and move notes with the comma and period keys.`,
    ...opened.skipped,
  ].filter(Boolean);
  return (
    <main className="screen addsong review">
      <div className="row spread">
        <div>
          <h1>Check What I Read</h1>
          <p className="big soft">Your sheet is on top, what I read is under it. Click a note to fix it, or an empty spot to add one.</p>
        </div>
        <Button kind="quiet" onClick={props.onBack}>{props.back ?? 'Start Over'}</Button>
      </div>
      <div className="songbar">
        <label className="field grow"><span>Title</span><input type="text" value={title} placeholder="My Song" onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field">
          <span>Beats per Minute</span>
          <input type="number" min={20} max={320} value={bpm} placeholder={String(result.chart?.bpm ?? 100)} onChange={(e) => setBpm(e.target.value)} />
        </label>
        <label className="field">
          <span>Time Signature</span>
          <select value={result.meter.join('/')} onChange={(e) => setMeter(e.target.value.split('/').map(Number) as [number, number])}>
            {[...METERS, ...(METERS.some((m) => m.join() === result.meter.join()) ? [] : [result.meter])].map((m) => <option key={m.join()} value={m.join('/')}>{m.join('/')}</option>)}
          </select>
        </label>
        <TuneField chart={chart} written={result.written} as={tuneAs} onChange={setTuneAs} />
        <PathField path={path} onChange={setPath} />
      </div>
      {error && <Notice kind="bad">{error}</Notice>}
      {result.blocked && <Notice kind="bad">{result.blocked}</Notice>}
      <div className="row">
        <Button kind="main" hotkey={note ? undefined : 'Enter'} onClick={() => void save()} disabled={!chart}>Save and Play</Button>
        <Button hotkey="Space" onClick={hear} disabled={!chart}>{listen.bar !== null ? 'Stop' : 'Listen'}</Button>
        <Button kind="quiet" hotkey="U" onClick={undo} disabled={past.length === 0}>Undo</Button>
        <span className="grow" />
        <span className="soft num" data-testid="read-count">{sheet.bars.length} Bars, {count} Notes</span>
      </div>
      <Notice kind={open.length > 0 ? 'warn' : 'good'}>
        {open.length > 0 ? (
          <div className="row spread">
            <span data-testid="doubts"><b>{open.length} {open.length === 1 ? 'note needs' : 'notes need'} a look.</b> They have a question mark.</span>
            <Button small hotkey="N" onClick={() => nextDoubt()}>Show {spot ? 'the Next One' : 'the First One'}</Button>
          </div>
        ) : <span data-testid="doubts">{looseCount > 0 ? 'I’m sure about the notes. ' : 'I’m sure about every note. '}Still, compare a few bars: I can be wrong without noticing.</span>}
        {guesses.length > 0 && <p className="soft guesses">{guesses.join(' ')}</p>}
      </Notice>
      <Remarks title="What’s Different From the Sheet" remarks={result.remarks} />
      <div className="barcards">
        {sheet.bars.map((bar, i) => (
          <BarCard
            key={i} n={i} bar={bar} timed={timed[i]} beats={beatsOf(i)} lines={lines} loose={loose[i]} text={sheet.text} page={bar.box ? opened.pages[bar.box.page]?.canvas : undefined}
            selected={spot?.bar === i ? spot : null} playing={heardBar === i} onSelect={show}
            onAdd={(line, at) => {
              const r = addNote(sheet, timed[i], i, line, at);
              edit(r.sheet);
              show(r.spot);
            }}
          />
        ))}
      </div>
      {note && spot && (
        <div className="fixbar" role="group" aria-label="Fix This Note">
          <div className="what">
            <b>Bar {spot.bar + 1}, String {spot.line} ({lineName(spot.line)})</b>
            <span className="soft small">{note.doubt ?? `Beat ${(timed[spot.bar].moments[spot.moment].at + 1).toFixed(2).replace(/\.?0+$/, '')}`}</span>
          </div>
          <div className="fret">
            <Button small onClick={() => act.fret(note.fret - 1)} disabled={note.dead || note.fret <= 0} title="One Fret Lower">−</Button>
            <output aria-label="Fret">{note.dead ? '×' : note.fret}</output>
            <Button small onClick={() => act.fret(note.fret + 1)} disabled={note.dead || note.fret >= MAX_FRET} title="One Fret Higher">+</Button>
          </div>
          <Button small hotkey="X" on={note.dead} onClick={act.dead}>Dead</Button>
          <select aria-label="How It’s Played" value={howOf(note)} onChange={(e) => act.how(Number(e.target.value))} disabled={note.dead}>
            {HOW.map((h, k) => <option key={h.name} value={k}>{h.name}</option>)}
          </select>
          <Button small hotkey="," onClick={() => act.time(-STEP)}>Earlier</Button>
          <Button small hotkey="." onClick={() => act.time(STEP)}>Later</Button>
          <Button small hotkey="Del" onClick={act.remove}>Remove</Button>
          <span className="grow" />
          <Button small hotkey="Enter" onClick={act.right}>{note.doubt ? 'It’s Right' : 'Done'}</Button>
        </div>
      )}
    </main>
  );
}
