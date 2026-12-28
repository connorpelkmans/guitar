/** Pedals as you'd see them on the floor. Everything is measured in em, so one drawing works at every size. */
import type { CSSProperties, ReactNode } from 'react';
import type { Control, PedalInfo } from '../../audio/rig/catalog';
import { AnyControl, StillControl } from './Knob';
import { finish, shade } from './textures';

/** Width and height, em. */
export const PEDAL_SIZE: Record<PedalInfo['look']['shape'], readonly [number, number]> = { box: [10, 17], stomp: [11, 17], wide: [15.5, 15], round: [15.5, 15.5], treadle: [10.5, 18.5], unit: [25, 14.5] };

export function PedalView(props: {
  info: PedalInfo;
  values: Readonly<Record<string, number>>;
  on: boolean;
  /** Without it the pedal is a picture. */
  onTurn?: (id: string, v: number) => void;
  onTouch?: (c: Control, v: number) => void;
  onStep?: () => void;
}): ReactNode {
  const { info, values, on } = props;
  const { look } = info;
  const [w, h] = PEDAL_SIZE[look.shape];
  const style = {
    width: `${w}em`, height: `${h}em`, color: look.ink, background: finish(look),
    '--edge-lit': shade(look.body, 0.35), '--edge-dark': shade(look.body, -0.45), '--accent': look.accent, '--lamp': look.lamp, '--n': info.controls.filter((c) => !c.slider).length,
  } as CSSProperties;
  const turn = props.onTurn;
  const controls = info.controls.map((c) => (turn
    ? <AnyControl key={c.id} control={c} value={values[c.id] ?? c.def} kind={look.knob} ink={look.ink} onTurn={(v) => turn(c.id, v)} onTouch={props.onTouch} double />
    : <StillControl key={c.id} control={c} value={values[c.id] ?? c.def} kind={look.knob} ink={look.ink} />));
  const lamp = <span className={`led ${on ? 'lit' : ''}`} aria-hidden />;
  const step = props.onStep
    ? <button className="footswitch" role="switch" aria-checked={on} aria-label={info.name} onClick={props.onStep}><i /></button>
    : <span className="footswitch"><i /></span>;
  const name = <div className={`pedalname n-${info.id}`}><b>{info.name}</b><small>{info.kind}</small></div>;
  return (
    <div className={`pedal ${look.shape} ${on ? 'on' : ''}`} style={style} aria-hidden={turn ? undefined : true}>
      {look.shape !== 'round' && look.shape !== 'treadle' && <><s className="screw a" /><s className="screw b" /><s className="screw c" /><s className="screw d" /></>}
      {look.shape === 'treadle' && <div className="rubber"><span className="ribs" />{name}</div>}
      {look.shape === 'unit' && <div className="tapewindow"><i /><i /><u /></div>}
      <div className={`controls ${info.controls[0].slider ? 'faders' : ''}`}>{controls}</div>
      {look.shape !== 'treadle' && name}
      {look.shape === 'stomp' ? <>{lamp}<div className="plate">{step}</div></> : <div className="foot">{lamp}{step}</div>}
    </div>
  );
}
