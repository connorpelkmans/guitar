# Decisions

Newest at the bottom of each section. Each entry: what was chosen, and why.

## Tools

- **Playwright pinned to 1.63**: matches the browser available where this was built. Any later version should work after `npx playwright install chromium`.
- **Dependencies kept few**: React (MIT), idb (ISC), Barlow fonts (OFL-1.1), alphaTab (MPL-2.0, unmodified, loaded only when importing a file). Build and test tools: Vite, Vitest, tsx (MIT), TypeScript and Playwright (Apache-2.0). Nothing GPL or AGPL.
- **Engine purity is enforced** by a tsconfig without DOM types plus a test that reads the imports.

## Detection

- **Pitch: McLeod method (MPM)**, written from the paper. Windows grow from 41 ms to 123 ms after the attack until there are enough periods, so high notes are fast and low E is still right.
- **Onsets: two detectors in parallel.** One hears the click of a pick, one hears new partials (soft finger plucks over ringing strings). The second one cut misses on ringing strings by about two thirds.
- **New notes over ringing ones: subtract the spectrum from just before the attack**, then find the pitch of what is left.
- **Chord check: weigh all combinations of silent strings.** For the expected chord, each string's partials are predicted from the calibration profile; partials that share a frequency are pooled; every subset of "these strings are silent" is fitted and compared (Bayesian, Laplace approximation). The result is a probability per string, which is what makes "uncertain" meaningful.
- **Fretted notes are predicted from open strings.** A pickup's comb filter depends only on absolute frequency for a given string, so an open string's spectrum read as a curve over frequency describes its frets too. On synthetic audio the prediction is unbiased. Real guitars may differ; that is the first thing to check with Test Lab takes.
- **Octave doubles are separated by tiny tuning differences.** High E in Em shares every partial with two lower strings. Nearly equal tunings still leave upper partials a few Hz apart, so close partials get separate slices of spectrum where possible. This raised muted strings caught from about 88 % to 95 % on development guitars.
- **Chord evidence above 2.6 kHz is ignored**: low strings have partials up there that nobody modelled, and they were being credited to dead strings.
- **Prior chance that a string is silent: 40 %.** Deliberately high. The app listens because something may be wrong, and a false "uncertain" costs one extra check while a missed dead string teaches a bad habit.
- **Tried and dropped:** learning each fretted note separately (no gain on synthetic audio), listening longer than 0.8 s (no gain, slower feedback).

## Simulated guitar

- **Two unrelated synthesis methods.** Modal synthesis is the main one (per-partial decay, stiffness, pick and pickup position, two polarisations, hum). A waveguide string checks that detection isn't just the modal synth run backwards.
- **Waveguide model corrected during development, not to flatter the numbers:** string damping no longer changes at random between plucks of the same string, and thin strings are no longer 15 dB quieter than thick ones, because pickups are set up to balance them.
- **Seeds:** guitars 1-99 were used for tuning, 1000+ for reported numbers, 1500+ for the test suite.
