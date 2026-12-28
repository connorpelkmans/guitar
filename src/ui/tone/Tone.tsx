/** The tone rig: one thing close up to turn its knobs, and below it the whole chain from the guitar to the speaker. */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { allPresets, rigActions, useRig } from '../../app/rig';
import { audio, useInputStatus } from '../../app/state';
import { CABS, PEDALS, ampInfo, cabInfo, pedalInfo, type CabId, type Control } from '../../audio/rig/catalog';
import { MOST_PEDALS, newPedal, sameTone, type RigPedal } from '../../audio/rig/state';
import { Button, PauseIcon, PlayIcon, useKeys } from '../bits';
import { go } from '../route';
import { AmpFace, AmpPicture } from './AmpView';
import { AnyControl, Knob, readout } from './Knob';
import { AmpPicker, PedalPicker, PresetPicker, SMALL_PRINT } from './Picker';
import { PEDAL_SIZE, PedalView } from './PedalView';
import { PHRASES, useTry } from './tryit';
import { RigWarning } from './Warning';
import './tone.css';

const AMP = 'amp';
const MIC: Control = { id: 'mic', name: 'Microphone', def: 5 };
const LEVEL: Control = { id: 'level', name: 'Level', def: 5 };

/** Puts a pedal where that kind usually stands: the catalogue is in that order. */
function place(pedals: readonly RigPedal[], front: number, id: string): { pedals: RigPedal[]; front: number; key: string } {
  const rank = (x: string): number => PEDALS.findIndex((p) => p.id === x);
  const loop = !!pedalInfo(id)!.loop;
  const [from, to] = loop ? [front, pedals.length] : [0, front];
  let at = to;
  while (at > from && rank(pedals[at - 1].id) > rank(id)) at--;
  const fresh = newPedal(id);
  return { pedals: [...pedals.slice(0, at), fresh, ...pedals.slice(at)], front: front + (loop ? 0 : 1), key: fresh.key };
}

/** The chain as one row with the amp in it, so moving past the amp is a step like any other. */
function moveTo(pedals: readonly RigPedal[], front: number, key: string, to: number): { pedals: RigPedal[]; front: number } {
  const row: (RigPedal | null)[] = [...pedals.slice(0, front), null, ...pedals.slice(front)];
  const from = row.findIndex((p) => p?.key === key);
  const [p] = row.splice(from, 1);
  row.splice(Math.max(0, Math.min(row.length, to)), 0, p);
  return { pedals: row.filter((x) => x !== null), front: row.indexOf(null) };
}

