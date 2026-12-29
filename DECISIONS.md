# Decisions

Newest at the bottom of each section. Each entry: what was chosen, and why.

## Tools

- **Playwright pinned to 1.63**: matches the browser available where this was built. Any later version should work after `npx playwright install chromium`.
- **Dependencies kept few**: React (MIT), idb (ISC), Barlow fonts (OFL-1.1), alphaTab (MPL-2.0, unmodified, loaded only when importing a file). Build and test tools: Vite, Vitest, tsx (MIT), TypeScript and Playwright (Apache-2.0). Nothing GPL or AGPL.
- **Engine purity is enforced** by a tsconfig without DOM types plus a test that reads the imports.

## Detection

- **Pitch: McLeod method (MPM)**, written from the paper. Windows grow from 41 ms to 123 ms after the attack until there are enough periods, so high notes are fast and low E is still right.
- **Onsets: two detectors in parallel.** One hears the click of a pick, one hears new partials (soft finger plucks over ringing strings). The second one roughly halved misses on ringing strings.
- **New notes over ringing ones: subtract the spectrum from just before the attack**, then find the pitch of what is left.
- **Chord check: weigh all combinations of silent strings.** For the expected chord, each string's partials are predicted from the calibration profile; partials that share a frequency are pooled; every subset of "these strings are silent" is fitted and compared (Bayesian, Laplace approximation). The result is a probability per string, which is what makes "uncertain" meaningful.
- **Fretted notes are predicted from open strings.** A pickup's comb filter depends only on absolute frequency for a given string, so an open string's spectrum read as a curve over frequency describes its frets too. On synthetic audio the prediction is unbiased. Real guitars may differ; that is the first thing to check with Test Lab takes.
- **Octave doubles are separated by tiny tuning differences.** High E in Em shares every partial with two lower strings. Nearly equal tunings still leave upper partials a few Hz apart, so close partials get separate slices of spectrum where possible. This raised muted strings caught from about 90 % to 95 % on development guitars.
- **Chord evidence above 2.6 kHz is ignored**: low strings have partials up there that nobody modelled, and they were being credited to dead strings.
- **Prior chance that a string is silent: 40 %.** Deliberately high. The app listens because something may be wrong, and a false "uncertain" costs one extra check while a missed dead string teaches a bad habit.
- **Tried and dropped:** learning each fretted note separately (no gain on synthetic audio), listening longer than 0.8 s (no gain, slower feedback).

## Simulated guitar

- **Two unrelated synthesis methods.** Modal synthesis is the main one (per-partial decay, stiffness, pick and pickup position, two polarisations, hum). A waveguide string checks that detection isn't just the modal synth run backwards.
- **Waveguide model corrected during development, not to flatter the numbers:** string damping no longer changes at random between plucks of the same string, and thin strings are no longer 15 dB quieter than thick ones, because pickups are set up to balance them.
- **Seeds:** guitars 1-99 were used for tuning, 1000+ for reported numbers, 1500+ for the test suite.
- **Calibration is simulated too**: the test guitars go through the same calibration maths as a real one, not through their true parameters.

## Playing along: judge, grades, techniques

- **A note counts when new energy arrives at its pitch.** Strings that ring on are expected and never a mistake. The judge says whether the expected pitch arrived, never which string made it.
- **Strummed chords inside songs reuse the Chord Doctor's check**, so both give the same answer.
- **A steady lag is learned while playing.** A player who is always 85 ms late in sixteenths lands nearer to the *next* note, and was told that notes were missing. The judge now takes the median offset of attacks with room on both sides (at least five, 40 to 130 ms, little spread) and matches with it. The verdict still says "late". Found by the test that plays every song late.
- **"Uncertain" costs nothing and earns nothing**, for notes and for techniques. A technique never takes credit away from the right note.
- **Hammer-ons and pull-offs** need the pitch change and a softer attack than a picked note. When the attack can't be judged because other strings are louder, the answer is "uncertain".
- **One-fret slides are uncertain on purpose.** They are a single step in pitch, exactly like a hammer-on.
- **One piece of advice per run**, about whatever cost the most points. Timing wins when most notes are late.
- **Passing** needs a score and a speed that fit the piece (80 points at 80 % speed for lessons, 70 at 70 % for riffs and songs), and in technique lessons most of the techniques.
- **Timing follows the audio clock.** When the browser skips audio, the lost time is noticed and taken into account; output delay is measured all along, not once.
- **Band sounds are rendered in a worker before they are needed**, so the first note isn't late.

## Lessons and music

