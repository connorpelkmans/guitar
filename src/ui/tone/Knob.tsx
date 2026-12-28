/** Knobs, sliders and toggles you can drag, scroll or move with the arrow keys. */
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { AmpLook, Control, PedalLook } from '../../audio/rig/catalog';
import { shade } from './textures';

export type KnobKind = AmpLook['knob'] | PedalLook['knob'];

/** What someone reads next to a knob. */
export const readout = (c: Control, v: number): string => (c.options ? c.options[Math.round(v)] ?? '' : c.slider ? `${v > 5.05 ? '+' : v < 4.95 ? '−' : ''}${Math.abs((v - 5) * 3).toFixed(0)} dB` : v.toFixed(1).replace(/\.0$/, ''));

const TICKS = Array.from({ length: 11 }, (_, i) => i);

/** The knob itself, seen from above. Only the pointer turns; the light stays where it is. */
export function KnobFace(props: { kind: KnobKind; turn: number; ink: string; ticks?: number }): ReactNode {
  const { kind, ink } = props;
  const angle = -150 + 300 * Math.min(1, Math.max(0, props.turn));
  const steps = props.ticks ? Array.from({ length: props.ticks }, (_, i) => i) : TICKS;
  const dark = ['cap', 'skirt', 'pointer', 'black', 'chicken'].includes(kind);
  const body = kind === 'cream' ? '#ece0c2' : kind === 'white' ? '#f2f2ee' : kind === 'silver' || kind === 'chrome' ? '#c3c8cd' : '#1b1b1d';
  const r = kind === 'skirt' ? 25 : kind === 'chicken' ? 20 : 31;
  return (
    <svg className="knobface" viewBox="0 0 100 100" aria-hidden>
      {steps.map((i) => {
        const a = ((-150 + (300 * i) / (steps.length - 1)) * Math.PI) / 180;
        const far = i % 5 === 0 || props.ticks ? 48.5 : 46.5;
        return <line key={i} x1={50 + Math.sin(a) * 41.5} y1={50 - Math.cos(a) * 41.5} x2={50 + Math.sin(a) * far} y2={50 - Math.cos(a) * far} stroke={ink} strokeWidth={i % 5 === 0 ? 2.4 : 1.5} strokeLinecap="round" opacity={0.85} />;
      })}
      <ellipse cx={52} cy={56} rx={36} ry={35} fill="#000" opacity={0.35} />
      {kind === 'skirt' && <circle cx={50} cy={50} r={37} fill="#151517" stroke="#3a3a3e" strokeWidth={1} />}
      <circle cx={50} cy={50} r={kind === 'skirt' ? r : kind === 'chicken' ? 24 : 35} fill={body} stroke={dark ? '#5a5a60' : shade(body, -0.35)} strokeWidth={dark ? 1.8 : 1.2} />
      <g transform={`rotate(${angle} 50 50)`}>
        {kind === 'chicken' && (
          <>
            <path d="M50 10C56 20 60 30 61 44C63 58 66 68 62 78Q50 88 38 78C34 68 37 58 39 44C40 30 44 20 50 10Z" fill="#26221f" stroke="#5a524b" strokeWidth={1.3} />
            <path d="M50 14V40" stroke="#f7efdb" strokeWidth={4} strokeLinecap="round" />
          </>
        )}
        {(kind === 'black' || kind === 'cream' || kind === 'white' || kind === 'pointer' || kind === 'cap') && Array.from({ length: 24 }, (_, i) => (
          <line key={i} x1={50} y1={16} x2={50} y2={20} transform={`rotate(${i * 15} 50 50)`} stroke={dark ? '#3e3e43' : shade(body, -0.22)} strokeWidth={2.4} />
        ))}
        {kind === 'skirt' && <path d="M50 14V30" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" />}
      </g>
      {kind !== 'chicken' && (
        <>
          <circle cx={50} cy={50} r={kind === 'skirt' ? 19 : 27} fill={kind === 'cap' ? '#cfa84f' : kind === 'skirt' ? '#c8ccd0' : body} />
          <path d={`M${50 - (kind === 'skirt' ? 18 : 26)} 50a${kind === 'skirt' ? 18 : 26} ${kind === 'skirt' ? 18 : 26} 0 0 1 ${kind === 'skirt' ? 18 : 26} -${kind === 'skirt' ? 18 : 26}`} fill="none" stroke="#fff" strokeWidth={3} opacity={dark && kind !== 'cap' && kind !== 'skirt' ? 0.16 : 0.5} strokeLinecap="round" />
          <circle cx={50} cy={50} r={kind === 'skirt' ? 19 : 27} fill="none" stroke="#000" strokeWidth={1} opacity={0.3} />
        </>
      )}
      {kind !== 'chicken' && kind !== 'skirt' && (
        <g transform={`rotate(${angle} 50 50)`}>
          <path d={kind === 'cap' ? 'M50 15V26' : 'M50 16V40'} stroke={dark ? '#fff' : '#17181a'} strokeWidth={kind === 'cap' ? 4.6 : 5} strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

export interface Turning {
  control: Control;
  value: number;
  onTurn: (v: number) => void;
  /** Said when a finger, the mouse or the keyboard is on it. */
  onTouch?: (c: Control, v: number) => void;
  /** For the mouse only: the same control stands next to it, bigger, for the keyboard and screen readers. */
  double?: boolean;
}

const tidy = (c: Control, v: number): number => {
  const hi = c.options ? c.options.length - 1 : 10;
  const x = Math.min(hi, Math.max(0, v));
  return c.options ? Math.round(x) : Math.round(x * 10) / 10;
};

/** Everything a knob and a slider have in common. */
function useTurning(p: Turning, pixels: number): Record<string, unknown> & { ref: React.RefObject<HTMLDivElement | null> } {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef(p);
  live.current = p;
  const drag = useRef<{ x: number; y: number; v: number } | null>(null);
  const hi = p.control.options ? p.control.options.length - 1 : 10;
  const go = (v: number): void => {
    const next = tidy(live.current.control, v);
    if (next !== live.current.value) live.current.onTurn(next);
    live.current.onTouch?.(live.current.control, next);
  };
  useEffect(() => {
    const el = ref.current!;
    let sum = 0;
    // React listens passively to the wheel, and the page would scroll away under the knob.
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      sum += e.deltaY;
      const c = live.current.control;
      const notch = c.options ? 90 : 25;
      const n = Math.trunc(sum / notch);
      if (n === 0) return;
      sum -= n * notch;
      go(live.current.value - n * (c.options ? 1 : 0.1));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  return {
    ref,
    ...(p.double ? { 'aria-hidden': true } : { role: 'slider', tabIndex: 0, 'aria-label': p.control.name, 'aria-valuemin': 0, 'aria-valuemax': hi, 'aria-valuenow': p.value, 'aria-valuetext': readout(p.control, p.value) }),
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.focus({ preventScroll: true });
      e.preventDefault();
      drag.current = { x: e.clientX, y: e.clientY, v: p.value };
      p.onTouch?.(p.control, p.value);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d) return;
      const far = e.shiftKey ? pixels * 4 : pixels;
      go(d.v + ((d.y - e.clientY + (p.control.slider ? 0 : e.clientX - d.x)) / far) * hi);
    },
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
    onPointerEnter: () => p.onTouch?.(p.control, p.value),
    onFocus: () => p.onTouch?.(p.control, p.value),
    onDoubleClick: () => go(p.control.def),
    onKeyDown: (e: KeyboardEvent) => {
      const step = p.control.options ? 1 : e.shiftKey ? 0.1 : 0.5;
      const to = { ArrowUp: p.value + step, ArrowRight: p.value + step, ArrowDown: p.value - step, ArrowLeft: p.value - step, PageUp: p.value + 2, PageDown: p.value - 2, Home: 0, End: hi }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      go(to);
    },
  };
}

export function Knob(props: Turning & { kind: KnobKind; ink: string }): ReactNode {
  const { control: c, value } = props;
  return (
    <div className="ctl">
      <div className="knob" {...useTurning(props, 170)}>
        <KnobFace kind={props.kind} ink={props.ink} turn={value / (c.options ? c.options.length - 1 : 10)} ticks={c.options?.length} />
      </div>
      <span className="ctlname">{c.name}</span>
      <span className="ctlvalue num">{readout(c, value)}</span>
    </div>
  );
}

export function Fader(props: Turning): ReactNode {
  return (
    <div className="ctl fader">
      <div className="slot" {...useTurning(props, 110)}><i style={{ bottom: `${props.value * 8.4}%` }} /></div>
      <span className="ctlname">{props.control.name}</span>
      <span className="ctlvalue num">{readout(props.control, props.value)}</span>
    </div>
  );
}

/** Two or three positions: a click goes to the next one. */
export function Toggle(props: Turning): ReactNode {
  const { control: c, value } = props;
  const n = c.options!.length;
  return (
    <div className="ctl">
      <button
        className="bat" aria-label={`${c.name}: ${c.options![value]}`} aria-hidden={props.double} tabIndex={props.double ? -1 : undefined}
        onClick={() => { const v = (value + 1) % n; props.onTurn(v); props.onTouch?.(c, v); }}
        onPointerEnter={() => props.onTouch?.(c, value)} onFocus={() => props.onTouch?.(c, value)}
      >
        <i style={{ transform: `translate(-50%, -50%) rotate(${n === 2 ? (value ? 0 : 180) : value * -90 + 180}deg)` }} />
      </button>
      <span className="ctlname">{c.name}</span>
      <span className="ctlvalue">{c.options![value]}</span>
    </div>
  );
}

export function AnyControl(props: Turning & { kind: KnobKind; ink: string }): ReactNode {
  if (props.control.slider) return <Fader {...props} />;
  return props.control.options && props.control.options.length <= 3 ? <Toggle {...props} /> : <Knob {...props} />;
}

/** The same, only to look at. */
export function StillControl(props: { control: Control; value: number; kind: KnobKind; ink: string }): ReactNode {
  const { control: c, value } = props;
  return (
    <div className={`ctl ${c.slider ? 'fader' : ''}`}>
      {c.slider ? <div className="slot"><i style={{ bottom: `${value * 8.4}%` }} /></div>
        : c.options && c.options.length <= 3 ? <span className="bat"><i style={{ transform: `translate(-50%, -50%) rotate(${c.options.length === 2 ? (value ? 0 : 180) : value * -90 + 180}deg)` }} /></span>
        : <div className="knob"><KnobFace kind={props.kind} ink={props.ink} turn={value / (c.options ? c.options.length - 1 : 10)} ticks={c.options?.length} /></div>}
      <span className="ctlname">{c.name}</span>
    </div>
  );
}
