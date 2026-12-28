# FretCoach chart format, version 1

A chart is one JSON file: a piece of music as exact places on the neck. The app's own lessons, riffs and songs use it
(`src/charts/*.json`), and imported Guitar Pro and MusicXML files are converted to it. The types and the validator
are in [`src/engine/chart.ts`](../src/engine/chart.ts).

- **Times and lengths are in quarter notes ("beats")**, counted from the start of the bar. An eighth note is `0.5`.
- **Strings are numbered as in tab**: 1 = high e, 6 = low E. Standard tuning unless `tuning` says otherwise.
- The file can be edited by hand. One bar per line keeps changes easy to read.

## A complete example

```json
{
  "format": "fretcoach-chart",
  "version": 1,
  "id": "example",
  "title": "Two bars",
  "path": "riffs",
  "kind": "riff",
  "level": 2,
  "composer": "You",
  "rights": "Original",
  "bpm": 100,
  "meter": [4, 4],
  "backing": { "style": "rock", "bass": true, "drums": true },
  "bars": [
    { "section": "Riff", "chord": "E5", "notes": [
      { "at": 0, "len": 0.5, "string": 6, "fret": 0, "palmMute": true, "pick": "down" },
      { "at": 0.5, "len": 0.5, "string": 6, "fret": 0, "palmMute": true, "pick": "up" },
      { "at": 1, "len": 1, "string": 5, "fret": 2 },
      { "at": 1, "len": 1, "string": 6, "fret": 0 },
      { "at": 2, "len": 0.5, "string": 4, "fret": 2 },
      { "at": 2.5, "len": 1.5, "string": 4, "fret": 4, "hammerOn": true }
    ] },
    { "chord": "A5", "notes": [
      { "at": 0, "len": 2, "string": 3, "fret": 7, "bend": 2 },
      { "at": 2, "len": 2, "string": 3, "fret": 7, "vibrato": true }
    ] }
  ]
}
```

## The file

| Field | Needed | Meaning |
| --- | --- | --- |
| `format`, `version` | yes | Always `"fretcoach-chart"` and `1` |
| `id`, `title` | yes | `id` must be unique; progress is saved under it |
| `path` | yes | `foundations`, `fingerstyle` or `riffs` |
| `kind` | yes | `lesson`, `song` or `riff` |
| `level` | yes | 1 (first weeks) to 5 |
| `composer`, `rights` | yes | Who wrote it, and why it may be here |
| `source`, `about` | no | Where the tune comes from; one line for the player |
| `bpm` | yes | Quarter notes per minute at 100 % speed, 20 to 320 |
| `meter` | yes | `[4, 4]`, `[6, 8]`, ... |
| `tuning` | no | Six open strings as MIDI notes, from string 1 to string 6. Drop D is `[64, 59, 55, 50, 45, 38]` |
| `capo` | no | Fret of the capo, 0 to 12. Frets of the notes are counted from it |
| `backing` | no | `style`: `none`, `click`, `folk`, `waltz`, `rock`, `blues`, `metal`, `funk`, `punk`, `pop`, `march`, or with today's pop sounds `synthwave`, `dance`, `tropical`, `disco`, `ballad`, `indie`, `trap`; switch `bass` and `drums` on or off |
| `bars` | yes | At least one |

## A bar

| Field | Meaning |
| --- | --- |
| `notes` | The notes. An empty list is a silent bar |
| `meter` | Only where it differs from the chart's, such as a pickup bar |
| `chord` | Harmony for the backing band and the chord diagram: `Am`, `E5`, `G7` |
| `section` | Title shown from here on: `Verse`, `Chorus` |
| `lyric` | Words over this bar. Only for words that are free to use |
| `sung` | What the singer sings, for songs with a tune of their own: `{ "at", "len", "midi" }`, `midi` from 36 to 96. The band plays it, the player doesn't |

## A note

| Field | Meaning |
| --- | --- |
| `at`, `len` | Start and length in beats. Both must fit in the bar |
| `string`, `fret` | 1 to 6, and 0 to 24 |
| `voice` | `bass` or `melody`. Fingerstyle pieces are scored per voice |
| `finger` | `p`, `i`, `m`, `a`. Shown as guidance, never scored: audio can't show which finger you used |
| `pick` | `down` or `up`. Shown, never scored |
| `palmMute` | Side of the hand on the strings at the bridge |
| `dead` | The percussive x. No pitch, so no other technique goes with it |
| `hammerOn`, `pullOff`, `slide` | How this note is reached from the note just before it **on the same string** |
| `bend` | Target in semitones above the fretted note: `1`, `2`, `0.5` |
| `vibrato` | Shake the note |
| `letRing` | Keeps sounding past `len` until its string is used again (8 beats at most) |

Notes may overlap as long as they are on different strings; each keeps its own length.

## What the validator checks

Two kinds of problem. **Broken** charts are refused:

- notes (played or sung) that start or end outside their bar, strings or frets that don't exist, tunings no guitar can have;
- two notes on one string at once, or a note that starts while its string is still busy;
- a hammer-on, pull-off or slide without a fitting note right before it;
- techniques that contradict each other, a bent open string, one picking finger on two strings at once.

**Too hard for a hand**: built-in pieces must have none of these. Imported songs keep them and the app tells you.

- a stretch over 112 mm at once (frets 1 to 4 are 97 mm, 1 to 5 are 126 mm on a 648 mm scale);
- more than four fingers, counting a flat first finger as one;
- jumps along the neck faster than 2.6 m/s, or more than 14 picked notes per second.

## With a recording

A chart never contains audio. When someone lines it up with their own recording, the app stores a map from quarter notes to seconds
next to the file in the browser (`TrackMap` in [`src/engine/track/fit.ts`](../src/engine/track/fit.ts)) and runs the chart on
that clock instead of one steady tempo.

## Writing built-in pieces

Typing JSON is slow, so built-in pieces are written in a shorthand in `content/*.ts`, explained at the top of
[`content/lang.ts`](../content/lang.ts). `npm run charts` validates them and writes the JSON.
