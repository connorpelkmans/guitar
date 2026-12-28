/**
 * Every built-in piece, start to finish, played by the simulated guitar (SYNTHETIC) through the live
 * analysis session: a perfect performance must pass, a flawed one must get the feedback that names the flaw.
 * Split over a few test files so they run side by side.
 */
import { describe, expect, it } from 'vitest';
import { pieces } from '../content/pieces';
import { grade, type Report } from '../src/coach/grade';
import { checkPass, itemById } from '../src/coach/lessons';
import { timeline, type Chart, type TimedNote } from '../src/engine/chart';
import type { TechniqueName } from '../src/engine/judge';
import { calibrateSim } from '../src/engine/sim/corpus';
import { makeGuitar } from '../src/engine/sim/guitar';
import { perform, type Flaws } from '../src/engine/sim/performer';
import { playThrough } from '../src/engine/sim/play';

const SR = 44100;
const guitar = makeGuitar(1500);
let profile: ReturnType<typeof calibrateSim> | undefined;

export function run(chart: Chart, flaws: Flaws, speed: number, seed = 1): { report: Report; notes: TimedNote[] } {
  profile ??= calibrateSim('modal', guitar, SR);
  const { notes } = timeline(chart, speed);
  const played = perform(notes, seed, chart.path === 'fingerstyle' ? 'finger' : 'pick', flaws);
  const r = playThrough(notes, played.notes, guitar, profile, SR, seed);
  return { report: grade(notes, r.judged, r.details, { extras: r.extras.length }), notes };
}

/** One deliberate flaw that suits the piece, and the feedback it has to get. */
export function flawFor(chart: Chart, index: number): { name: string; flaws: Flaws; expect: (r: Report) => void } {
  const { notes } = timeline(chart);
  const bass = notes.filter((n) => n.voice === 'bass').length;
  const melody = notes.length - bass;
  const count = (t: (n: TimedNote) => boolean): number => notes.filter(t).length;
  const technique: [TechniqueName, number][] = [
    ['palm-mute', count((n) => n.palmMute)], ['bend', count((n) => n.bend !== null)], ['slide', count((n) => n.how === 'slide')], ['hammer-on', count((n) => n.how === 'hammer')], ['vibrato', count((n) => n.vibrato)],
  ];
  const top = technique.sort((a, b) => b[1] - a[1])[0];
  if (top[1] >= 4) {
    return { name: 'techniques played plain', flaws: { plain: true, bendCents: -90 }, expect: (r) => { expect(r.feedback.focus).toBe('technique'); expect(r.accuracy, 'right notes still count').toBeGreaterThan(0.8); } };
  }
  const chords = count((n) => notes.filter((m) => m.time === n.time).length > 3);
  if (chords > notes.length / 2) return { name: 'G string muted', flaws: { muted: [3] }, expect: (r) => { expect(r.feedback.focus).toBe('chord-string'); expect(r.feedback.text).toContain('G string'); } };
  if (bass >= 6 && melody >= 6 && index % 2 === 0) return { name: 'melody too quiet', flaws: { melodyDb: -10, bassDb: 2 }, expect: (r) => expect(['melody-buried', 'melody-missing']).toContain(r.feedback.focus) };
  if (index % 3 === 0) return { name: 'late', flaws: { shift: 0.085 }, expect: (r) => expect(r.feedback.focus).toBe('late') };
  // Two low notes at once: the asked-for note is gone, but which other note replaced it often can't be told. Saying so is right.
  const pairs = count((n) => notes.filter((m) => m.time === n.time).length > 1);
  if (index % 3 === 1 && chart.path === 'riffs' && pairs > notes.length / 2) {
    return { name: 'wrong frets in power chords', flaws: { wrongFret: 0.4 }, expect: (r) => { expect(['wrong-note', 'missing']).toContain(r.feedback.focus); expect(r.wrong + r.miss).toBeGreaterThan(notes.length * 0.2); } };
  }
  if (index % 3 === 1) return { name: 'wrong frets', flaws: { wrongFret: 0.4 }, expect: (r) => { expect(r.feedback.focus).toBe('wrong-note'); expect(r.wrong).toBeGreaterThan(notes.length * 0.2); } };
  return { name: 'skipped notes', flaws: { skip: 0.4 }, expect: (r) => expect(['missing', 'bass-missing', 'melody-missing']).toContain(r.feedback.focus) };
}

export function contentSuite(part: number, parts: number): void {
  describe(`every built-in piece, part ${part + 1}`, () => {
    pieces.forEach((chart, i) => {
      if (i % parts !== part) return;
      const item = itemById(chart.id)!;
      it(`${chart.title}: perfect passes`, { timeout: 60_000 }, () => {
        const { report } = run(chart, {}, 1);
        expect(checkPass(item.pass, report, 100)).toEqual({ passed: true, reason: '' });
        expect(report.score).toBeGreaterThanOrEqual(88);
        expect(report.feedback.focus, `${report.feedback.text} ${JSON.stringify(report.techniques)}`).toBe('clean');
      });
      const flaw = flawFor(chart, i);
      it(`${chart.title}: ${flaw.name}`, { timeout: 60_000 }, () => {
        const { report } = run(chart, flaw.flaws, 1, 2);
        expect(report.feedback.focus).not.toBe('clean');
        flaw.expect(report);
      });
    });
  });
}
