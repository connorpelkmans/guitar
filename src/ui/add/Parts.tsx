import { useState, type ReactNode } from 'react';
import type { Opened } from '../../app/importer/open';
import type { PathId } from '../../engine/chart';
import { Button, Notice, useKeys } from '../bits';
import { Crop } from './BarCard';
import { Review } from './Review';
import { titleFromName } from './save';

/** A score with several instruments: which one do you want to play? */
export function Parts(props: { opened: Extract<Opened, { kind: 'parts' }>; path: PathId; onBack: () => void }): ReactNode {
  const { parts, pages, skipped, name, source } = props.opened;
  const [chosen, setChosen] = useState(props.opened.start);
  const [open, setOpen] = useState(false);
  const part = parts[chosen];
  useKeys(open ? {} : { enter: () => setOpen(true) });
  if (open) return <Review opened={{ kind: 'sheet', name, source, sheet: part.sheet, pages, skipped }} path={props.path} onBack={() => setOpen(false)} back="Choose Another Part" />;
  const bars = part.sheet.bars.length;
  const first = part.sheet.bars.find((b) => b.notes.length > 0);

  return (
    <main className="screen addsong">
      <div className="row spread">
        <h1>{part.sheet.title ?? titleFromName(name)}</h1>
        <Button kind="quiet" onClick={props.onBack}>Choose Another File</Button>
      </div>
      <div className="columns">
        <fieldset className="tracks">
          <legend>Which Part Do You Want to Play?</legend>
          {parts.map((p, i) => (
            <label key={i} className={chosen === i ? 'on' : ''}>
              <input type="radio" name="part" checked={chosen === i} onChange={() => setChosen(i)} />
              <span className="grow">
                <b>{p.name ?? `Part ${i + 1}`}</b>
                <span className="soft">{p.about}</span>
              </span>
              {p.label && <img className="partname" src={p.label} alt={p.name ? '' : 'The name printed next to it'} />}
            </label>
          ))}
        </fieldset>
        <div className="stack">
          <Notice>This sheet has ordinary notes, no tab. Notes don’t say which string to use, so I choose frets that are easy to reach. You can change them.</Notice>
          {first?.box && <Crop page={pages[first.box.page].canvas} bar={first} />}
          <p className="soft">{bars} Bars. The next screen shows what I read, bar by bar, next to the original.</p>
          <div className="row"><Button kind="main" hotkey="Enter" onClick={() => setOpen(true)}>Continue</Button></div>
        </div>
      </div>
    </main>
  );
}
