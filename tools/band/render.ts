/** Writes the backing of a chart to a WAV file, mixed like the app does it: `npx tsx tools/band/render.ts <chart.json> <out.wav>` */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { levelOf } from '../../src/audio/band/levels';
import { RELEASE, drum, isDrum, roomFor, tone } from '../../src/audio/band/voices';
import { backingFor, isBass, type BandEvent } from '../../src/coach/backing';
import { pumps } from '../../src/coach/pop';
import { timeline, type Chart } from '../../src/engine/chart';
import { encodeWav } from '../../src/engine/wav';

const SR = 48000;

/** Without the room, which is only added in the browser. `only` keeps some sounds. */
export const mixBand = (chart: Chart, only?: (e: BandEvent) => boolean, sr = SR): Float32Array =>
  mixEvents(backingFor(chart), timeline(chart).seconds, { pump: pumps(chart), only, sr });

export function mixEvents(events: readonly BandEvent[], length: number, { pump = false, only, sr = SR }: { pump?: boolean; only?: (e: BandEvent) => boolean; sr?: number } = {}): Float32Array {
  const out = new Float32Array(Math.ceil((length + 1.5) * sr));
  const kicks = pump ? events.filter((e) => e.sound === 'kick').map((e) => e.time) : [];
  const cache = new Map<string, Float32Array>();
  for (const e of events) {
    if (only && !only(e)) continue;
    const held = e.duration ?? 0.2;
    const seconds = isDrum(e.sound) ? 0 : roomFor(e.sound, held);
    const key = `${e.sound}:${e.midi}:${seconds}`;
    if (!cache.has(key)) cache.set(key, isDrum(e.sound) ? drum(e.sound, sr) : tone(e.sound, e.midi ?? 60, seconds, sr));
    const x = cache.get(key)!;
    const at = Math.round(e.time * sr);
    const gain = e.gain * levelOf(e.sound);
    const n = isDrum(e.sound) ? x.length : Math.min(x.length, Math.round((held + RELEASE[e.sound] * 1.6) * sr));
    const ducked = !isDrum(e.sound) && !isBass(e.sound);
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / sr;
      let g = gain;
      if (!isDrum(e.sound) && t > held) g *= Math.exp(-(t - held) / (RELEASE[e.sound] / 3.5));
      if (ducked) for (const k of kicks) {
        const s = e.time + t - k;
        if (s >= 0 && s < 0.6) g *= s < 0.07 ? 1 - 0.7 * (1 - Math.exp(-s / 0.006)) : 1 - 0.7 * Math.exp(-(s - 0.07) / 0.085);
      }
      out[at + i] += x[i] * g;
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, to] = process.argv.slice(2);
  const x = mixBand(JSON.parse(readFileSync(file, 'utf8')) as Chart).map((v) => v * 0.55);
  writeFileSync(to, encodeWav(x, SR));
}
