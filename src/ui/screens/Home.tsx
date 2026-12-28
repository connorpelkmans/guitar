import type { ReactNode } from 'react';
import { useApp } from '../../app/state';
import { describeSpot, dueSpots, restingSpots } from '../../coach/weakspots';
import { PATHS, itemsOf, nextStep } from '../../coach/lessons';
import { CHORD_ORDER } from '../../engine/music';
import { Button, useKeys } from '../bits';
import { go } from '../route';
import { routeOf } from './Play';

export function Home(): ReactNode {
  const app = useApp();
  const now = new Date();
  const due = dueSpots(app.progress.weakSpots, now);
  const resting = restingSpots(app.progress.weakSpots, now);
  const firstOpen = CHORD_ORDER.find((c) => !app.progress.chords[c]?.passes) ?? 'Em';
  const start = due[0]?.chord ?? firstOpen;
  const items = app.progress.items;
  useKeys({ d: () => go(`/doctor/${start}`), ...Object.fromEntries(PATHS.map((p, i) => [String(i + 1), () => go(`/path/${p.id}`)])) });

  return (
    <main className="screen">
      <section className="hero">
        <div className="stack">
          <h1>Chord Doctor</h1>
          <p className="big soft">
            {due.length > 0
              ? `Back for another look: the ${describeSpot(due[0])}${due.length > 1 ? ` and ${due.length - 1} more` : ''}.`
              : resting.length > 0
                ? `The ${describeSpot(resting[0])} comes back soon. Today, make another chord ring.`
                : 'Strum a chord and see which strings ring, and which don’t.'}
          </p>
          <div><Button kind="main" hotkey="D" onClick={() => go(`/doctor/${start}`)}>{due.length > 0 ? `Check ${start} again` : `Start with ${start}`}</Button></div>
        </div>
        <div className="chordpick">
          {CHORD_ORDER.map((c) => {
            const p = app.progress.chords[c];
            const isDue = due.some((s) => s.chord === c);
            return (
              <button key={c} className={isDue ? 'due' : ''} onClick={() => go(`/doctor/${c}`)}>
                {c}
                <small>{isDue ? '! review' : p?.passes ? '✓ passed' : 'new'}</small>
              </button>
            );
          })}
        </div>
      </section>
      <section className="paths" aria-label="Learning paths">
        {PATHS.map((p, i) => {
          const all = itemsOf(p.id);
          const done = all.filter((x) => items[x.id]?.passedAt).length;
          const next = nextStep(p.id, items);
          return (
            <div key={p.id} className="path">
              <button className="pathhead" onClick={() => go(`/path/${p.id}`)}>
                <h2>{p.title} <kbd>{i + 1}</kbd></h2>
                <span className="soft">{p.about}</span>
              </button>
              <div className="bar" role="img" aria-label={`${done} of ${all.length} passed`}><i style={{ width: `${(100 * done) / all.length}%` }} /></div>
              <div className="soft small">{done} of {all.length} passed</div>
              {next ? <Button onClick={() => go(routeOf(next))}>{done > 0 ? 'Next' : 'Start'}: {next.title}</Button> : <div className="passed">✓ All done. Play your favourites.</div>}
            </div>
          );
        })}
      </section>
      <nav className="tools" aria-label="Tools">
        <Button onClick={() => go('/tuner')}>Tuner</Button>
        <Button onClick={() => go('/calibrate')}>{app.profile ? 'Calibration' : 'Calibrate my guitar'}</Button>
        <Button onClick={() => go('/setup')}>Input setup</Button>
        <Button onClick={() => go('/echo')}>Echo mode</Button>
        <Button onClick={() => go('/lab')}>Test Lab</Button>
        <Button onClick={() => go('/debug')}>Debug view</Button>
      </nav>
    </main>
  );
}
