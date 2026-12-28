import type { ReactNode } from 'react';
import type { Shape } from '../../engine/shapes';

/** Small chord box beside the tab. Starts higher up the neck when it has to. */
export function MiniChord(props: { name: string; shape: Shape | null }): ReactNode {
  const { name, shape } = props;
  const used = (shape?.frets ?? []).filter((f): f is number => f !== null && f > 0);
  const base = used.length && Math.max(...used) > 4 ? Math.min(...used) : 1;
  const x = (s: number): number => 28 + s * 29;
  const y = (f: number): number => 34 + f * 40;
  return (
    <figure className="minichord" aria-label={`Chord ${name}`}>
      <figcaption>{name}</figcaption>
      {shape && (
        <svg viewBox="0 0 201 204" role="img" aria-label={`${name}: ${shape.frets.map((f) => f ?? 'x').join(' ')}`}>
          {[0, 1, 2, 3, 4].map((f) => <line key={f} x1={x(0)} x2={x(5)} y1={y(f)} y2={y(f)} stroke="var(--line)" strokeWidth={2.5} />)}
          {shape.frets.map((f, s) => (
            <g key={s}>
              <line x1={x(s)} x2={x(s)} y1={y(0)} y2={y(4)} stroke="var(--line)" strokeWidth={2.5} />
              {f === 0 && <circle cx={x(s)} cy={14} r={6} fill="none" stroke="var(--soft)" strokeWidth={2.5} />}
              {f === null && <path d={`M${x(s) - 5.5} 8.5l11 11m0-11l-11 11`} stroke="var(--soft)" strokeWidth={2.5} strokeLinecap="round" />}
              {f !== null && f > 0 && (
                <>
                  <circle cx={x(s)} cy={y(f - base + 0.5)} r={14.5} fill="var(--cream)" />
                  <text x={x(s)} y={y(f - base + 0.5) + 7} textAnchor="middle" fontSize={20} fontWeight={600} fill="var(--ink)">{shape.fingers[s] || ''}</text>
                </>
              )}
            </g>
          ))}
          {base === 1 ? <rect x={x(0) - 2} y={y(0) - 5} width={x(5) - x(0) + 4} height={7} rx={2} fill="var(--cream)" /> : <text x={2} y={y(0.5) + 7} fontSize={21} fontWeight={600} fill="var(--soft)">{base}</text>}
        </svg>
      )}
    </figure>
  );
}
