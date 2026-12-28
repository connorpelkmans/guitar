/**
 * SYNTHETIC recordings of charts, to test how well a tab is lined up with one: a band and a guitar that speed up and
 * slow down, play something else first, or tuned to another key. The true time of every beat is known.
 */
import { backingFor, type BandEvent } from '../../src/coach/backing';
import { barBeats, timeline, type Chart } from '../../src/engine/chart';
import { Rng } from '../../src/engine/rng';
import { makeGuitar, renderGuitar } from '../../src/engine/sim/guitar';
import { perform } from '../../src/engine/sim/performer';
import { decimate } from '../../src/engine/track/features';
import { mixEvents } from './render';

export interface Take {
  /** Of the chart's tempo. */
  speed?: number;
  /** Share the tempo wanders, 0.02 = two percent up and down. */
  drift?: number;
  /** Bars of something else before the tab starts. */
  intro?: number;
  /** Seconds of near silence at the start. */
  silence?: number;
  /** Semitones the recording is above the tab. */
  key?: number;
  /** The guitar in the mix, against the band. */
  guitar?: number;
  seed?: number;
}

export function makeRecording(chart: Chart, take: Take = {}, sr = 24000): { samples: Float32Array; sampleRate: number; at: (quarter: number) => number } {
  const { speed = 1, drift = 0, intro = 0, silence = 0.4, key = 0, guitar = 1, seed = 1 } = take;
  const rng = new Rng(seed * 101 + 7);
  const lead: Chart['bars'] = Array.from({ length: intro }, (_, i) => ({ ...chart.bars[0], section: i ? undefined : 'Verse', chord: ['F#m', 'B', 'E', 'G#m'][i % 4], notes: [], sung: undefined, lyric: undefined }));
  const whole: Chart = { ...chart, bars: [...lead, ...chart.bars] };
  const quarters = intro * barBeats(chart, chart.bars[0]);
  const spb = 60 / (chart.bpm * speed);
  const [p1, p2] = [rng.next() * 6.28, rng.next() * 6.28];
  // Seconds of a quarter note: the integral of a tempo that swings slowly.
  const wave = (q: number): number => (Math.sin(q / 19 + p1) - Math.sin(p1)) * 19 * 0.6 + (Math.sin(q / 7.3 + p2) - Math.sin(p2)) * 7.3 * 0.4;
  const clock = (q: number): number => silence + spb * (q + drift * wave(q));
  const warp = (seconds: number): number => clock((seconds * chart.bpm) / 60);
  const events: BandEvent[] = backingFor(whole).map((e) => {
    const time = warp(e.time);
    return { ...e, time: Math.max(0, time + rng.gauss() * 0.004), midi: e.midi === undefined ? undefined : e.midi + key, duration: e.duration === undefined ? undefined : warp(e.time + e.duration) - time };
  });
  const line = timeline(whole);
  const end = warp(line.seconds);
  const notes = line.notes.map((n) => ({ ...n, time: warp(n.time), duration: warp(n.time + n.duration) - warp(n.time) }));
  const mix = mixEvents(events, end, { sr });
  if (guitar > 0) {
    const played = perform(notes, seed, 'pick', {}).notes.map((n) => ({ ...n, tuned: (n.tuned ?? 0) + key }));
    const x = decimate(renderGuitar(makeGuitar(seed + 3), played, { sampleRate: sr * 2, seconds: end + 1, seed, noise: false }), 2);
    let peak = 1e-9;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < Math.min(x.length, mix.length); i++) mix[i] += (x[i] / peak) * 0.55 * guitar;
  }
  for (let i = 0; i < mix.length; i++) mix[i] += rng.gauss() * 0.0015;
  return { samples: mix, sampleRate: sr, at: (q) => clock(q + quarters) };
}
