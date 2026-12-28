/**
 * Turns what the judge heard into a score and ONE thing to work on. Uncertain notes count neither for nor
 * against the player. Fingers are never graded: audio can't show them.
 */
import type { TimedNote } from '../engine/chart';
import { median } from '../engine/fft';
import type { JudgedNote, NoteDetail, TechniqueName } from '../engine/judge';
import { STRINGS, noteName } from '../engine/music';

export interface VoiceReport {
  notes: number;
  accuracy: number;
  /** Typical timing wobble, ms. */
  unevenMs: number;
  /** Mean loudness against calibration, dB. */
  gainDb: number | null;
}

export type Focus =
  | 'lost' | 'late' | 'early' | 'uneven' | 'wrong-note' | 'missing' | 'chord-string' | 'bass-missing' | 'melody-missing'
  | 'melody-buried' | 'bass-buried' | 'cut-short' | 'technique' | 'clean';

export interface Feedback {
  focus: Focus;
  /** What went well and the one thing to change, short enough to read from a metre away. */
  text: string;
  /** What to do about it. */
  tip: string;
  technique?: TechniqueName;
}

export interface Report {
  total: number;
  hit: number;
  early: number;
  late: number;
  wrong: number;
  miss: number;
  uncertain: number;
  /** 0..1, uncertain notes left out. */
  accuracy: number;
  /** 0..100 with techniques included. */
  score: number;
  stars: number;
  timing: { offsetMs: number; spreadMs: number } | null;
  voices: Partial<Record<'bass' | 'melody', VoiceReport>>;
  /** Melody level minus bass level, dB. */
  balanceDb: number | null;
  cutShort: number[];
  techniques: Partial<Record<TechniqueName, { ok: number; off: number; uncertain: number; value: number | null }>>;
  extras: number;
  feedback: Feedback;
}

export const BALANCE_LIMIT_DB = 6;
const mean = (x: readonly number[]): number => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);

/** Average offset and typical distance from it, without the wildest tenth on either side. */
function steadiness(offs: readonly number[]): { offsetMs: number; spreadMs: number } {
  const cut = Math.floor(offs.length * 0.1);
  const kept = [...offs].sort((a, b) => a - b).slice(cut, offs.length - cut);
  const offsetMs = mean(kept);
  // Cutting the tails of a bell curve makes it look 1.5 times narrower than it is.
  return { offsetMs, spreadMs: Math.sqrt(mean(kept.map((o) => (o - offsetMs) ** 2))) * (cut > 0 ? 1.5 : 1) };
}

/** Notes and chords count as good when the pitch was right, early and late ones a little less. */
const OFF_BEAT_CREDIT = 0.7;
const credit = (j: JudgedNote | undefined): number | null =>
  !j || j.verdict === 'miss' || j.verdict === 'wrong' ? 0 : j.verdict === 'uncertain' ? null : j.verdict === 'hit' ? 1 : OFF_BEAT_CREDIT;

