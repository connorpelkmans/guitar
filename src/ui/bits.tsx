/** Small shared pieces: buttons with shortcuts, notices, the chord diagram. */
import { Children, useEffect, useRef, type ReactNode } from 'react';
import { audio } from '../app/state';
import { titleCase } from './title';
import type { StringState } from '../engine/chord';
import { STRINGS, type Chord } from '../engine/music';
import type { SessionEvent } from '../engine/session';

export type KeyMap = Record<string, (() => void) | undefined>;

/** Keys are lower-case `event.key` values; "space" for the space bar. */
/** `last`: only when no screen used the key. */
export function useKeys(map: KeyMap, last = false): void {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      const t = e.target as HTMLElement;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) && !/^(checkbox|range)$/.test((t as HTMLInputElement).type)) return;
      const key = e.key === ' ' ? 'space' : e.key.toLowerCase();
      const fn = ref.current[key];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey, !last);
    return () => window.removeEventListener('keydown', onKey, !last);
  }, []);
}

export function useAudioEvents(handler: (e: SessionEvent) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => audio.on((e) => ref.current(e)), []);
}

/** Button text is always in title case, also when it is put together from a few pieces. */
function label(children: ReactNode): ReactNode {
  const parts = Children.toArray(children);
  return parts.length > 0 && parts.every((c) => typeof c === 'string' || typeof c === 'number') ? titleCase(parts.join('')) : children;
}

export function Button(props: {
  children: ReactNode;
  onClick: () => void;
  hotkey?: string;
  kind?: 'main' | 'quiet';
  small?: boolean;
  on?: boolean;
  disabled?: boolean;
  title?: string;
}): ReactNode {
  const cls = ['btn', props.kind, props.small && 'sm', props.on && 'on'].filter(Boolean).join(' ');
  return (
    <button className={cls} onClick={props.onClick} disabled={props.disabled} title={props.title} aria-pressed={props.on}>
      {label(props.children)}
      {props.hotkey && <kbd>{props.hotkey}</kbd>}
    </button>
  );
}

export function Notice(props: { kind?: 'good' | 'warn' | 'bad'; children: ReactNode }): ReactNode {
  const mark = props.kind === 'good' ? '✓' : props.kind === 'bad' ? '✕' : props.kind === 'warn' ? '!' : 'i';
  return (
    <div className={`notice ${props.kind ?? ''}`} role={props.kind === 'bad' || props.kind === 'warn' ? 'alert' : undefined}>
      <span className="mark" aria-hidden>{mark}</span>
      <div className="grow">{props.children}</div>
    </div>
  );
}

export const STATE_LOOK: Record<StringState, { word: string; mark: string; color: string }> = {
  ringing: { word: 'Rings', mark: '✓', color: 'var(--good)' },
  weak: { word: 'Weak', mark: '~', color: 'var(--warn)' },
  dead: { word: 'Silent', mark: '✕', color: 'var(--bad)' },
  uncertain: { word: 'Unsure', mark: '?', color: 'var(--unsure)' },
};

