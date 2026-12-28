import { useState, type ReactNode } from 'react';
import { useChart } from '../../app/charts';
import type { Chart } from '../../engine/chart';
import { isStandard, tuningName } from '../../engine/tuning';
import { Button, Notice, useKeys } from '../bits';
import { go } from '../route';
import { STANDARD_OPEN, targetOf } from '../tuned';
import { TunerView } from '../Tuning';

/** With an id: tunes for that song and goes back to it. */
export function Tuner(props: { id?: string }): ReactNode {
  return props.id ? <ForSong id={props.id} /> : <Tune />;
}

function ForSong(props: { id: string }): ReactNode {
  const chart = useChart(props.id);
  return chart === undefined ? <main className="screen" /> : <Tune chart={chart ?? undefined} />;
}

function Tune(props: { chart?: Chart }): ReactNode {
  const { chart } = props;
  const open = chart ? targetOf(chart) : [...STANDARD_OPEN];
  const [all, setAll] = useState(false);
  const [round, setRound] = useState(0);
  const retry = (): void => {
    setAll(false);
    setRound((r) => r + 1);
  };
  const leave = (): void => {
    go(chart ? `/play/${chart.id}` : '/');
  };
  useKeys({ n: leave, r: retry });
  return (
    <main className="screen">
      {chart && <div style={{ textAlign: 'center' }}><h1>{tuningName(open)} Tuning</h1><p className="big soft">For {chart.title}{isStandard(open) ? '' : '. Turn a string you tune down slowly, and pluck it a few times: it settles'}.</p></div>}
      <TunerView key={round} open={open} onAllTuned={() => setAll(true)} />
      {all && <Notice kind="good"><b>All Six in Tune.</b> {chart?.capo ? `Now put your capo on fret ${chart.capo}.` : 'You’re ready to play.'}</Notice>}
      <div className="row" style={{ justifyContent: 'center' }}>
        <Button kind={all ? 'main' : undefined} hotkey="N" onClick={leave}>{chart ? 'To the Song' : 'Done'}</Button>
        <Button kind="quiet" hotkey="R" onClick={retry}>Start Over</Button>
      </div>
    </main>
  );
}
