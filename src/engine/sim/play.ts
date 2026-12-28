/** Plays expected notes to the live analysis session with the simulated guitar (SYNTHETIC) and collects what the judge says. */
import { engineFret, type TimedNote } from '../chart';
import type { ExpectedNote, JudgeEvent, JudgeOptions, JudgedNote, NoteDetail } from '../judge';
import type { GuitarProfile } from '../profile';
import { AnalysisSession } from '../session';
import { lowestHz } from '../tuning';
import { STRINGS } from '../music';
import type { SimGuitar, SimNote } from './guitar';
import { render, type Engine } from './corpus';

export interface PlayResult {
  judged: Map<number, JudgedNote>;
  details: Map<number, NoteDetail>;
  extras: Extract<JudgeEvent, { type: 'extra' }>[];
}

export const toExpected = (n: TimedNote, offset: number): ExpectedNote => ({
  id: n.id, time: n.time + offset, duration: n.duration, string: n.string, fret: engineFret(n, n.fret), how: n.how, fromFret: n.fromFret === null ? null : engineFret(n, n.fromFret),
  palmMute: n.palmMute, dead: n.dead, bend: n.bend, vibrato: n.vibrato,
});

export function playThrough(
  expected: readonly TimedNote[],
  played: readonly SimNote[],
  guitar: SimGuitar,
  profile: GuitarProfile,
  sampleRate: number,
  seed: number,
  opts: { engine?: Engine; judge?: Partial<JudgeOptions> } = {},
): PlayResult {
  const lead = 0.5;
  const end = Math.max(...expected.map((n) => n.time + n.duration), 0) + 1.2;
  const x = render(opts.engine ?? 'modal', guitar, played.map((n) => ({ ...n, time: n.time + lead })), sampleRate, lead + end, seed);
  const s = new AnalysisSession(sampleRate);
  s.command({ type: 'profile', profile });
  const open = STRINGS.map((t) => expected.find((n) => n.string === t.index)?.open ?? t.midi);
  s.command({ type: 'judge-start', run: 1, options: opts.judge, lowestHz: lowestHz(open) });
  s.command({ type: 'judge-add', notes: expected.map((n) => toExpected(n, lead)) });
  const out: PlayResult = { judged: new Map(), details: new Map(), extras: [] };
  for (let i = 0; i < x.length; i += 512) {
    for (const e of s.process(x.subarray(i, i + 512))) {
      if (e.type === 'judged') out.judged.set(e.note.id, e.note);
      else if (e.type === 'detail') {
        const old = out.details.get(e.detail.id);
        out.details.set(e.detail.id, old ? { id: old.id, techniques: [...old.techniques, ...e.detail.techniques], held: e.detail.held ?? old.held } : e.detail);
      } else if (e.type === 'extra') out.extras.push(e);
    }
  }
  return out;
}
