# FretCoach plan

FretCoach is a local, desktop-Chrome app that listens to an electric guitar through a USB
interface, says what went wrong (above all: which string in a chord isn't ringing), and helps fix it.

## Shape of the code

| Folder | What lives there | Rule |
| --- | --- | --- |
| `src/engine/` | FFT, onset, pitch, chord check, judge, chart format, calibration maths, WAV, label format, scoring, simulated guitar, lining up recordings | Pure TypeScript. No DOM types, no browser imports (enforced by its own tsconfig and a test) |
| `src/audio/` | Device handling, AudioWorklet capture, analysis Worker, simulated-guitar input, band sounds, tone rig, recordings | Browser glue around the engine |
| `src/coach/` | Chord Doctor flow, lessons, weak-spot memory, grading, trainer, backing tracks, Test Lab prompts | Pure logic, unit tested |
| `src/tabs/` | Reads typed tabs, PDFs and pictures into charts | Pure logic, unit tested |
| `src/ui/` | React screens, chord diagram, tab and highway canvas, 3D stage | No detection logic |
| `cli/` | Node CLI: analyse, score Test Lab files, generate audio, benchmark | Imports the same engine |
| `tests/`, `e2e/` | Vitest and Playwright | |

## Milestones

1. **Engine, CLI, tests.** Simulated guitar (two different synthesis methods), onset + MPM pitch,
   expected-chord check with per-string states, WAV/label IO, benchmark with held-out seeds.
2. **Input, tuner, calibration, debug view.** Device and channel choice, processing-off checks, level
   warnings, profile building, click timing, IndexedDB.
3. **Chord Doctor (top priority).** Strum, diagram, pick-one-at-a-time check, things to try, drill,
   retest, three clean in a row, weak spots return later.
4. **Foundations lessons.** Eight, each with goal, demo sound, live feedback, pass condition.
5. **Game.** Audio-clock highway, hit/early/late/wrong/miss, speed, loop, wait-for-me, three original songs.
   - Play view (asked for mid-build, with a screenshot): a scrolling tab staff like a video lesson. Six lines,
     high e on top, bar numbers, chord names, section title and lyrics above, the current bar highlighted, a
     moving playhead, slur arcs, X for dead notes, the current chord's diagram on the right and a progress line
     below. It is the default; the six-lane highway is one key away.
6. **Fingerstyle and Riffs** (added mid-build; wins over anything above it conflicts with).
   - Home screen with three paths: Foundations, Fingerstyle, Riffs. Each: lessons, songs, saved progress,
     suggested next step.
   - Chart format v1 carries it all from the start: durations, voice, p-i-m-a, pick direction, palm mute,
     dead note, hammer-on, pull-off, slide, bend, vibrato, let-ring. Validator: bar lengths, stretches,
     two notes on one string.
   - Detection from *new* energy at each expected pitch, so ringing notes aren't mistakes. Two notes at once.
   - Fingerstyle: 8 lessons, 4 songs (2 originals, own arrangements of Greensleeves and Amazing Grace).
     Bass and melody scored apart, plus evenness, notes cut short, balance. p-i-m-a shown, never scored.
   - Riffs: 8 lessons, 6 original riffs, 2 full songs, Riff Trainer (60 % start, +5 % after 3 clean,
     -5 % after 3 failed, mini-loop of the notes that keep going wrong). Techniques scored or "uncertain".
   - Palm-mute calibration step (open vs muted). Optional amp sound, off by default. Detection stays dry.
   - Import Guitar Pro and MusicXML through alphaTab (MPL-2.0, used unmodified, loaded on demand).
7. **Echo.** Experimental synth and MIDI out.
8. **Finish.** Test Lab with prompts for every technique (pick and fingers), every built-in lesson, song and
   riff played start to finish by the simulated guitar (perfect passes, flawed gets the right feedback),
   screenshots reviewed, README, accuracy report.
9. **Well-known songs for every style** (added mid-build, done last). Search online for famous pieces that are
   free to use (traditional, public domain or openly licensed) covering single notes, chords, fingerstyle and
   riffs, note each source, and add them as playable charts. Tabs of songs still in copyright are not copied
   into the app; those come in through the file importer from files the player already has.

10. **Add a Song** (added mid-build). Any kind of tab becomes a playable song: typed text, photos, screenshots, scans, PDF, Word,
    Guitar Pro, MusicXML. Shown next to the original, doubtful notes marked, fixable before saving. Other tunings, capo, bass and
    seven strings included. Checked on sheets printed by four unrelated programs and on samples found online.
11. **Stage** (added mid-build). A band above the tab, moving to the music, and 20 guitars in many finishes. Real-looking, nothing fictional.
12. **Tone** (added mid-build). Amps, cabinets and pedals modelled on well-known ones. Never in the way of detection.
13. **Pop** (added mid-build). Chords behind twelve hits, five new songs in today's styles, and the player's own recording as backing.

Milestones 1 to 13 are built. What falls short is listed in README.md under "Known limits" and in docs/ACCURACY.md.

After each milestone: typecheck, tests, build, commit.

## How accuracy is measured

- All audio is synthetic and labelled as such. Tuning uses *development* seeds; the reported numbers use
  *held-out* seeds and simulated guitars that were never used while tuning.
- A second synthesis method (string waveguide) checks that the detector isn't just the inverse of the first.
- Targets: single notes >= 98 %, muted strings caught >= 90 %, false alarms on clean chords < 5 %.
  Arpeggio notes >= 95 %, both notes of a pinch >= 90 %, bend pitch within 20 cents, techniques >= 85 %.
  "Uncertain" is counted separately and never as a success.
- Tab pictures: seven pieces were used while building the reader; the reported numbers come from the other pieces.
- Nothing here says anything about a real guitar. The Test Lab exists to find that out.