/** How loud it leaves the rig, as a bar with its loudest moment. */
function OutputMeter(): ReactNode {
  const bar = useRef<HTMLElement>(null);
  const top = useRef<HTMLElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    let held = 0;
    const draw = (): void => {
      raf = requestAnimationFrame(draw);
      const db = 20 * Math.log10(audio.rigReport.output + 1e-6);
      const at = Math.max(0, Math.min(1, (db + 54) / 54));
      shown += (at - shown) * (at > shown ? 0.5 : 0.1);
      held = Math.max(at, held - 0.004);
      if (bar.current) bar.current.style.transform = `scaleX(${shown})`;
      if (top.current) top.current.style.left = `${held * 100}%`;
      if (word.current) word.current.textContent = held < 0.03 ? 'Silent' : `${Math.round(held * 54 - 54)} dB`.replace('-', '−');
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <><small ref={word} className="outword num" aria-hidden /><span className="track" aria-hidden><i ref={bar} /><b ref={top} /></span></>;
}

export function Tone(): ReactNode {
  const { rig, own } = useRig();
  const amp = ampInfo(rig.amp.id);
  const cab = rig.cab ?? amp.cab;
  const tryIt = useTry();
  const { rigFailed } = useInputStatus();
  const [chosen, setChosen] = useState<string>(AMP);
  const [sheet, setSheet] = useState<'amp' | 'pedal' | 'preset' | null>(null);
  const [touched, setTouched] = useState<{ name: string; text: string } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragged = useRef<string | null>(null);

  const pedal = rig.pedals.find((p) => p.key === chosen) ?? null;
  const info = pedal ? pedalInfo(pedal.id)! : null;
  const live = rig.on || tryIt.playing;
  const all = allPresets(own);
  const preset = all.find((p) => p.id === rig.preset);
  const changed = preset ? !sameTone(preset.tone, rig) : false;
  const full = rig.pedals.length >= MOST_PEDALS;

  const touch = (c: Control, v: number): void => setTouched({ name: c.name, text: readout(c, v) });
  const choose = (key: string): void => {
    setChosen(key);
    setTouched(null);
  };
  const turnAmp = (id: string, v: number): void => rigActions.update({ amp: { ...rig.amp, values: { ...rig.amp.values, [id]: v } } });
  const setPedal = (key: string, patch: Partial<RigPedal>): void => rigActions.update({ pedals: rig.pedals.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
  const spot = (key: string): number => { const i = rig.pedals.findIndex((p) => p.key === key); return i < rig.front ? i : i + 1; };
  const move = (key: string, to: number): void => rigActions.update(moveTo(rig.pedals, rig.front, key, to));
  const remove = (key: string): void => {
    const i = rig.pedals.findIndex((p) => p.key === key);
    rigActions.update({ pedals: rig.pedals.filter((p) => p.key !== key), front: rig.front - (i < rig.front ? 1 : 0) });
    choose(AMP);
  };
  const add = (id: string): void => {
    const { key, ...next } = place(rig.pedals, rig.front, id);
    rigActions.update(next);
    choose(key);
    setSheet(null);
  };
  const step = (by: number): void => {
    const i = all.findIndex((p) => p.id === rig.preset);
    rigActions.usePreset(all[(i + by + all.length) % all.length]);
    choose(AMP);
  };
  const power = (): void => rigActions.setOn(!rig.on);
  useKeys({ space: tryIt.toggle, o: power, n: () => step(1), b: () => step(-1), a: () => setSheet('amp'), p: full ? undefined : () => setSheet('pedal'), s: () => setSheet('preset') });

  // Dragging a pedal along the board: `at` counts places in the row with the amp in it.
  const drop = (at: number) => ({
    onDragOver: (e: DragEvent) => {
      if (dragged.current === null) return;
      e.preventDefault();
      if (over !== at) setOver(at);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (dragged.current !== null) move(dragged.current, at);
      dragged.current = null;
      setOver(null);
    },
  });

  /** Where the mark goes: a pedal that comes from the left lands on the right side of what it is dropped on. */
  const mark = (at: number): string => (over !== at || dragged.current === null || spot(dragged.current) === at ? '' : spot(dragged.current) < at ? 'over right' : 'over');

  const stand = (p: RigPedal, at: number): ReactNode => {
    const q = pedalInfo(p.id)!;
    return (
      <div key={p.key} className={`spot ${p.key === chosen ? 'chosen' : ''} ${mark(at)}`} {...drop(at)}>
        <button
          className="pick" aria-label={`${q.name}, ${q.kind}`} aria-pressed={p.key === chosen} onClick={() => choose(p.key)}
          draggable onDragStart={(e) => { dragged.current = p.key; e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { dragged.current = null; setOver(null); }}
        >
          <PedalView info={q} values={p.values} on={p.on && live} />
        </button>
        <button className={`onoff ${p.on ? 'on' : ''}`} role="switch" aria-checked={p.on} aria-label={`${q.name} On`} onClick={() => setPedal(p.key, { on: !p.on })}><i />{p.on ? 'On' : 'Off'}</button>
      </div>
    );
  };
  const wide = rig.pedals.reduce((a, p) => a + PEDAL_SIZE[pedalInfo(p.id)!.look.shape][0] + 1.6, 0);

  return (
    <main
      className="screen wide tone"
      // Space plays the riff, except on a switch that has the focus.
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && (e.target as HTMLElement).closest('button, select')) e.stopPropagation(); }}
    >
      <div className="tonebar">
        <div className="where">
          <Button small kind="quiet" onClick={() => (history.length > 1 ? history.back() : go('/'))}>‹ Back</Button>
          <h1>Tone</h1>
        </div>
        <div className="presetpick">
          <Button small title="Previous Sound (B)" onClick={() => step(-1)}>‹</Button>
          <button className="presetname" onClick={() => setSheet('preset')} aria-label="Choose a Sound"><b>{preset?.name ?? 'My Own Sound'}</b><small>{changed ? 'Changed' : preset ? ('style' in preset ? String(preset.style) : 'Mine') : 'Not Saved'}</small><kbd>S</kbd></button>
          <Button small title="Next Sound (N)" onClick={() => step(1)}>›</Button>
        </div>
        <div className="tryit">
          <Button kind="main" hotkey="Space" onClick={tryIt.toggle}>{tryIt.playing ? <PauseIcon /> : <PlayIcon />}{tryIt.playing ? 'Stop' : 'Try It'}</Button>
          <select aria-label="What to Try It With" value={tryIt.phrase} onChange={(e) => tryIt.choose(e.target.value as typeof tryIt.phrase)}>
            {PHRASES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <label className="volume">
          <span>Volume <b className="num">{readout(LEVEL, rig.volume)}</b></span>
          <OutputMeter />
          <input type="range" min={0} max={10} step={0.1} value={rig.volume} onChange={(e) => rigActions.update({ volume: Number(e.target.value) })} style={{ '--at': `${rig.volume * 10}%` } as React.CSSProperties} />
        </label>
        <button className={`mainpower ${rig.on ? 'on' : ''}`} role="switch" aria-checked={rig.on} aria-label="Amp Sound" onClick={power}>
          <i /><span><b>Amp Sound {rig.on ? 'On' : 'Off'}</b><small>{rig.on ? 'You play through it' : 'Only in Try It'}</small></span><kbd>O</kbd>
        </button>
      </div>

      {(rig.on || rigFailed) && <div className="tonewarn" role="alert"><span className="mark" aria-hidden>!</span><RigWarning /></div>}

      <section className="closeup" aria-label={info ? info.name : amp.name}>
        <div className={`floor ${info ? 'withpedal' : ''}`} style={{ '--h': info ? PEDAL_SIZE[info.look.shape][1] : 0 } as React.CSSProperties}>
          {pedal && info ? (
            <>
              <PedalView key={pedal.key} info={info} values={pedal.values} on={pedal.on && live} onTurn={(id, v) => setPedal(pedal.key, { values: { ...pedal.values, [id]: v } })} onTouch={touch} onStep={() => setPedal(pedal.key, { on: !pedal.on })} />
              <div className="big" style={{ '--n': info.controls.length } as React.CSSProperties}>
                {info.controls.map((c) => (
                  <AnyControl key={c.id} control={c} value={pedal.values[c.id] ?? c.def} kind={info.look.knob} ink="#adbdb3" onTurn={(v) => setPedal(pedal.key, { values: { ...pedal.values, [c.id]: v } })} onTouch={touch} />
                ))}
              </div>
            </>
          ) : (
            <AmpFace key={amp.id} amp={amp} values={rig.amp.values} on={live} onTurn={turnAmp} onTouch={touch} />
          )}
        </div>
        <div className="aboutit">
          <div>
            <div className="row spread"><h2>{info ? info.name : amp.name}</h2>{!info && <Button small hotkey="A" onClick={() => setSheet('amp')}>Change</Button>}</div>
            <p className="soft">{info ? `${info.kind}, inspired by ${info.inspired}.` : `Inspired by ${amp.inspired}.`}</p>
          </div>
          <div className={`touched ${touched ? '' : 'none'}`} aria-hidden>{touched ? <><span>{touched.name}</span><b className="num">{touched.text}</b></> : <p>{info ? info.about : amp.about}</p>}</div>
          {pedal && info ? (
            <div className="row tight">
              <Button small on={pedal.on} onClick={() => setPedal(pedal.key, { on: !pedal.on })}>{pedal.on ? 'On' : 'Off'}</Button>
              <Button small disabled={spot(pedal.key) === 0} onClick={() => move(pedal.key, spot(pedal.key) - 1)}>‹ Left</Button>
              <Button small disabled={spot(pedal.key) === rig.pedals.length} onClick={() => move(pedal.key, spot(pedal.key) + 1)}>Right ›</Button>
              <Button small kind="quiet" onClick={() => remove(pedal.key)}>Remove</Button>
            </div>
          ) : (
              <div className="cabrow">
                <label><span>Speakers</span>
                  <select value={rig.cab ?? ''} onChange={(e) => rigActions.update({ cab: (e.target.value || null) as CabId | null })}>
                    <option value="">Its Own: {cabInfo(amp.cab).name}</option>
                    {CABS.filter((c) => c.id !== amp.cab).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <Knob control={MIC} value={rig.mic} kind="silver" ink="#adbdb3" onTurn={(v) => rigActions.update({ mic: v })} onTouch={touch} />
                <Knob control={LEVEL} value={rig.level} kind="silver" ink="#adbdb3" onTurn={(v) => rigActions.update({ level: v })} onTouch={touch} />
              </div>
          )}
        </div>
      </section>

      <section className="chain" aria-label="From the Guitar to the Speaker" style={{ '--em': wide } as React.CSSProperties}>
        <div className="board">
          <span className="boardname">Guitar Into the Amp</span>
          <div className="stands">
            {rig.pedals.slice(0, rig.front).map((p, i) => stand(p, i))}
            {rig.front === 0 && <div className={`free ${over === 0 ? 'over' : ''}`} {...drop(0)}>Straight In</div>}
          </div>
        </div>
        <div className={`spot ampspot ${pedal ? '' : 'chosen'} ${mark(rig.front)}`} {...drop(rig.front)}>
          <button className="pick" aria-label={`${amp.name}, Amp`} aria-pressed={!pedal} onClick={() => choose(AMP)}><AmpPicture amp={amp} cab={cab} on={live} /></button>
        </div>
        <div className="board">
          <span className="boardname">After the Amp</span>
          <div className="stands">
            {rig.pedals.slice(rig.front).map((p, i) => stand(p, rig.front + 1 + i))}
            {rig.front === rig.pedals.length && <div className={`free ${over === rig.front + 1 ? 'over' : ''}`} {...drop(rig.front + 1)}>Nothing Here Yet</div>}
          </div>
        </div>
        <button className="addpedal" disabled={full} onClick={() => setSheet('pedal')}><b aria-hidden>+</b><span>{full ? 'Board Full' : 'Add Pedal'}</span>{!full && <kbd>P</kbd>}</button>
      </section>
      <p className="soft small print">{SMALL_PRINT}</p>

      {sheet === 'amp' && <AmpPicker onClose={() => { setSheet(null); choose(AMP); }} />}
      {sheet === 'pedal' && <PedalPicker onPick={add} onClose={() => setSheet(null)} />}
      {sheet === 'preset' && <PresetPicker onClose={() => { setSheet(null); choose(AMP); }} />}
    </main>
  );
}
