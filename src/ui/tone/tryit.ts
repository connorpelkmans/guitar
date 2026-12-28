/** Plays a short phrase round and round through the rig with the built-in guitar, so you can turn knobs and listen. */
import { useEffect, useRef, useState } from 'react';
import { audio } from '../../app/state';
import { renderAsync } from '../../audio/render';
import { CHORDS } from '../../engine/music';
import { makeGuitar, type SimNote } from '../../engine/sim/guitar';

export type PhraseId = 'riff' | 'chords' | 'solo';
export const PHRASES: readonly { id: PhraseId; name: string }[] = [{ id: 'riff', name: 'Riff' }, { id: 'chords', name: 'Chords' }, { id: 'solo', name: 'Solo' }];

const strum = (frets: readonly (number | null)[], time: number, duration: number, up = false, velocityDb = 0): SimNote[] => {
  const strings = frets.map((f, s) => ({ f, s })).filter((x): x is { f: number; s: number } => x.f !== null);
  return (up ? strings.reverse().slice(0, 4) : strings).map(({ f, s }, i) => ({ time: time + i * 0.011, string: s, fret: f, duration, velocityDb }));
};

/** Notes with times in seconds and how long one round lasts. All made up for this. */
const WRITE: Record<PhraseId, () => { notes: SimNote[]; seconds: number }> = {
  riff() {
    const e = 60 / 112 / 2;
    const chug = (s: number, at: number): SimNote => ({ time: at * e, string: s, fret: 0, duration: e * 0.9, palmMute: true });
    return {
      seconds: 16 * e,
      notes: [
        ...strum([0, 2, 2, null, null, null], 0, 1.9 * e), chug(0, 2), chug(0, 3), ...strum([3, 5, 5, null, null, null], 4 * e, 1.9 * e), chug(0, 6), chug(0, 7),
        ...strum([null, 0, 2, 2, null, null], 8 * e, 1.9 * e), chug(1, 10), chug(1, 11),
        { time: 12 * e, string: 2, fret: 2, duration: e * 0.95 }, { time: 13 * e, string: 3, fret: 0, duration: e * 0.95 }, { time: 14 * e, string: 2, fret: 2, duration: e * 0.95 }, { time: 15 * e, string: 1, fret: 3, duration: e * 0.95 },
      ],
    };
  },
  chords() {
    const e = 60 / 92 / 2;
    const bar = (id: string, at: number): SimNote[] => {
      const f = CHORDS[id].frets;
      return [...strum(f, at * e, 2.9 * e), ...strum(f, (at + 3) * e, 0.95 * e, true, -4), ...strum(f, (at + 4) * e, 1.9 * e, false, -2), ...strum(f, (at + 6) * e, 0.95 * e, false, -3), ...strum(f, (at + 7) * e, 0.95 * e, true, -5)];
    };
    return { seconds: 16 * e, notes: [...bar('G', 0), ...bar('Em', 8)] };
  },
  solo() {
    const e = 60 / 96 / 2;
    const vibrato = { cents: 32, hz: 5.4, startSeconds: 0.3 };
    return {
      seconds: 16 * e,
      notes: [
        { time: 0, string: 3, fret: 7, duration: 2.9 * e, bend: { semitones: 2, startSeconds: 0.08, reachSeconds: 0.2 } },
        { time: 3 * e, string: 4, fret: 5, duration: 0.95 * e }, { time: 4 * e, string: 4, fret: 8, duration: 0.95 * e }, { time: 5 * e, string: 4, fret: 5, duration: 0.95 * e, articulation: 'pull' },
        { time: 6 * e, string: 3, fret: 7, duration: 0.95 * e }, { time: 7 * e, string: 3, fret: 5, duration: 0.95 * e, articulation: 'pull' },
        { time: 8 * e, string: 2, fret: 7, duration: 3.8 * e, vibrato }, { time: 12 * e, string: 3, fret: 5, duration: 0.95 * e }, { time: 13 * e, string: 3, fret: 7, duration: 0.95 * e }, { time: 14 * e, string: 4, fret: 5, duration: 1.95 * e, vibrato },
      ],
    };
  },
};

const guitar = makeGuitar(7);
guitar.gainDb = -5;
const rendered = new Map<string, Promise<AudioBuffer>>();

function phrase(id: PhraseId): Promise<AudioBuffer> {
  const ctx = audio.ctx!;
  const key = `${id}@${ctx.sampleRate}`;
  let job = rendered.get(key);
  if (!job) {
    const { notes, seconds } = WRITE[id]();
    job = renderAsync(guitar, notes, { sampleRate: ctx.sampleRate, seconds: seconds + 1.5, seed: 5, noise: false }).then((x) => {
      // What still rings at the end belongs to the start of the next round.
      const n = Math.round(seconds * ctx.sampleRate);
      const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
      const y = buffer.getChannelData(0);
      for (let i = 0; i < x.length; i++) y[i % n] += x[i];
      return buffer;
    });
    rendered.set(key, job);
  }
  return job;
}

export function useTry(): { playing: boolean; phrase: PhraseId; toggle: () => void; choose: (id: PhraseId) => void } {
  const [playing, setPlaying] = useState(false);
  const [which, setWhich] = useState<PhraseId>('riff');
  const stopIt = useRef<(() => void) | null>(null);
  /** Goes up with every start and stop, so a late start knows it is no longer wanted. */
  const turn = useRef(0);
  const stop = (): void => {
    turn.current++;
    stopIt.current?.();
    stopIt.current = null;
  };
  const start = async (id: PhraseId): Promise<void> => {
    stop();
    const mine = turn.current;
    setPlaying(true);
    try {
      const into = await audio.openRig();
      const buffer = await phrase(id);
      if (mine !== turn.current) return;
      const ctx = audio.ctx!;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(into);
      source.start();
      stopIt.current = () => {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
        source.stop(ctx.currentTime + 0.1);
      };
    } catch {
      setPlaying(false);
    }
  };
  useEffect(() => stop, []);
  return {
    playing,
    phrase: which,
    toggle: () => {
      if (!playing) void start(which);
      else {
        stop();
        setPlaying(false);
      }
    },
    choose: (id) => {
      setWhich(id);
      if (playing) void start(id);
    },
  };
}
