import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ACCEPT, openFiles, openText, type Opened } from '../../app/importer/open';
import type { PathId } from '../../engine/chart';
import { Button, Notice } from '../bits';
import { Parts } from '../add/Parts';
import { Review } from '../add/Review';
import { Tracks } from '../add/Tracks';

/** One place for every kind of tab: drop it, choose it or paste it. */
export function AddSong(props: { path: PathId }): ReactNode {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  const open = async (job: () => Promise<Opened>): Promise<void> => {
    const mine = ++run.current;
    setError('');
    setBusy('Reading…');
    // Let the page show that something is happening first.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const result = await job();
      if (mine !== run.current) return;
      setOpened(result);
      scrollTo(0, 0);
    } catch (e) {
      if (mine === run.current) setError((e as Error).message);
    }
    if (mine === run.current) setBusy('');
  };
  const add = (files: readonly File[]): void => void open(() => openFiles(files, setBusy));

  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length > 0) {
        e.preventDefault();
        add(files);
        return;
      }
      if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
      const pasted = e.clipboardData?.getData('text/plain') ?? '';
      if (pasted.trim()) {
        setText(pasted);
        void open(() => openText(pasted));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  if (opened) {
    const again = (): void => {
      setOpened(null);
      setError('');
    };
    if (opened.kind === 'score') return <Tracks opened={opened} path={props.path} onBack={again} />;
    if (opened.kind === 'parts') return <Parts opened={opened} path={props.path} onBack={again} />;
    return <Review opened={opened} path={props.path} onBack={again} />;
  }

  return (
    <main className="screen addsong">
      <div>
        <h1>Add a Song</h1>
        <p className="big soft">Give me a tab and I’ll turn it into a song you can play here. It stays on this computer.</p>
      </div>
      {error && <Notice kind="bad">{error}</Notice>}
      <div className="columns">
        <div
          className={`drop ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const files = [...e.dataTransfer.files];
            const words = e.dataTransfer.getData('text/plain');
            if (files.length > 0) add(files);
            else if (words) void open(() => openText(words));
          }}
        >
          {busy ? (
            <p className="big" role="status">{busy}</p>
          ) : (
            <>
              <Button kind="main" onClick={() => input.current?.click()}>Choose Files</Button>
              <p className="soft">Or drop them here, or paste a screenshot with Ctrl+V.</p>
              <ul className="kinds">
                <li><b>Photos and Screenshots</b><span>Tabs or ordinary notes, several pages at once</span></li>
                <li><b>PDF</b><span>Printed, scanned or typed</span></li>
                <li><b>Guitar Pro and MusicXML</b><span>The most exact, if you have the choice</span></li>
                <li><b>Text and Word Files</b><span>Typed tabs with six lines of dashes</span></li>
              </ul>
            </>
          )}
          <input ref={input} type="file" accept={ACCEPT} multiple hidden data-testid="file" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
        <div className="pastebox">
          <label htmlFor="paste"><b>Or Paste a Typed Tab</b></label>
          <textarea
            id="paste" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} wrap="off"
            placeholder={'e|-----------------|\nB|-----1-----1-----|\nG|---0-----0---0---|\nD|-----------------|\nA|-3-------3-------|\nE|-----------------|'}
          />
          <Button onClick={() => void open(() => openText(text))} disabled={!text.trim() || !!busy}>Turn It Into a Song</Button>
        </div>
      </div>
    </main>
  );
}
