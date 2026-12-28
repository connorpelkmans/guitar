/** Sheets over the screen to choose an amp, a pedal or a preset from. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { rigActions, useRig } from '../../app/rig';
import { AMPS, PEDALS, defaultsOf, type PedalGroup } from '../../audio/rig/catalog';
import { ampInfo } from '../../audio/rig/catalog';
import { PRESETS } from '../../audio/rig/presets';
import type { OwnPreset } from '../../audio/rig/state';
import { Button } from '../bits';
import { AmpPicture } from './AmpView';
import { PEDAL_SIZE, PedalView } from './PedalView';

export const SMALL_PRINT = 'Product names belong to their owners. The models follow published circuits and were not measured against the real units.';

export function Sheet(props: { title: string; onClose: () => void; children: ReactNode }): ReactNode {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref} className="sheet" aria-label={props.title}
      onCancel={(e) => { e.preventDefault(); props.onClose(); }}
      // Keys pressed in here are meant for this sheet only: Escape would otherwise also leave the screen.
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); props.onClose(); } }}
      onClick={(e) => { if (e.target === ref.current) props.onClose(); }}
    >
      <div className="sheetin">
        <div className="row spread"><h2>{props.title}</h2><Button small kind="quiet" hotkey="Esc" onClick={props.onClose}>Close</Button></div>
        {props.children}
      </div>
    </dialog>
  );
}

export function AmpPicker(props: { onClose: () => void }): ReactNode {
  const { rig } = useRig();
  return (
    <Sheet title="Choose an Amp" onClose={props.onClose}>
      <div className="amps">
        {AMPS.map((a) => (
          <button key={a.id} className={`card ${a.id === rig.amp.id ? 'now' : ''}`} aria-pressed={a.id === rig.amp.id} onClick={() => { rigActions.setAmp(a.id); props.onClose(); }}>
            <span className="picture"><AmpPicture amp={a} cab={a.cab} on={a.id === rig.amp.id} /></span>
            <b>{a.name}</b>
            <span className="soft">Inspired by {a.inspired}</span>
          </button>
        ))}
      </div>
      <p className="soft small">{SMALL_PRINT}</p>
    </Sheet>
  );
}

const GROUPS: readonly (PedalGroup | 'All')[] = ['All', 'Drive', 'Dynamics', 'Shape', 'Movement', 'Echo'];

export function PedalPicker(props: { onPick: (id: string) => void; onClose: () => void }): ReactNode {
  const [group, setGroup] = useState<PedalGroup | 'All'>('All');
  return (
    <Sheet title="Add a Pedal" onClose={props.onClose}>
      <div className="seg" role="group" aria-label="Kind of Pedal">{GROUPS.map((g) => <Button key={g} small on={g === group} onClick={() => setGroup(g)}>{g}</Button>)}</div>
      <div className="pedals">
        {PEDALS.filter((p) => group === 'All' || p.group === group).map((p) => (
          <button key={p.id} className="card" onClick={() => props.onPick(p.id)}>
            <span className="picture" style={{ fontSize: `min(1em, calc(9.6rem / ${PEDAL_SIZE[p.look.shape][0]}))` }}><PedalView info={p} values={defaultsOf(p.controls)} on={false} /></span>
            <b>{p.name}</b>
            <span>{p.kind}</span>
            <span className="soft">Inspired by {p.inspired}</span>
          </button>
        ))}
      </div>
      <p className="soft small">{SMALL_PRINT}</p>
    </Sheet>
  );
}

export function PresetPicker(props: { onClose: () => void }): ReactNode {
  const { rig, own } = useRig();
  const [name, setName] = useState('');
  const taken = own.some((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  const pick = (p: OwnPreset): void => {
    rigActions.usePreset(p);
    props.onClose();
  };
  const row = (p: OwnPreset, style: string): ReactNode => (
    <button key={p.id} className={`preset ${rig.preset === p.id ? 'now' : ''}`} aria-pressed={rig.preset === p.id} onClick={() => pick(p)}>
      <b>{p.name}</b>
      <span className="soft">{style} · {ampInfo(p.tone.amp.id).name}</span>
    </button>
  );
  return (
    <Sheet title="Choose a Sound" onClose={props.onClose}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; void rigActions.keep(name.trim()); props.onClose(); }}>
        <input type="text" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Name for the Sound You Have Now" aria-label="Name for the Sound You Have Now" />
        <button className="btn" disabled={!name.trim()}>{taken ? 'Replace' : 'Save as Mine'}</button>
      </form>
      {own.length > 0 && (
        <>
          <h3>My Sounds</h3>
          <div className="presets">
            {own.map((p) => <div key={p.id} className="mine">{row(p, 'Mine')}<Button small kind="quiet" title={`Remove ${p.name}`} onClick={() => void rigActions.forget(p.id)}>Remove</Button></div>)}
          </div>
        </>
      )}
      {own.length > 0 && <h3>Ready-Made Sounds</h3>}
      <div className="presets">{PRESETS.map((p) => row(p, p.style))}</div>
    </Sheet>
  );
}
