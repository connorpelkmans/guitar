import type { ReactNode } from 'react';
import { useApp } from '../../app/state';
import { describeSpot, dueSpots, restingSpots } from '../../coach/weakspots';
import { PATHS, itemsOf, nextStep } from '../../coach/lessons';
import { CHORDS, CHORD_ORDER } from '../../engine/music';
import { Button, ChordGlyph, useKeys } from '../bits';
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
  useKeys({ a: () => go('/add'), 4: () => go('/pop'), t: () => go('/tone'), d: () => go(`/doctor/${start}`), ...Object.fromEntries(PATHS.map((p, i) => [String(i + 1), () => go(`/path/${p.id}`)])) });

  return (
    <main className="screen">
      <section className="hero">
        <div className="row spread">
          <div>
            <h1>Chord Doctor</h1>
            <p className="big soft">
              {due.length > 0
                ? `Back for another look: the ${describeSpot(due[0])}${due.length > 1 ? ` and ${due.length - 1} more` : ''}.`
                : resting.length > 0
                  ? `The ${describeSpot(resting[0])} comes back soon. Today, make another chord ring.`
                  : 'Strum a chord and see which strings ring, and which don’t.'}
            </p>
          </div>
          <Button kind="main" hotkey="D" onClick={() => go(`/doctor/${start}`)}>{due.length > 0 ? `Check ${start} Again` : `Start With ${start}`}</Button>
        </div>
        <div className="chordpick">
          {CHORD_ORDER.map((c) => {
            const isDue = due.some((s) => s.chord === c);
            const passed = !!app.progress.chords[c]?.passes;
            return (
              <button key={c} onClick={() => go(`/doctor/${c}`)}>
                <ChordGlyph frets={CHORDS[c].frets} />
                <span><b>{c}</b><small className={isDue ? 'due' : passed ? 'passed' : ''}>{isDue ? '! Review' : passed ? '✓ Passed' : 'New'}</small></span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="paths" aria-label="Learning Paths">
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
              <div>
                <div className="frets" role="img" aria-label={`${done} of ${all.length} Passed`}>
                  {all.map((x) => <i key={x.id} className={items[x.id]?.passedAt ? 'on' : x.id === next?.id && done > 0 ? 'next' : ''} />)}
                </div>
                <div className="soft small count">{done} of {all.length} Passed</div>
              </div>
              {next ? <Button onClick={() => go(routeOf(next))}>{done > 0 ? 'Next' : 'Start'}: {next.title}</Button> : <div className="passed">✓ All done. Play your favourites.</div>}
            </div>
          );
        })}
      </section>
      <div className="bands">
        <section className="addband">
          <div className="grow">
            <h2>Pop</h2>
            <span className="soft">The chords behind big hits, and new songs in today’s sounds.</span>
          </div>
          <Button hotkey="4" onClick={() => go('/pop')}>Play Pop</Button>
        </section>
        <section className="addband">
          <div className="grow">
            <h2>Your Own Songs</h2>
            <span className="soft">Any tab becomes a song: a photo, PDF, text or Guitar Pro file.</span>
          </div>
          <Button hotkey="A" onClick={() => go('/add')}>Add a Song</Button>
        </section>
      </div>
      <nav className="tools" aria-label="Tools">
        <Button small kind="quiet" hotkey="T" onClick={() => go('/tone')}>Tone</Button>
        <Button small kind="quiet" onClick={() => go('/guitars')}>Guitars</Button>
        <Button small kind="quiet" onClick={() => go('/tuner')}>Tuner</Button>
        <Button small kind="quiet" onClick={() => go('/calibrate')}>{app.profile ? 'Calibration' : 'Calibrate My Guitar'}</Button>
        <Button small kind="quiet" onClick={() => go('/setup')}>Input Setup</Button>
        <Button small kind="quiet" onClick={() => go('/echo')}>Echo Mode</Button>
        <Button small kind="quiet" onClick={() => go('/lab')}>Test Lab</Button>
        <Button small kind="quiet" onClick={() => go('/debug')}>Debug View</Button>
      </nav>
    </main>
  );
}