export function grade(
  notes: readonly TimedNote[],
  judged: ReadonlyMap<number, JudgedNote>,
  details: ReadonlyMap<number, NoteDetail>,
  opts: { extras?: number; timed?: boolean } = {},
): Report {
  const count = { hit: 0, early: 0, late: 0, wrong: 0, miss: 0, uncertain: 0 };
  let sum = 0;
  let of = 0;
  for (const n of notes) {
    const j = judged.get(n.id);
    count[j?.verdict ?? 'miss']++;
    const c = credit(j);
    if (c === null) continue;
    sum += c;
    of++;
  }
  const accuracy = of > 0 ? sum / of : 0;
  const right = (n: TimedNote): boolean => ['hit', 'early', 'late'].includes(judged.get(n.id)?.verdict ?? 'miss');

  // One timing value per attack, so a six-string strum doesn't outvote a melody note.
  const attacks = new Map<number, number>();
  for (const n of notes) {
    const j = judged.get(n.id);
    if (right(n) && j?.offset != null && n.how === 'pluck') attacks.set(Math.round(n.time * 1000), j.offset * 1000);
  }
  const offs = [...attacks.values()];
  const timing = opts.timed !== false && offs.length >= 4 ? steadiness(offs) : null;

  const voices: Report['voices'] = {};
  for (const voice of ['bass', 'melody'] as const) {
    const own = notes.filter((n) => n.voice === voice);
    if (own.length === 0) continue;
    const known = own.map((n) => credit(judged.get(n.id))).filter((c): c is number => c !== null);
    const o = own.filter(right).map((n) => judged.get(n.id)!.offset).filter((v): v is number => v !== null).map((v) => v * 1000);
    const g = own.filter(right).map((n) => judged.get(n.id)!.gainDb).filter((v): v is number => v !== null);
    voices[voice] = {
      notes: own.length, accuracy: known.length ? mean(known) : 0,
      unevenMs: o.length > 2 ? steadiness(o).spreadMs : 0, gainDb: g.length >= 3 ? median(g) : null,
    };
  }
  const two = (voices.bass?.notes ?? 0) >= 3 && (voices.melody?.notes ?? 0) >= 3;
  const balanceDb = two && voices.bass!.gainDb !== null && voices.melody!.gainDb !== null ? voices.melody!.gainDb! - voices.bass!.gainDb! : null;

  const cutShort = notes.filter((n) => right(n) && (details.get(n.id)?.held ?? 1) < 0.7).map((n) => n.id);
  const heldKnown = notes.filter((n) => right(n) && details.get(n.id)?.held != null).length;

  const techniques: Report['techniques'] = {};
  const values: Partial<Record<TechniqueName, number[]>> = {};
  for (const n of notes) {
    for (const t of details.get(n.id)?.techniques ?? []) {
      const r = (techniques[t.name] ??= { ok: 0, off: 0, uncertain: 0, value: null });
      r[t.verdict]++;
      if (t.value !== null) (values[t.name] ??= []).push(t.value);
    }
  }
  for (const [name, list] of Object.entries(values)) techniques[name as TechniqueName]!.value = median(list);
  const ok = Object.values(techniques).reduce((a, t) => a + t.ok, 0);
  const off = Object.values(techniques).reduce((a, t) => a + t.off, 0);
  // Techniques are the last fifth of the score, and only as far as they could be judged.
  const score = Math.round(100 * accuracy * (ok + off > 0 ? 0.8 + (0.2 * ok) / (ok + off) : 1));

  const report: Report = {
    total: notes.length, ...count, accuracy, score, stars: score >= 95 ? 3 : score >= 85 ? 2 : score >= 70 ? 1 : 0,
    timing, voices, balanceDb, cutShort, techniques, extras: opts.extras ?? 0,
    feedback: { focus: 'clean', text: '', tip: '' },
  };
  report.feedback = pickFeedback(report, notes, judged, heldKnown, right);
  return report;
}

function praise(r: Report, two: boolean): string {
  if (two && r.voices.bass!.accuracy > 0.85 && r.voices.bass!.unevenMs < 28) return 'Your bass is steady';
  if (r.timing && Math.abs(r.timing.offsetMs) < 25 && r.timing.spreadMs < 28 && r.accuracy > 0.6) return 'Your timing is steady';
  if (r.accuracy > 0.85) return 'The notes are right';
  if (r.accuracy > 0.6) return 'Most of it is there';
  return '';
}
const join = (good: string, but: string): string => (good ? `${good}, but ${but}.` : `${but[0].toUpperCase()}${but.slice(1)}.`);

