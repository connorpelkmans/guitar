import { useEffect, useRef, useState, type ReactNode } from 'react';
import { audio } from '../app/state';
import { sim } from '../app/sim';
import { STRINGS, centsBetween, midiToHz, noteName, pitchClassName } from '../engine/music';
import { isStandard } from '../engine/tuning';
import { useAudioEvents } from './bits';
import { headline, titleCase } from './title';
import { setTuned } from './tuned';

export const IN_TUNE_CENTS = 5;

/** Which open string is being tuned: the nearest one, within a couple of frets. */
function nearestString(hz: number, open: readonly number[]): { string: number; cents: number } | null {
  const all = open.map((m, string) => ({ string, cents: centsBetween(hz, midiToHz(m)) }));
  const best = all.reduce((a, b) => (Math.abs(b.cents) < Math.abs(a.cents) ? b : a));
  return Math.abs(best.cents) < 260 ? best : null;
}

const STANDARD: readonly number[] = STRINGS.map((s) => s.midi);

/** `open`: what the strings should sound like, thickest first. Standard tuning when left out. */
export function TunerView(props: { open?: readonly number[]; onAllTuned?: () => void }): ReactNode {
  const open = props.open ?? STANDARD;
  const usual = isStandard(open);
  const letter = (s: number): string => (usual ? STRINGS[s].letter : pitchClassName(open[s]).replace('#', '♯'));
  const [now, setNow] = useState<{ string: number; cents: number } | null>(null);
  const [done, setDone] = useState<boolean[]>(Array<boolean>(6).fill(false));
  const hold = useRef<{ string: number; since: number; cents: number; last: number } | null>(null);
  const seen = useRef(0);
  const told = useRef(false);

  useEffect(() => {
    audio.command({ type: 'tuner', on: true });
    return () => audio.command({ type: 'tuner', on: false });
  }, []);

  // The simulated guitar plays whichever string is still missing.
  const missing = done.indexOf(false);
  useEffect(() => {
    sim.ask(missing >= 0 ? { kind: 'pluck', string: missing, fret: open[missing] - STANDARD[missing] } : null);
  }, [missing]);
  useEffect(() => () => sim.ask(null), []);

  useAudioEvents((e) => {
    if (e.type === 'level') {
      if (now && e.time - seen.current > 1.2) setNow(null);
      return;
    }
    if (e.type !== 'pitch') return;
    const n = nearestString(e.hz, open);
    if (!n) return;
    seen.current = e.time;
    const h = hold.current;
    const smooth = h && h.string === n.string && e.time - h.last < 0.3 ? h.cents + 0.35 * (n.cents - h.cents) : n.cents;
    const inside = Math.abs(smooth) <= IN_TUNE_CENTS;
    hold.current = { string: n.string, cents: smooth, last: e.time, since: h && h.string === n.string && inside && h.since > 0 ? h.since : inside ? e.time : 0 };
    setNow({ string: n.string, cents: smooth });
    if (inside && e.time - hold.current.since > 0.5) {
      setDone((d) => (d[n.string] ? d : d.map((v, i) => v || i === n.string)));
    }
  });

  useEffect(() => {
    if (done.every(Boolean) && !told.current) {
      told.current = true;
      setTuned(open);
      props.onAllTuned?.();
    }
  }, [done, props, open]);

  const cents = now?.cents ?? 0;
  const ok = now !== null && Math.abs(cents) <= IN_TUNE_CENTS;
  const text = !now ? 'Pick one open string' : ok ? 'In tune' : cents < 0 ? 'Too low: tighten' : 'Too high: loosen';
  const x = Math.max(-50, Math.min(50, cents));
  return (
    <div className="tuner">
      <div className="note" style={{ color: ok ? 'var(--good)' : 'var(--cream)' }}>{now ? letter(now.string) : '–'}</div>
      <svg className="needle" viewBox="-300 0 600 92" role="img" aria-label={text}>
        <rect x={-IN_TUNE_CENTS * 5.6} y={10} width={IN_TUNE_CENTS * 11.2} height={72} rx={10} fill="var(--good)" fillOpacity={ok ? 0.34 : 0.16} />
        {Array.from({ length: 21 }, (_, i) => (i - 10) * 5).map((c) => (
          <line key={c} x1={c * 5.6} x2={c * 5.6} y1={c % 25 === 0 ? 26 : 36} y2={c % 25 === 0 ? 66 : 56} stroke={c === 0 ? 'var(--good)' : 'var(--line)'} strokeWidth={c % 25 === 0 ? 4 : 3} strokeLinecap="round" />
        ))}
        {now && <line x1={x * 5.6} x2={x * 5.6} y1={8} y2={84} stroke={ok ? 'var(--good)' : 'var(--pilot)'} strokeWidth={9} strokeLinecap="round" />}
      </svg>
      <div className="say" role="status">{headline(text)}</div>
      <div className="also num">{now ? `${cents > 0 ? '+' : ''}${cents.toFixed(0)} cents` : ' '}</div>
      <div className="strings">
        {STRINGS.map((s) => (
          <div key={s.index} className={`stringcard ${done[s.index] ? 'ok' : ''} ${now?.string === s.index ? 'on' : ''}`}>
            {letter(s.index)}
            <small>{done[s.index] ? '✓ Tuned' : now?.string === s.index ? 'Tuning' : !usual ? noteName(open[s.index]).replace('#', '♯') : s.name.length > 1 ? titleCase(s.name.split(' ')[0]) : ''}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
