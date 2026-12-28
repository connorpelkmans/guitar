/** Holds one recording: finds out how a tab runs along it, and plays it slower or in another key. */
import type { Chart } from '../engine/chart';
import { featuresOf, type Features } from '../engine/track/features';
import { barFits, fitChart, type Fit, type TrackMap } from '../engine/track/fit';
import { Stretcher, monoOf } from '../engine/track/stretch';

export type TrackJob =
  | { type: 'load'; channels: Float32Array[]; sampleRate: number }
  | { type: 'fit'; id: number; chart: Chart }
  | { type: 'bars'; id: number; chart: Chart; map: TrackMap }
  | { type: 'begin'; id: number; from: number; speed: number; shift: number }
  | { type: 'next'; id: number; frames: number }
  | { type: 'end'; id: number };
export type TrackAnswer =
  | { id: number; fit: Fit | null; cents: number }
  | { id: number; bars: (number | null)[] }
  | { id: number; samples: Float32Array<ArrayBuffer>[] };

const scope = self as unknown as { onmessage: (e: MessageEvent<TrackJob>) => void; postMessage: (m: TrackAnswer, t?: Transferable[]) => void };
let channels: Float32Array[] = [];
let mono: Float32Array | null = null;
let sampleRate = 48000;
let features: Features | null = null;
const running = new Map<number, Stretcher>();
const heard = (): Features => (features ??= featuresOf((mono ??= monoOf(channels)), sampleRate));

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case 'load':
      ({ channels, sampleRate } = data);
      mono = features = null;
      running.clear();
      break;
    case 'fit': {
      const f = heard();
      scope.postMessage({ id: data.id, fit: fitChart(data.chart, f), cents: f.cents });
      break;
    }
    case 'bars':
      scope.postMessage({ id: data.id, bars: barFits(data.chart, heard(), data.map) });
      break;
    case 'begin': {
      const s = new Stretcher(channels, sampleRate, (mono ??= monoOf(channels)));
      s.begin(data.from, data.speed, data.shift);
      running.set(data.id, s);
      break;
    }
    case 'next': {
      const samples = running.get(data.id)?.next(data.frames);
      if (samples) scope.postMessage({ id: data.id, samples }, samples.map((x) => x.buffer));
      break;
    }
    case 'end':
      running.delete(data.id);
  }
};
