/** The guitar locker: every model on a turntable, with its paint jobs and parts. The choice is what you play on stage. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, useApp } from '../../app/state';
import { Button, Notice, useKeys } from '../bits';
import { go } from '../route';
import { outlineOf } from './guitars/layout';
import { defaultChoice, GUARDS, HARDWARE, modelOf, MODELS, validChoice, type GuitarChoice, type GuitarModel } from './guitars/models';
import { paintOf, swatch } from './guitars/paint';
import { PEOPLE, PLAYERS } from './people/who';
import type { StageSettings } from './settings';
import type { Viewer } from './viewer';
import './guitars.css';

/** The outline of a model, as it hangs on the wall. */
function Silhouette(props: { model: GuitarModel; fill: string }): ReactNode {
  const { model } = props;
  const d = useMemo(() => `M${outlineOf(model).filter((_, i) => i % 3 === 0).map(([x, y]) => `${x.toFixed(0)} ${(-y).toFixed(0)}`).join('L')}Z`, [model]);
  const s = model.scale;
  return (
    <svg className="silhouette" viewBox="-265 -232 1145 464" aria-hidden>
      <path d={`M150 -27 L${s} -22 L${s} 22 L150 27Z`} className="wood" />
      {model.head !== 'none' && <path d={`M${s} -22 l28 -12 l150 2 l0 64 l-150 2 l-28 -12Z`} className="wood" />}
      <path d={d} style={{ fill: props.fill }} />
      <path d="M-6 -30h12v60h-12z M60 -34h26v68h-26z M140 -34h26v68h-26z" className="parts" />
    </svg>
  );
}

