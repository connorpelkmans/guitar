import { useState, type ReactNode } from 'react';
import { Button, Notice, useKeys } from '../bits';
import { go } from '../route';
import { TunerView } from '../Tuning';

export function Tuner(): ReactNode {
  const [all, setAll] = useState(false);
  const [round, setRound] = useState(0);
  const retry = (): void => {
    setAll(false);
    setRound((r) => r + 1);
  };
  useKeys({ n: () => go('/'), r: retry });
  return (
    <main className="screen">
      <TunerView key={round} onAllTuned={() => setAll(true)} />
      {all && <Notice kind="good"><b>All six in tune.</b> You’re ready to play.</Notice>}
      <div className="row" style={{ justifyContent: 'center' }}>
        <Button kind={all ? 'main' : undefined} hotkey="N" onClick={() => go('/')}>Done</Button>
        <Button kind="quiet" hotkey="R" onClick={retry}>Start over</Button>
      </div>
    </main>
  );
}
