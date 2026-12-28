# FretCoach

FretCoach runs in desktop Chrome on your own computer, listens to your electric guitar through a USB audio interface,
and tells you what went wrong. Above all it finds the string in a chord that isn't ringing, and helps you fix it.
There is no account, no server and nothing to pay for. What you play and what you upload stays on your computer.

> **Not yet proven on a real guitar.** Every number in this repository comes from simulated guitars.
> The [Test Lab](#test-lab-find-out-how-well-it-hears-your-guitar) is there to find out how well it hears yours.

## Start

You need [Node.js](https://nodejs.org) 20.19 or newer and desktop Chrome.

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173) in Chrome. Click **Connect Guitar**, or choose the
**Simulated Guitar** to try everything without one.

## Connect your guitar

1. Plug the guitar into your interface's **instrument** (Hi-Z) input, not a line or microphone input.
2. In FretCoach pick the interface **and the input** the cable is in. Many interfaces have the guitar on input 2;
   the inputs are never mixed together.
3. Turn the gain up until hard strums reach about three quarters of the meter. The app warns you when it clips or is too quiet.
4. Listen through your interface's **direct monitoring**, not through the app: it has no delay. Hearing yourself through
   the app (Setup or Tone) is off by default, comes late, and can howl through speakers. Use headphones for it.
5. Go through **Calibrate** once per guitar: noise, tuning, each string three times plucked and then muted, playing along
   to clicks, and palm mutes. It takes about five minutes and makes the chord check a lot better.

If something is off:

| You see | Try |
| --- | --- |
| "Chrome kept noise suppression switched on" | Look for "audio enhancements" for this device in your system's sound settings and switch them off |
| "Chrome Isn't Allowed to Use Your Audio Input" | Click the icon left of the address, allow the microphone, reload |
| Nothing moves | Wrong input (try input 2), guitar volume at zero, or the interface is taken by another program |
| Everything is "late" | Redo the timing step. Bluetooth headphones add a lot of delay; use a cable |

## What's in it

- **Chord Doctor** (Em, Am, C, G, D): strum, and every string is shown as ringing, weak, dead or uncertain. If one fails
  you pick the strings one at a time, get things to try, a short drill, and a retest. Three clean strums in a row pass.
  Weak spots come back in later sessions.
- **Three paths**: Foundations, Fingerstyle and Riffs, each with eight lessons, plus riffs and songs. Seven well-known
  public domain pieces are among them.
- **Pop**: the chords behind twelve big hits over a backing of the app's own, and five new songs in today's styles.
- **Play**: scrolling tab (or a six-lane highway, `V`), early / late / wrong / miss, streaks, 50 to 100 % speed, loops,
  Wait for Me, and one thing to work on at the end.
- **Riff Trainer**: loops one to four bars, starts at 60 %, goes up 5 % after three clean passes and down 5 % after three
  failed ones, and makes a small loop of the notes you keep missing.
- **A band on stage** above the tab, playing what you hear, with **20 guitars** in many finishes to choose from. `S` hides it.
- **Tone**: 10 amps, 9 speaker cabinets and 20 pedals modelled on well-known ones. Detection always hears the dry guitar.
- **Echo** (experimental): plays detected single notes back through a synth or MIDI. Low notes lag.

Keys are printed on the buttons: `Space` play or pause, `R` retry, `N` next, `Esc` back.

### Add your own songs

**Your Own Songs › Add a Song** takes nearly any tab: Guitar Pro (3 to 8), MusicXML, PDF, photos and screenshots (several pages at
once), text and Word files, or pasted text. You see what was read next to the original. Notes it isn't sure of are marked,
and you can fix them before saving. Guitar Pro and MusicXML are exact; pictures are not always. Files are never sent anywhere.

Sheets with **ordinary notes** instead of a tab work too, also the full score of a band: you choose the instrument you want to play,
and the app chooses frets that are easy to reach.

A tab can also run along **your own recording** of the song (MP3, WAV, M4A, OGG or FLAC): choose **Add My Recording** on the
song's page. The app finds the beat, the start and the key, and you can correct all three by ear. It can slow the recording down
without changing its pitch. Streaming services don't give out files, so it has to be a file you own.

## Test Lab: find out how well it hears your guitar

The Test Lab asks you to play specific things, records them, and exports them with their labels. That is what is needed to
tune detection on a real guitar.

1. Home › **Test Lab**, and stay on **First Session**: 17 prompts, 10 to 15 minutes. Silence, single notes on every string,
   the five chords clean, and each chord once with a string muted.
2. Press **Export**. You get a ZIP with WAV files and one JSON label for each.
3. Score it with the same code the app runs:

```bash
npm run cli -- score ~/Downloads/fretcoach-takes-2027-01-31.zip
```

**Everything** adds prompts for each technique, with a pick and with fingers.

Other commands:

```bash
npm run cli -- analyze take.wav --chord G --channel 2   # what the detector hears in one file
npm run cli -- synth out/                               # the same prompts played by a simulated guitar
npm run bench                                           # accuracy report, writes docs/ACCURACY.md (about 10 minutes)
```

`npm run bench` ends with an error code while any target is missed. Some are; see below.

## How it works

```
interface ─► AudioWorklet (one channel, dry) ─► Web Worker: src/engine ─► judge, Chord Doctor ─► screens
                     └► tone rig (AudioWorklet) ─► speakers, only if you switch it on
```

| Folder | What lives there |
| --- | --- |
| `src/engine/` | Detection, scoring, chart format, simulated guitar, lining up recordings. Pure TypeScript without browser code, so the command line runs exactly the same thing |
| `src/audio/` | Input, worklets, band sounds, tone rig, recordings |
| `src/coach/` | Chord Doctor, lessons, grading, trainer, backing tracks, Test Lab prompts |
| `src/tabs/` | Reads typed tabs, PDFs and pictures |
| `src/ui/`, `src/app/` | Screens, tab and highway, the 3D stage, saving (IndexedDB) |
| `content/` | The built-in pieces in a shorthand; `npm run charts` turns them into `src/charts/*.json` |
| `cli/`, `tools/` | Command line; tools that made test sheets, the reader's networks and the people on stage |

- **Notes**: onset detection plus the McLeod pitch method, with windows that grow until low E is certain.
- **Chords**: never guessed from nothing. The app knows which chord was asked for and works out, from your calibration,
  how likely each string is to be silent. If it can't tell, it says "uncertain".
- **Songs**: a note counts when *new* energy arrives at its pitch, so strings that are still ringing are no mistake.
- **Timing** follows the audio clock, never animation frames.

More: [chart format](docs/CHART_FORMAT.md), [accuracy](docs/ACCURACY.md), [how well tabs are read](docs/TAB_READING.md), [decisions](DECISIONS.md), [plan](PLAN.md).

## Checks

```bash
npm run typecheck
npm test          # unit, accuracy and content tests; about 5 minutes on 4 cores
npm run build
npm run e2e       # the whole app with the simulated guitar; once before: npx playwright install chromium
```

Every built-in piece is played start to finish by the simulated guitar: a perfect performance has to pass, and a flawed one
has to get the right advice.

## Known limits

- **Nothing here was tested on a real guitar, a real room or a real interface.** Simulated guitars are cleaner and more alike.
- A pickup can't show *which* string made a pitch, or *why* a string is dead. The app says what is likely and what to try.
- Which finger you used can't be heard. p-i-m-a is guidance and never scored.
- Targets missed even on simulated guitars: noticing a missing pull-off, hearing slides as slides, and false alarms on clean chords with
  one of the two guitar models. The numbers are in [docs/ACCURACY.md](docs/ACCURACY.md).
- One-fret slides sound like hammer-ons and are marked "uncertain" on purpose.
- Tabs from pictures can have mistakes, most of all in rhythm: many sheets don't show any. Handwriting, natural harmonics,
  D.S./Coda jumps and tempo changes are not, or only partly, supported. The app lists what it left out.
- Ordinary notes: pitches are read well, but check the rhythm of pages with three voices. Grace notes are left out. How well each kind
  of sheet is read is in [docs/TAB_READING.md](docs/TAB_READING.md).
- Lining up a recording was tested on generated recordings only. Songs with free time, long quiet parts or another arrangement
  than the tab will need your ear.
- The stage needs a graphics card. Without one, or when it is too slow, it hides itself; the tab stays.
- The band, the singer and the amps are generated. They were balanced by measurement and never compared with real gear.

## Licences and credits

FretCoach contains no GPL or AGPL code. It uses React, Vite, Vitest, tsx, three.js (MIT), idb (ISC), Barlow (OFL-1.1),
alphaTab (MPL-2.0, unmodified), pdf.js (Apache-2.0), TypeScript and Playwright (Apache-2.0). The people on stage are adapted
from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT, see `public/people/LICENSE.txt`).

Built-in music is original or in the public domain, in the app's own arrangements; each chart names its source. The hit chord loops contain
the order of the chords only, no tune, words or recording. Names of amps, pedals, guitars, songs and artists belong to
their owners, who have nothing to do with this project.
