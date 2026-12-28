import { useEffect, useRef, useState } from 'react';
import { audio } from '../../app/state';
import { SimInput } from '../../audio/simInput';
import { timeline, type Chart } from '../../engine/chart';
import { perform } from '../../engine/sim/performer';

/** Plays a chart from any bar with the demo guitar and says which bar is sounding. */
export function useListen(): { bar: number | null; start: (chart: Chart, from: number, to?: number) => void; stop: () => void } {
  const guitar = useRef<SimInput | null>(null);
  const timer = useRef(0);
  const [bar, setBar] = useState<number | null>(null);
  const stop = (): void => {
    clearInterval(timer.current);
    guitar.current?.silence();
    setBar(null);
  };
  const start = (chart: Chart, from: number, to = chart.bars.length): void => {
    stop();
    void audio.start().then(() => {
      const line = timeline(chart);
      const begin = line.bars[from];
      const end = line.bars[to] ?? line.seconds;
      if (!guitar.current) {
        guitar.current = new SimInput(audio.ctx!, { guitar: 7, gainDb: -5, latency: 0 });
        guitar.current.monitor.connect(audio.demoGuitar);
      }
      const at = audio.ctx!.currentTime + 0.35;
      const notes = line.notes.filter((n) => n.time >= begin - 1e-3 && n.time < end - 1e-3).map((n) => ({ ...n, time: n.time - begin }));
      guitar.current.play(perform(notes, 1, chart.path === 'fingerstyle' ? 'finger' : 'pick', {}, false).notes, at);
      setBar(from);
      timer.current = window.setInterval(() => {
        const t = audio.heardTime - at + begin;
        if (t >= end) stop();
        else setBar(Math.max(from, line.bars.filter((b) => b <= t).length - 1));
      }, 60);
    });
  };
  useEffect(() => stop, []);
  return { bar, start, stop };
}
