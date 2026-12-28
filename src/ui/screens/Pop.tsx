import type { ReactNode } from 'react';
import { useApp } from '../../app/state';
import { POP, type PathItem } from '../../coach/lessons';
import { Button, useKeys } from '../bits';
import { go } from '../route';
import { Row } from './Path';
import { routeOf } from './Play';

export function Pop(): ReactNode {
  const { items } = useApp().progress;
  const next = POP.find((i) => !items[i.id]?.passedAt);
  useKeys({ n: next ? () => go(routeOf(next)) : undefined, a: () => go('/add') });
  const list = (title: string, about: string, some: PathItem[]): ReactNode => (
    <section className="stack tight">
      <h2>{title}</h2>
      <p className="soft">{about}</p>
      <div className="list">{some.map((i) => <Row key={i.id} item={i} next={i.id === next?.id} n={null} />)}</div>
    </section>
  );
  return (
    <main className="screen">
      <div className="row spread">
        <div><h1>Pop</h1><p className="soft">Big hits and new songs, with synths, claps and deep bass.</p></div>
        {next && <Button kind="main" hotkey="N" onClick={() => go(routeOf(next))}>Next: {next.title}</Button>}
      </div>
      <div className="columns">
        {list('Hit Chord Loops', 'The chords that carry the song, over a backing of my own. Easiest first.', POP.filter((i) => i.shelf === 'hits'))}
        <div className="stack">
          {list('New Pop Songs', 'Whole songs with words and a singer, written for FretCoach.', POP.filter((i) => i.shelf === 'pop'))}
          <section className="stack tight">
            <h2>Want the Real Song?</h2>
            <p className="soft">Add a tab of it. A photo, a PDF, typed text or a Guitar Pro file all work, and you can play along with your own recording.</p>
            <div><Button hotkey="A" onClick={() => go('/add')}>Add a Song</Button></div>
          </section>
        </div>
      </div>
    </main>
  );
}
