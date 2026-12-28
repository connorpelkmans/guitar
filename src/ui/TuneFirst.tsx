import { useState, type ReactNode } from 'react';
import type { Chart } from '../engine/chart';
import { STRINGS, noteName } from '../engine/music';
import { isStandard, retuneText, tuningName } from '../engine/tuning';
import { Button, Notice } from './bits';
import { go } from './route';
import { STANDARD_OPEN, sameTuning, setTuned, targetOf, tunedNow } from './tuned';

/** Says so when the guitar is tuned for another song. `back` is the route to return to from the tuner. */
export function TuneFirst(props: { chart?: Pick<Chart, 'tuning' | 'capo'>; id?: string }): ReactNode {
  const want = props.chart ? targetOf(props.chart) : [...STANDARD_OPEN];
  const [now, setNow] = useState(tunedNow);
  const capo = props.chart?.capo ?? 0;
  if (sameTuning(want, now)) return capo ? <Notice>Put your capo on fret {capo}. The tab counts frets from there.</Notice> : null;
  const turn = want.flatMap((to, string) => (to === now[string] ? [] : [{ string, from: now[string], to }]));
  const list = turn.map((t, i) => (i === 0 ? retuneText(t) : `${STRINGS[t.string].name} ${t.to < t.from ? 'down' : 'up'} to ${noteName(t.to).replace('#', '♯')}`)).join(', ');
  return (
    <Notice kind="warn">
      <div className="row spread">
        <span>
          <b>{isStandard(want) ? 'Tune Back to Standard' : `This Song Needs ${tuningName(want)}`}.</b> Turn {list}.{capo ? ` Then put your capo on fret ${capo}.` : ''}
        </span>
        <span className="row tight">
          <Button small kind="main" onClick={() => go(props.id ? `/tuner/${props.id}` : '/tuner')}>Tune Now</Button>
          <Button small onClick={() => { setTuned(want); setNow(want); }}>Already Done</Button>
        </span>
      </div>
    </Notice>
  );
}
