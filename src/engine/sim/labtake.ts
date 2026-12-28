/** Records a Test Lab prompt with the simulated guitar (SYNTHETIC), for tests and for the CLI's example takes. */
import { STRUM_SECONDS, labelFor, timingOf, type LabPrompt } from '../../coach/testlab';
import { CHORDS } from '../music';
import type { TakeLabel } from '../labels';
import type { GuitarProfile } from '../profile';
import { Rng } from '../rng';
import { render, strum, type Engine } from './corpus';
import type { SimGuitar } from './guitar';
import { perform } from './performer';

export function simulateTake(p: LabPrompt, guitar: SimGuitar, profile: GuitarProfile | null, sampleRate: number, seed: number, engine: Engine = 'modal'): { label: TakeLabel; samples: Float32Array } {
  const w = p.what;
  let samples: Float32Array;
  let zero = 0;
  if (w.kind === 'silence') samples = render(engine, guitar, [], sampleRate, w.seconds, seed);
  else if (w.kind === 'strum') samples = render(engine, guitar, strum({ chord: CHORDS[w.chord], dead: w.dead }, 0.15, new Rng(seed)), sampleRate, STRUM_SECONDS, seed);
  else {
    const t = timingOf(w.chart);
    zero = t.lead;
    const played = perform(t.notes, seed, p.attack === 'fingers' ? 'finger' : 'pick', { plain: w.plain });
    samples = render(engine, guitar, played.notes.map((n) => ({ ...n, time: n.time + zero })), sampleRate, t.seconds, seed);
  }
  const label = labelFor(p, { id: `synthetic-${p.id}-${seed}`, zero, sampleRate, source: 'simulated', device: 'FretCoach simulator', profile, at: new Date() });
  return { label: { ...label, notes: 'SYNTHETIC audio from the FretCoach simulator' }, samples };
}
