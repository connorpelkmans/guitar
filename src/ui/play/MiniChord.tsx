import type { ReactNode } from 'react';
import type { Shape } from '../../engine/shapes';

/** Small chord box beside the tab. Starts higher up the neck when it has to. */
export function MiniChord(props: { name: string; shape: Shape | null }): ReactNode {
  const { name, shape } = props;
  const used = (shape?.frets ?? []).filter((f): f is number => f !== null && f > 0);
  const base = used.length && Math.max(...used) > 4 ? Math.min(...used) : 1;
  const x = (s: number): number => 34 + s * 26;
  const y = (f: number): number => 62 + f * 34;
  return (
    <figure className="minichord" aria-label={`Chord ${name}`}>
      <figcaption>{name}</figcaption>
      {shape && (
        <svg viewBox="0 0 200 238" role="img" aria-label={`${name}: ${shape.frets.map((f) => f ?? 'x').join(' ')}`}>
          {base === 1 ? <rect x={x(0) - 2} y={y(0) - 6} width={x(5) - x(0) + 4} height={7} fill="var(--cream)" /> : <text x={6} y={y(0.5) + 7} fontSize={20} fontWeight={700} fill="var(--soft)">{base}</text>}
          {[0, 1, 2, 3, 4].map((f) => <line key={f} x1={x(0)} x2={x(5)} y1={y(f)} y2={y(f)} stroke="var(--soft)" strokeWidth={2} />)}
          {shape.frets.map((f, s) => (
            <g key={s}>
              <line x1={x(s)} x2={x(s)} y1={y(0)} y2={y(4)} stroke="var(--soft)" strokeWidth={2} />
              {(f === null || f === 0) && <text x={x(s)} y={46} textAnchor="middle" fontSize={22} fontWeight={700} fill="var(--soft)">{f === null ? '×' : '○'}</text>}
              {f !== null && f > 0 && (
                <>
                  <circle cx={x(s)} cy={y(f - base + 0.5)} r={12} fill="var(--cream)" />
                  <text x={x(s)} y={y(f - base + 0.5) + 6} textAnchor="middle" fontSize={17} fontWeight={700} fill="#14201a">{shape.fingers[s] || ''}</text>
                </>
              )}
            </g>
          ))}
        </svg>
      )}
    </figure>
  );
}
