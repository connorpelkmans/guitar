/** Amps: the whole thing standing on the floor, and its front close enough to turn the knobs. Measured in em. */
import type { CSSProperties, ReactNode } from 'react';
import { cabInfo, type AmpInfo, type CabId, type Control } from '../../audio/rig/catalog';
import { AnyControl, StillControl } from './Knob';
import { cloth, covering, isLight, panel, shade } from './textures';

const skin = (amp: AmpInfo): CSSProperties => ({
  '--skin': covering(amp.look), '--skin-dark': shade(amp.look.covering, -0.55), '--skin-lit': shade(amp.look.covering, 0.3), '--cloth': cloth(amp.look), '--metal': panel(amp.look.panel), '--ink': amp.look.ink,
  '--metal-lit': shade(amp.look.panel, 0.45), '--metal-dark': shade(amp.look.panel, -0.5), '--piping': amp.look.piping ?? 'transparent', '--lamp': amp.look.lamp,
  '--skin-size': amp.look.weave === 'tweed' ? '0.5em' : '5em', '--cloth-size': amp.look.cloth === 'diamond' ? '1.5em' : amp.look.cloth === 'stripe' ? '0.9em' : '0.42em',
}) as CSSProperties;

const Logo = (props: { amp: AmpInfo }): ReactNode => <span className={`logo l-${props.amp.id} ${isLight(props.amp.look.grille) ? 'onlight' : ''}`}>{props.amp.name.replace(/ \d+$/, '')}</span>;

const Speakers = (props: { n: 1 | 2 | 4 }): ReactNode => <span className={`speakers s${props.n}`}>{Array.from({ length: props.n }, (_, i) => <i key={i} />)}</span>;

/** One em is five centimetres. */
export function AmpPicture(props: { amp: AmpInfo; cab: CabId; on: boolean }): ReactNode {
  const { amp } = props;
  const [w, h] = amp.look.size.map((m) => m * 20);
  const cab = cabInfo(props.cab);
  const combo = amp.look.type === 'combo';
  // A combo keeps its own speakers in the picture; a head stands on whatever cabinet was chosen.
  const [cw, ch] = cab.look.speakers === 4 ? cab.look.size.map((m) => m * 20) : [Math.max(w, cab.look.speakers === 1 ? 11 : 14.6), 9.6];
  const knobs = <div className="tinypanel"><span className={`lamp ${props.on ? 'lit' : ''}`} />{amp.controls.map((c) => <i key={c.id} />)}</div>;
  return (
    <div className={`amppic ${combo ? 'combo' : 'tower'}`} style={skin(amp)} aria-hidden>
      <div className={`ampbox ${combo ? '' : 'head'}`} style={{ width: `${w}em`, height: `${h}em` }}>
        <span className="handle" />
        {combo && knobs}
        <div className="grille">{combo && <Speakers n={amp.cab === 'open112' ? 1 : 2} />}<Logo amp={amp} /></div>
        {!combo && knobs}
      </div>
      {!combo && <div className="ampbox cab" style={{ width: `${cw}em`, height: `${ch}em` }}><div className="grille"><Speakers n={cab.look.speakers} /></div></div>}
    </div>
  );
}

export function AmpFace(props: { amp: AmpInfo; values: Readonly<Record<string, number>>; on: boolean; onTurn?: (id: string, v: number) => void; onTouch?: (c: Control, v: number) => void }): ReactNode {
  const { amp, values, onTurn } = props;
  const { look } = amp;
  const grille = <div className="grille"><Logo amp={amp} /></div>;
  const front = (
    <div className="ampanel">
      {amp.controls.map((c) => (onTurn
        ? <AnyControl key={c.id} control={c} value={values[c.id] ?? c.def} kind={look.knob} ink={look.ink} onTurn={(v) => onTurn(c.id, v)} onTouch={props.onTouch} />
        : <StillControl key={c.id} control={c} value={values[c.id] ?? c.def} kind={look.knob} ink={look.ink} />))}
      <span className="power"><span className={`lamp ${props.on ? 'lit' : ''}`} /><small>{props.on ? 'On' : 'Standby'}</small></span>
    </div>
  );
  return (
    <div className={`ampface ${look.type} ${look.weave}`} style={{ ...skin(amp), '--n': amp.controls.length } as CSSProperties}>
      {look.type === 'combo' ? <>{front}{grille}</> : <>{grille}{front}</>}
    </div>
  );
}
