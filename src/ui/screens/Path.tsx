import { useEffect, useState, type ReactNode } from 'react';
import { itemFor } from '../../app/charts';
import { useApp } from '../../app/state';
import { storage } from '../../app/storage';
import { PATHS, itemsOf, nextStep, type PathItem } from '../../coach/lessons';
import type { Chart, PathId } from '../../engine/chart';
import { Button, useKeys } from '../bits';
import { go } from '../route';
import { routeOf } from './Play';

export function Path(props: { id: string }): ReactNode {
  const app = useApp();
  const path = PATHS.find((p) => p.id === props.id) ?? PATHS[0];
  const [own, setOwn] = useState<PathItem[]>([]);
  useEffect(() => void storage.imports().then((all) => setOwn(all.filter((i) => i.path === path.id).map((i) => itemFor(i.chart as Chart)))), [path.id]);
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = async (id: string): Promise<void> => {
    await storage.removeImport(id);
    setOwn((all) => all.filter((i) => i.id !== id));
    setRemoving(null);
  };
  const items = itemsOf(path.id as PathId);
  const next = nextStep(path.id, app.progress.items);
  useKeys({ n: next ? () => go(routeOf(next)) : undefined });
  const list = (title: string, some: PathItem[]): ReactNode =>
    some.length > 0 && (
      <section className="stack tight">
        <h2>{title}</h2>
        <div className="list">{some.map((i) => <Row key={i.id} item={i} next={i.id === next?.id} n={i.kind === 'lesson' ? items.indexOf(i) + 1 : null} />)}</div>
      </section>
    );
  return (
    <main className="screen">
      <div className="row spread">
        <div><h1>{path.title}</h1><p className="soft">{path.about}</p></div>
        {next && <Button kind="main" hotkey="N" onClick={() => go(routeOf(next))}>Next: {next.title}</Button>}
      </div>
      <div className="columns">
        {list('Lessons', items.filter((i) => i.kind === 'lesson'))}
        <div className="stack">
          {list('Riffs', items.filter((i) => i.kind === 'riff'))}
          {list('Songs You Know', items.filter((i) => i.known))}
          {list('Songs', items.filter((i) => i.kind === 'song' && !i.known))}
          {own.length > 0 && (
            <section className="stack tight">
              <h2>My Own Songs</h2>
              <div className="list">
                {own.map((i) => (
                  <div key={i.id} className="own">
                    <Row item={i} next={false} n={null} />
                    {removing === i.id
                      ? <><Button small onClick={() => void remove(i.id)}>Remove It</Button><Button small onClick={() => setRemoving(null)}>Keep It</Button></>
                      : <Button small kind="quiet" title={`Remove ${i.title}`} onClick={() => setRemoving(i.id)}>Remove</Button>}
                  </div>
                ))}
              </div>
            </section>
          )}
          {own.length === 0 && (
            <section className="stack tight">
              <h2>My Own Songs</h2>
              <p className="soft">Got a tab? A photo, a PDF, typed text or a Guitar Pro file becomes a song you can play here.</p>
            </section>
          )}
          <div><Button onClick={() => go(`/add/${path.id}`)}>+ Add a Song</Button></div>
        </div>
      </div>
    </main>
  );
}

export function Row(props: { item: PathItem; next: boolean; n: number | null }): ReactNode {
  const { item } = props;
  const p = useApp().progress.items[item.id];
  const stars = p?.stars ?? 0;
  return (
    <button className={`item ${p?.passedAt ? 'done' : ''} ${props.next ? 'next' : ''}`} onClick={() => go(routeOf(item))}>
      <span className="tick" aria-label={p?.passedAt ? 'Passed' : 'Not Passed Yet'}>{p?.passedAt ? '✓' : (props.n ?? '♪')}</span>
      <span><b>{item.title}</b><span className="soft small">{item.goal}</span></span>
      <span className="soft small num" style={{ textAlign: 'right' }}>
        {props.next && <span className="badge next">Next</span>}{' '}
        {item.type === 'chart' && p && p.attempts > 0 && <>{stars > 0 && <span className="stars" aria-label={`${stars} of 3 Stars`}>{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</span>} best {p.best}</>}
      </span>
    </button>
  );
}
