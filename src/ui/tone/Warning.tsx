import { useEffect, useState, type ReactNode } from 'react';
import { audio, useInputStatus } from '../../app/state';

/** What to know while the amp sound is on: it is late, and it can howl. */
export function RigWarning(): ReactNode {
  const status = useInputStatus();
  const [delay, setDelay] = useState(audio.throughDelay);
  useEffect(() => {
    const id = setInterval(() => setDelay((d) => (Math.round(audio.throughDelay.ms) === Math.round(d.ms) && audio.throughDelay.sure === d.sure ? d : audio.throughDelay)), 500);
    return () => clearInterval(id);
  }, []);
  if (status.rigFailed) return <span data-testid="amp-warning"><b>The Amp Sound Couldn’t Start.</b> You hear the dry guitar instead. Reload the page to try again.</span>;
  const real = status.state === 'on' && status.kind === 'device';
  return (
    <span data-testid="amp-warning">
      {real
        ? <><b>You Hear Yourself About {Math.max(1, Math.round(delay.ms))} ms Late{delay.sure ? '' : ', Maybe More'}.</b> The sound goes through the browser, so turn direct monitoring on your interface off. </>
        : <><b>With a Real Guitar, This Sound Lags a Little.</b> It goes through the browser. </>}
      Wear headphones: speakers near the guitar can start to howl.
    </span>
  );
}