const TECHNIQUE_WORDS: Record<TechniqueName, { but: string; tip: string }> = {
  'palm-mute': { but: 'the palm mutes ring too long', tip: 'Rest the side of your hand on the strings right at the bridge.' },
  'dead-note': { but: 'the dead notes still ring', tip: 'Lift your fretting fingers until they only touch the strings.' },
  'hammer-on': { but: 'the hammer-ons sound picked', tip: 'Pick the first note only. Drop the finger hard, right behind the fret.' },
  'pull-off': { but: 'the pull-offs sound picked', tip: 'Pick the first note only. Pull the finger slightly down as it leaves.' },
  slide: { but: 'the slides jump instead of gliding', tip: 'Keep the finger pressed down while your whole hand moves.' },
  bend: { but: 'the bends miss their pitch', tip: 'Play the target note on its own fret first, then match it.' },
  vibrato: { but: 'the vibrato is hard to hear', tip: 'Rock the string slowly and wider than feels polite.' },
};

function pickFeedback(r: Report, notes: readonly TimedNote[], judged: ReadonlyMap<number, JudgedNote>, heldKnown: number, right: (n: TimedNote) => boolean): Feedback {
  const two = !!r.voices.bass && !!r.voices.melody && r.voices.bass.notes >= 3 && r.voices.melody.notes >= 3;
  const good = praise(r, two);
  const where = (n: TimedNote): string => `bar ${n.bar + 1}`;
  const place = (n: TimedNote): string => `${STRINGS[n.string].name} string, ${n.fret === 0 ? 'open' : `fret ${n.fret}`}`;
  if (r.accuracy < 0.4) {
    return { focus: 'lost', text: 'That was too fast for now.', tip: 'Slow it down, or turn on “wait for me” and find the notes first.' };
  }
  const bass = r.voices.bass;
  const melody = r.voices.melody;
  // The same mistake at the same place, or one string that keeps failing in chords.
  const failed = notes.filter((n) => ['wrong', 'miss'].includes(judged.get(n.id)?.verdict ?? 'miss'));
  const wrong = failed.filter((n) => judged.get(n.id)?.verdict === 'wrong');
  if (two && wrong.length * 2 < failed.length && Math.abs(bass!.accuracy - melody!.accuracy) > 0.2) {
    return bass!.accuracy < melody!.accuracy
      ? { focus: 'bass-missing', text: 'The melody is there, but bass notes go missing.', tip: 'Play only the thumb part once, then add the fingers.' }
      : { focus: 'melody-missing', text: join(bass!.accuracy > 0.85 ? 'Your bass is steady' : '', 'melody notes go missing'), tip: 'Play only the melody once, then put the thumb back.' };
  }

  const chordSize = (n: TimedNote): number => notes.reduce((a, m) => a + (Math.abs(m.time - n.time) < 1e-3 ? 1 : 0), 0);
  const inChords = failed.filter((n) => chordSize(n) > 3);
  const perString = [0, 1, 2, 3, 4, 5].map((s) => ({ s, bad: inChords.filter((n) => n.string === s).length, all: notes.filter((n) => n.string === s && chordSize(n) > 3).length }));
  const worst = perString.reduce((a, b) => (b.bad > a.bad ? b : a));
  if (worst.bad >= 3 && worst.bad / worst.all > 0.4) {
    return { focus: 'chord-string', text: join(good, `your ${STRINGS[worst.s].name} string often isn't ringing`), tip: 'Take that chord to the Chord Doctor for a minute.' };
  }
  // Off-beat notes cost points too. Talk about missing notes only when they, not the timing, are what costs most points.
  if (r.accuracy < 0.8 && failed.length > (r.early + r.late) * (1 - OFF_BEAT_CREDIT)) {
    const n = wrong[0];
    if (n && wrong.length * 2 >= failed.length) {
      const heard = judged.get(n.id)!.midi;
      return { focus: 'wrong-note', text: `In ${where(n)} I hear ${heard === null ? 'another note' : noteName(heard)}. It should be ${noteName(n.midi)}.`, tip: `That's the ${place(n)}.` };
    }
    // One note of a power chord or pinch: it isn't there, but the sound can't say whether it's silent or fretted wrong.
    const halves = failed.filter((n) => notes.some((m) => m !== n && Math.abs(m.time - n.time) < 1e-3 && right(m)));
    if (halves[0] && halves.length * 2 > failed.length) {
      const n = halves[0];
      return { focus: 'missing', text: join(good, `the ${noteName(n.midi)} in ${where(n)} doesn’t come through`), tip: `That's the ${place(n)}. Check where the finger is, and press a little harder.` };
    }
    if (failed[0]) return { focus: 'missing', text: join(good, `notes go missing from ${where(busiest(failed))} on`), tip: 'Loop those bars at a slower speed.' };
  }
  if (r.timing && r.timing.offsetMs > 38) return { focus: 'late', text: 'The notes are right, but you land late.', tip: 'Aim a little ahead of the beat. Get the next finger ready early.' };
  if (r.timing && r.timing.offsetMs < -38) return { focus: 'early', text: 'The notes are right, but you rush.', tip: 'Tap your foot and wait for the click.' };
  if (r.balanceDb !== null && r.balanceDb < -BALANCE_LIMIT_DB) return { focus: 'melody-buried', text: join(bass!.accuracy > 0.8 ? 'Your bass is steady' : '', 'the melody is getting buried'), tip: 'Lighten the thumb and dig in a little more with your fingers.' };
  if (r.balanceDb !== null && r.balanceDb > BALANCE_LIMIT_DB) return { focus: 'bass-buried', text: 'The melody sings, but the bass is hard to hear.', tip: 'Give the thumb some weight on beats one and three.' };
  if (heldKnown >= 4 && r.cutShort.length / heldKnown > 0.25) {
    const cut = notes.filter((n) => r.cutShort.includes(n.id));
    const low = cut.filter((n) => n.voice === 'bass').length > cut.length / 2;
    return { focus: 'cut-short', text: join(good, `the ${two ? (low ? 'bass' : 'melody') : ''} notes stop too soon`.replace('  ', ' ')), tip: 'Keep the finger down until the next note needs it.' };
  }
  const tech = (Object.entries(r.techniques) as [TechniqueName, { ok: number; off: number; uncertain: number; value: number | null }][])
    .filter(([, t]) => t.off >= 2 && t.off / (t.ok + t.off + t.uncertain) > 0.45)
    .sort((a, b) => b[1].off - a[1].off)[0];
  if (tech) {
    const [name, t] = tech;
    const words = TECHNIQUE_WORDS[name];
    if (name === 'bend' && t.value !== null && Math.abs(t.value) > 20) {
      const cents = Math.round(Math.abs(t.value) / 5) * 5;
      return { focus: 'technique', technique: name, text: join('', `your bends stop about ${cents} cents ${t.value < 0 ? 'too low' : 'too high'}`), tip: t.value < 0 ? 'Push with two or three fingers together, and listen for the target note.' : 'Ease off a little. Play the target note first and match it.' };
    }
    return { focus: 'technique', technique: name, text: join(good, words.but), tip: words.tip };
  }
  if (r.timing && r.timing.spreadMs > 34) return { focus: 'uneven', text: 'The notes are right, but the spacing is uneven.', tip: 'Count the eighths out loud: one-and-two-and.' };
  if (failed.length > 0 && r.accuracy < 0.93) {
    const n = failed[0];
    return { focus: 'missing', text: `Nearly all of it. One spot to fix: ${where(n)}.`, tip: `It's the ${place(n)}.` };
  }
  return { focus: 'clean', text: r.accuracy > 0.97 ? 'Clean from start to finish.' : 'That sounded good.', tip: 'Ready for a little more speed.' };
}

/** First note of the bar with the most failures. */
function busiest(failed: readonly TimedNote[]): TimedNote {
  const per = new Map<number, number>();
  for (const n of failed) per.set(n.bar, (per.get(n.bar) ?? 0) + 1);
  const top = Math.max(...per.values());
  return failed.find((n) => per.get(n.bar) === top)!;
}