/** Chord box, low E on the left. State is shown by word, symbol, line style and colour together. */
export function ChordDiagram(props: {
  chord: Pick<Chord, 'frets' | 'fingers'>;
  marks?: readonly (StringState | null)[];
  asking?: number | null;
  label?: string;
}): ReactNode {
  const { chord, marks, asking } = props;
  const x = (s: number): number => 60 + s * 64;
  const top = 92;
  const fretH = 78;
  const frets = Math.max(4, ...chord.frets.map((f) => f ?? 0));
  const bottom = top + frets * fretH;
  return (
    <svg className="diagram" viewBox={`0 0 440 ${bottom + 84}`} role="img" aria-label={props.label ?? 'Chord Diagram'}>
      <rect x={x(0) - 22} y={top} width={x(5) - x(0) + 44} height={bottom - top + 14} rx={12} fill="var(--panel)" />
      {frets >= 3 && <circle cx={(x(2) + x(3)) / 2} cy={top + 2.5 * fretH} r={11} fill="var(--hover)" />}
      {Array.from({ length: frets }, (_, i) => (
        <line key={i} x1={x(0) - 22} x2={x(5) + 22} y1={top + (i + 1) * fretH} y2={top + (i + 1) * fretH} stroke="var(--line)" strokeWidth={3} />
      ))}
      <rect x={x(0) - 22} y={top - 9} width={x(5) - x(0) + 44} height={10} rx={3} fill="var(--cream)" />
      {STRINGS.map((str) => {
        const f = chord.frets[str.index];
        const mark = marks?.[str.index] ?? null;
        const look = mark ? STATE_LOOK[mark] : null;
        const off = f === null;
        const color = look ? look.color : off ? 'var(--line)' : 'var(--soft)';
        const isAsked = asking === str.index;
        return (
          <g key={str.index}>
            {isAsked && <rect x={x(str.index) - 30} y={4} width={60} height={bottom + 76} rx={18} fill="var(--pilot)" fillOpacity={0.14} stroke="var(--pilot)" strokeWidth={3.5} />}
            <line
              x1={x(str.index)} x2={x(str.index)} y1={top} y2={bottom} stroke={color}
              strokeWidth={7 - str.index * 0.8}
              strokeDasharray={mark === 'dead' ? '3 13' : mark === 'uncertain' ? '14 9' : off ? '2 10' : undefined}
              strokeLinecap="round"
            />
            <text x={x(str.index)} y={36} textAnchor="middle" fontFamily="var(--display)" fontWeight={600} fontSize={31} fill={off ? 'var(--soft)' : 'var(--cream)'}>
              {str.letter}
            </text>
            {f === 0 && <circle cx={x(str.index)} cy={64} r={7.5} fill="none" stroke="var(--soft)" strokeWidth={3} />}
            {f === null && <path d={`M${x(str.index) - 7} 57l14 14m0-14l-14 14`} stroke="var(--soft)" strokeWidth={3} strokeLinecap="round" />}
            {f !== null && f > 0 && (
              <>
                <circle cx={x(str.index)} cy={top + (f - 0.5) * fretH} r={25} fill="var(--cream)" />
                <text x={x(str.index)} y={top + (f - 0.5) * fretH + 11} textAnchor="middle" fontFamily="var(--display)" fontWeight={600} fontSize={33} fill="var(--ink)">
                  {chord.fingers[str.index]}
                </text>
              </>
            )}
            {look && (
              <>
                <text x={x(str.index)} y={bottom + 38} textAnchor="middle" fontFamily="var(--display)" fontWeight={700} fontSize={36} fill={look.color}>{look.mark}</text>
                <text x={x(str.index)} y={bottom + 62} textAnchor="middle" fontFamily="var(--body)" fontWeight={600} fontSize={18} fill={look.color}>{look.word}</text>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** The shape of a chord at a glance, for buttons. */
export function ChordGlyph(props: { frets: readonly (number | null)[] }): ReactNode {
  const x = (s: number): number => 10 + s * 16;
  const y = (f: number): number => 19 + f * 20;
  return (
    <svg className="glyph" viewBox="0 0 100 102" aria-hidden>
      {[1, 2, 3, 4].map((f) => <line key={f} x1={x(0)} x2={x(5)} y1={y(f)} y2={y(f)} stroke="var(--line)" strokeWidth={1.6} />)}
      {props.frets.map((f, s) => (
        <g key={s}>
          <line x1={x(s)} x2={x(s)} y1={y(0)} y2={y(4)} stroke="var(--line)" strokeWidth={1.6} />
          {f === 0 && <circle cx={x(s)} cy={8} r={3.4} fill="none" stroke="var(--soft)" strokeWidth={1.6} />}
          {f === null && <path d={`M${x(s) - 3} 5l6 6m0-6l-6 6`} stroke="var(--soft)" strokeWidth={1.6} strokeLinecap="round" />}
          {f !== null && f > 0 && <circle cx={x(s)} cy={y(f - 0.5)} r={7} fill="var(--cream)" />}
        </g>
      ))}
      <rect x={x(0) - 1} y={y(0) - 3.5} width={x(5) - x(0) + 2} height={4} rx={1.5} fill="var(--cream)" />
    </svg>
  );
}

export const PlayIcon = (): ReactNode => <svg viewBox="0 0 16 16" aria-hidden><path d="M3 1.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2a.8.8 0 0 0-1.2.7z" /></svg>;
export const PauseIcon = (): ReactNode => <svg viewBox="0 0 16 16" aria-hidden><rect x="2.5" y="1.5" width="4" height="13" rx="1" /><rect x="9.5" y="1.5" width="4" height="13" rx="1" /></svg>;