- **Shorthand for built-in pieces** (`content/lang.ts`), because JSON by hand invites mistakes. Every chart goes through the validator, including a check that a hand can play it.
- **Well-known songs are in the public domain**: Mutopia Project, Project Gutenberg and traditional tunes, in arrangements of our own. No tab site was copied.
- **Big hits: chords only.** The order of the chords in a song is free to use; tune, words and recording are not. So there are twelve loops with the chords of hits over a backing of our own, named "Chords of ...", and five new songs in the same styles. The real song comes in through the player's own tab and recording.
- **Uploads are not checked for copyright.** They stay on the player's computer and are never sent anywhere.

## Own recordings

- **The recording is never warped at full speed.** The tab follows the recording's beats instead, so it sounds untouched.
- **Lining up**: attack strength and pitch classes of the recording; a beat tracker (dynamic programming, after Ellis); then every start, tempo multiple and key within a few semitones is compared with the chart's own notes, chords and band. Of nearly equal starts a whole number of bars apart, the earliest wins.
- **It says when it isn't sure**, and the ear has the last word: start by bar, beat or 10 ms, half or double time, key, or a tap on the first beat.
- **Slower and other keys**: overlapping pieces joined where they fit best (WSOLA), in a worker. Simple, no dependency, good for the 50 to 100 % range used here.

## Adding songs

- **alphaTab reads Guitar Pro and MusicXML**; its library is MPL-2.0, used as it is and loaded only when needed.
- **pdf.js without its bundled fonts**, whose licences differ from its own. Text in the PDF fills in and corrects numbers read from the picture.
- **Own reader for pictures**: lines and bars by geometry, numbers by two small networks (printed and typed) trained on drawings of tabs in free fonts (`tools/glyphs`). General text recognition handles stacked fret numbers badly, and nothing leaves the computer this way.
- **Playback lines go before anything is read**, by their colour (grey ink takes the same from red, green and blue) or because they stick out of the staff. A bar the picture cuts off lasts as long as its visible notes, measured by the spacing of the whole bars next to it.
- **Ordinary notes**: a third network finds the symbols, geometry does the rest (stems, beams, flags, ties, bar lines, which staves belong
  together). Bars are then filled voice by voice so that all lengths add up, with the least change to what was printed.
- **One note head can belong to two voices.** Each stem gets its own length: the beam counts for one, a dot or a hollow head for the other.
- **A small 3 can be a triplet or a finger.** Both are tried, and the one that fills the bar wins.
- **A score with several instruments asks which part to play.** Names are shown as cut out of the page rather than guessed.
- **Notes don't say where to play them**, so the frets are chosen for easy reach. A plain treble clef is read as guitar music, an octave
  lower than printed; parts outside the guitar's range move by octaves, and the app says so.
- **Rhythm** comes from stems, beams, letters or counting if the sheet has them, otherwise from the spacing: the note lengths that fill the bar exactly and fit best. Bars that were guessed are marked.
- **Doubt is shown.** Marked notes next to the original beat a silent mistake.
- **Other tunings**: play as in the recording (retune) or "easy" with as little retuning as possible, sounding higher or lower. Tabs for bass and seven strings are put on a guitar's six.
- **What can't be played is listed with its bars**, never dropped silently.

## Stage, guitars and tone

- **three.js and Microsoft Rocketbox people** (both MIT), adapted by `tools/people/convert.ts`. Movement is worked out from the notes that are played, not from recorded clips: hands go to the frets, sticks to the drums.
- **Guitars are shaped like the classic types, without brand names or logos.**
- **The stage never costs a note**: 30 pictures per second at most, lower quality when slow, hidden when that isn't enough or there is no graphics card.
- **Amps and pedals follow published schematics** (component values, tone stacks solved as circuits, four times oversampling). Names are our own; the app says what inspired each one. Not measured against real units.
- **Detection always hears the dry guitar.** The rig sits between the input and the speakers, off by default, with a warning about delay and feedback.
- **Muted strings inside a ringing chord are "uncertain", never wrong.** Muting is heard by how fast the sound dies, and the other strings keep the sound up. Only a muted string played on its own can be called wrong.

## Test Lab, Echo

- **17 prompts first, 85 in all.** The first session covers what matters most: silence, single notes, the five chords clean and with the string that beginners lose most often muted.
- **A label says what was asked, not what was heard.** The player confirms or throws the take away. The calibration profile goes into each label, so files can be scored on another computer.
- **Echo waits for a certain pitch** and is called experimental: low notes need several periods, so they lag.

## Look

- **Large, dark, few words, one thing to do.** Readable from a metre away; each state has a sign or word besides its colour. Tab is the default view, the highway one key away.
- **Title case** for headings, buttons, labels and names; sentences stay sentences.