export default function Guitars(props: { song?: string }): ReactNode {
  const { stage } = useApp().settings;
  const choice = validChoice(stage.guitar);
  const model = modelOf(choice.model);
  const paint = paintOf(choice.paint);
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [ready, setReady] = useState<'loading' | 'on' | 'none'>('loading');
  const [near, setNear] = useState(false);
  /** Each guitar remembers its paint while you look around. */
  const seen = useRef(new Map<string, GuitarChoice>());

  const save = (patch: Partial<StageSettings>): void => void actions.updateSettings({ stage: { ...stage, ...patch } });
  const pick = (c: GuitarChoice): void => {
    seen.current.set(c.model, c);
    save({ guitar: c });
  };
  const pickModel = (id: string): void => pick(seen.current.get(id) ?? defaultChoice(id));
  const step = (by: number): void => {
    const i = MODELS.findIndex((m) => m.id === model.id);
    const next = MODELS[(i + by + MODELS.length) % MODELS.length].id;
    pickModel(next);
    document.getElementById(`guitar-${next}`)?.scrollIntoView({ block: 'nearest' });
  };
  const stepPaint = (by: number): void => {
    const i = model.paints.indexOf(choice.paint);
    pick({ ...choice, paint: model.paints[(i + by + model.paints.length) % model.paints.length] });
  };
  const zoom = (): void => {
    setNear(!near);
    viewer.current?.zoom(near ? 0 : 1);
  };
  useKeys({ arrowdown: () => step(1), arrowup: () => step(-1), arrowright: () => stepPaint(1), arrowleft: () => stepPaint(-1), t: () => viewer.current?.spin(Math.PI), z: zoom });

  const key = JSON.stringify(choice);
  const wanted = useRef(choice);
  wanted.current = choice;
  useEffect(() => {
    let live = true;
    import('./viewer').then(({ Viewer }) => {
      if (!live || !canvas.current) return;
      viewer.current = new Viewer(canvas.current);
      viewer.current.show(wanted.current);
      setReady('on');
    }).catch((e: unknown) => {
      console.warn('Guitars:', e);
      if (live) setReady('none');
    });
    return () => {
      live = false;
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);
  useEffect(() => {
    // The buttons answer first, then the guitar is built.
    const t = setTimeout(() => viewer.current?.show(wanted.current), 30);
    return () => clearTimeout(t);
  }, [key]);
  useEffect(() => {
    document.getElementById(`guitar-${model.id}`)?.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <main className="screen wide guitars">
      <div className="row spread">
        <div className="row tight">
          <Button small kind="quiet" onClick={() => go(props.song ? `/play/${props.song}` : '/')}>‹ {props.song ? 'Back to the Song' : 'Home'}</Button>
          <h1>Guitars</h1>
        </div>
        <span className="soft small">Choose with <kbd>↑</kbd> <kbd>↓</kbd>, paint with <kbd>←</kbd> <kbd>→</kbd></span>
      </div>
      <div className="locker">
        <nav className="wall" aria-label="Guitar Models">
          {(['Solid Body', 'Semi-Hollow', 'Hollow Body', 'Acoustic'] as const).map((family) => {
            const list = MODELS.filter((m) => m.family === family);
            return list.length > 0 && (
              <section key={family}>
                <h3>{family}</h3>
                {list.map((m) => {
                  const p = paintOf((seen.current.get(m.id) ?? (m.id === model.id ? choice : defaultChoice(m.id))).paint);
                  return (
                    <button key={m.id} id={`guitar-${m.id}`} className={m.id === model.id ? 'on' : ''} aria-pressed={m.id === model.id} onClick={() => pickModel(m.id)}>
                      <Silhouette model={m} fill={plain(swatch(p))} />
                      <span>{m.name}</span>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </nav>
        <section className="easel" aria-label="Your Guitar">
          <div className="turntable">
            {ready === 'none'
              ? <Notice kind="warn">This browser can’t draw the guitar in 3D. Your choice is saved all the same.</Notice>
              : <canvas ref={canvas} role="img" aria-label={`${model.name} in ${paint.name}`} data-testid="turntable" data-model={choice.model} data-paint={choice.paint} />}
            {ready === 'on' && (
              <div className="row tight turn">
                <Button small hotkey="T" onClick={() => viewer.current?.spin(Math.PI)}>Turn Around</Button>
                <Button small hotkey="Z" on={near} onClick={zoom}>{near ? 'Whole Guitar' : 'Closer'}</Button>
              </div>
            )}
          </div>
          <div className="row spread about">
            <div>
              <h2>{model.name}</h2>
              <p><span>{model.about}</span> <span className="soft">{model.inspired}</span></p>
            </div>
            {props.song && <Button kind="main" onClick={() => go(`/play/${props.song}`)}>Play This One</Button>}
          </div>
        </section>
        <aside className="options">
          <section>
            <h3>Paint <span className="soft">{paint.name}</span></h3>
            <div className="paints">
              {model.paints.map((id) => {
                const p = paintOf(id);
                return (
                  <button key={id} className={id === choice.paint ? 'on' : ''} aria-pressed={id === choice.paint} title={`${p.name}, ${p.look}`} onClick={() => pick({ ...choice, paint: id })}>
                    <i style={{ background: swatch(p) }} className={p.look.replace(/\W/g, '').toLowerCase()} />
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
          {model.hardware.length > 1 && (
            <section>
              <h3>Metal Parts</h3>
              <div className="seg" role="group" aria-label="Metal Parts">
                {model.hardware.map((h) => <Button key={h} small on={h === choice.hardware} onClick={() => pick({ ...choice, hardware: h })}>{HARDWARE[h]}</Button>)}
              </div>
            </section>
          )}
          {model.guard && model.guard.kinds.length > 1 && (
            <section>
              <h3>Pickguard</h3>
              <div className="seg wrap" role="group" aria-label="Pickguard">
                {model.guard.kinds.map((g) => <Button key={g} small on={g === choice.guard} onClick={() => pick({ ...choice, guard: g })}>{GUARDS[g].name}</Button>)}
              </div>
            </section>
          )}
          <section>
            <h3>You on Stage</h3>
            <div className="seg wrap" role="group" aria-label="You on Stage">
              {PLAYERS.map((id) => {
                const p = PEOPLE.find((q) => q.id === id)!;
                return <Button key={id} small title={p.about} on={id === stage.you} onClick={() => save({ you: id })}>{p.name}</Button>;
              })}
            </div>
            <p className="soft small">{PEOPLE.find((p) => p.id === stage.you)?.about}</p>
          </section>
          <section>
            <label className="check"><input type="checkbox" checked={!stage.still} onChange={(e) => save({ still: !e.target.checked })} /> Moving Camera</label>
          </section>
        </aside>
      </div>
    </main>
  );
}

/** A swatch is a CSS background; the little pictures need one plain colour from it. */
const plain = (css: string): string => /#[0-9a-f]{6}/i.exec(css)?.[0] ?? '#888888';
