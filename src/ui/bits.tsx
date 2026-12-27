/** Small shared pieces: buttons with shortcuts, notices, the chord diagram. */
import { useEffect, useRef, type ReactNode } from 'react';
import { audio } from '../app/state';
import type { StringState } from '../engine/chord';
import { STRINGS, type Chord } from '../engine/music';
import type { SessionEvent } from '../engine/session';

export type KeyMap = Record<string, (() => void) | undefined>;

/** Keys are lower-case `event.key` values; "space" for the space bar. */
export function useKeys(map: KeyMap): void {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) && (t as HTMLInputElement).type !== 'checkbox') return;
      const key = e.key === ' ' ? 'space' : e.key.toLowerCase();
      const fn = ref.current[key];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function useAudioEvents(handler: (e: SessionEvent) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => audio.on((e) => ref.current(e)), []);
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
      {props.children}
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
  ringing: { word: 'rings', mark: '✓', color: 'var(--good)' },
  weak: { word: 'weak', mark: '~', color: 'var(--warn)' },
  dead: { word: 'silent', mark: '✕', color: 'var(--bad)' },
  uncertain: { word: 'unsure', mark: '?', color: 'var(--unsure)' },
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
    <svg className="diagram" viewBox={`0 0 440 ${bottom + 84}`} role="img" aria-label={props.label ?? 'Chord diagram'}>
      <rect x={x(0) - 4} y={top - 8} width={x(5) - x(0) + 8} height={9} rx={3} fill="var(--cream)" />
      {Array.from({ length: frets }, (_, i) => (
        <line key={i} x1={x(0)} x2={x(5)} y1={top + (i + 1) * fretH} y2={top + (i + 1) * fretH} stroke="var(--line)" strokeWidth={3} />
      ))}
      {STRINGS.map((str) => {
        const f = chord.frets[str.index];
        const mark = marks?.[str.index] ?? null;
        const look = mark ? STATE_LOOK[mark] : null;
        const off = f === null;
        const color = look ? look.color : off ? 'var(--line)' : 'var(--soft)';
        const isAsked = asking === str.index;
        return (
          <g key={str.index}>
            {isAsked && <rect x={x(str.index) - 29} y={6} width={58} height={bottom + 72} rx={14} fill="none" stroke="var(--pilot)" strokeWidth={5} />}
            <line
              x1={x(str.index)} x2={x(str.index)} y1={top} y2={bottom} stroke={color}
              strokeWidth={7 - str.index * 0.8}
              strokeDasharray={mark === 'dead' ? '3 13' : mark === 'uncertain' ? '14 9' : off ? '2 10' : undefined}
              strokeLinecap="round"
            />
            <text x={x(str.index)} y={36} textAnchor="middle" fontFamily="var(--display)" fontWeight={700} fontSize={30} fill={off ? 'var(--soft)' : 'var(--cream)'}>
              {str.letter}
            </text>
            <text x={x(str.index)} y={72} textAnchor="middle" fontFamily="var(--display)" fontWeight={700} fontSize={26} fill="var(--soft)">
              {f === null ? 'x' : f === 0 ? 'o' : ''}
            </text>
            {f !== null && f > 0 && (
              <>
                <circle cx={x(str.index)} cy={top + (f - 0.5) * fretH} r={25} fill="var(--cream)" />
                <text x={x(str.index)} y={top + (f - 0.5) * fretH + 11} textAnchor="middle" fontFamily="var(--display)" fontWeight={700} fontSize={32} fill="#14201a">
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
