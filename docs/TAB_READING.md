# How well tabs are read

Guitar Pro and MusicXML files say exactly what to play. Pictures, PDFs and typed text have to be read, and that can go wrong.
Doubtful notes are marked on the review screen, next to the original.

## Tabs with a known answer

Pieces were printed by four unrelated programs (LilyPond, MuseScore, alphaTab in the look of Guitar Pro, and typed text shown as
screenshots) and read back. "Photo" is the same sheet with a simulated camera: turned, bent, uneven light, blur, noise and
compression. All of this is **synthetic**: nobody photographed these sheets.

Seven pieces were used from the start. The other 36, and later 17 pop songs with their sheets, were kept apart and read once with a
frozen version. **That first reading is the fair number.** The mistakes it showed were then fixed, so later readings of the same
sheets are no longer independent.

First reading, percent:

| Sheets | Notes right | Extra notes | Bars with all notes | Bars with all notes and the rhythm |
| --- | --- | --- | --- | --- |
| 36 pieces, Guitar Pro look | 99.4 | 0.0 | 99.2 | 89.5 |
| 36 pieces, LilyPond | 97.7 | 0.1 | 93.7 | 82.3 |
| 36 pieces, MuseScore | 99.0 | 0.6 | 97.9 | 90.3 |
| 36 pieces, typed | 99.6 | 0.3 | 98.9 | 98.9 |
| 17 pop songs, Guitar Pro look | 99.9 | 0.0 | 98.9 | 90.7 |
| 17 pop songs, LilyPond | 97.5 | 0.0 | 96.7 | 91.0 |
| 17 pop songs, MuseScore | 100 | 0.0 | 100 | 97 |
| 17 pop songs, typed | 99.4 | 0.1 | 94.5 | 93.5 |
| 17 pop songs as photos, Guitar Pro look | 98.8 | 0.1 | 95.8 | 84.1 |
| 17 pop songs as photos, LilyPond | 92.2 | 0.2 | 73.8 | 65.3 |
| 17 pop songs as photos, MuseScore | 95.4 | 4.4 | 94.1 | 92.8 |
| 17 pop songs as photos, typed | 85 to 93 | 1 to 2 | 62 to 75 | 60 to 73 |

After fixing what this showed, the same sheets again:

| Sheets | Notes right | Extra notes | Bars with all notes | Bars with all notes and the rhythm |
| --- | --- | --- | --- | --- |
| 17 pop songs, all 229 sheets | 100.0 | 0.0 | 99.9 | 97.3 |
| Every fourth of them as a photo, 58 sheets | 99.9 | 0.0 | 99.3 | 96.9 |

Some answer sheets for MuseScore had mistakes of their own (muted notes that aren't printed). The numbers for clean pop songs use corrected
ones, the others don't.

## Screenshots of a scrolling tab

A player shows one line that starts and ends anywhere, marks the bar being played, and draws a playback line on top. That line was once taken for a
bar line: one bar became two, and everything after it came at the wrong time. `tools/tabsheets/scrolling.ts` makes such screenshots from the sheets
above, light and dark, with playback lines in six colours. **Synthetic**, and most of these sheets show no rhythm at all, so the time comes from the spacing.

51 screenshots of the 17 pop songs, cut at places not used while fixing this (the songs themselves were):

| | Right |
| --- | --- |
| Screenshots with the right number of bars | 50 of 51 |
| Whole bars with all notes | 98.0 % of 296 |
| Whole bars with all notes and the rhythm | 94.3 % |
| Bars cut off at the edge, steps between the visible notes | 94.0 % of 84 |

The app says when it left out a playback line and when a bar is cut off. Two things stay hard here: a line can hide the number under it, and without
stems a swung rhythm looks like a straight one.

## Ordinary notes with a known answer

48 pieces nobody had looked at, printed by the same three programs, for one guitar and as full band scores with three to five parts.
Synthetic as well, clean pictures. The second reading came after fixes.

| Sheets | Reading | Notes right | Extra notes | Bars with all notes | Bars with all notes at the right time |
| --- | --- | --- | --- | --- | --- |
| One guitar, 144 sheets | First | 99.2 | 0.1 | 97.6 | 96.8 |
| | Second | 100.0 | 0.0 | 99.4 | 99.4 |
| Whole band, 101 sheets | First | 93.8 | 5.6 | 91.0 | 90.9 |
| | Second | 100.0 | 0.0 | 99.8 | 99.6 |

Five of the first band results are too low because the answers were an octave off; those answers were corrected before the second reading.

**Real sheets**: guitar music in the public domain from the [Mutopia Project](https://www.mutopiaproject.org), written by eleven composers and typeset by
volunteers. These are the hardest here: two or three voices on one staff, finger numbers, grace notes, very short notes. Each PDF was
compared with the MIDI file next to it. "Time" is how many steps from one note to the next are exactly as long as in the MIDI file.

| Pieces | Reading | Notes that are read and right | Notes in the MIDI that were found | Time |
| --- | --- | --- | --- | --- |
| 26 pieces used for finding mistakes | First | 98.8 | 93.9 | 72.0 |
| | After fixes | 99.4 | 94.3 | 91.7 |
| 25 other pieces, every second one of the rest of the list | First | 98.1 | 96.0 | 86.6 |
| | After fixes | 98.5 | 96.4 | 87.6 |

The MIDI files play grace notes, some repeats and sometimes a second instrument. The app leaves those out on purpose or can't see them, so the
last two columns can't reach 100.

## Samples found online

Looked for on purpose in many kinds, read once. There is no answer sheet for these, so this lists what came out, not a score.
The files are not part of this repository.

| Sample | Kind | Result |
| --- | --- | --- |
| [Classtab](https://classtab.org) and others, 307 files | Typed text | All read; the rhythm of about 8 % of the bars is marked as uncertain |
| 606 Guitar Pro and MusicXML files, among them [alphaTab's](https://github.com/CoderLine/alphaTab) and the [MusicXML example set](https://www.musicxml.com/music-in-musicxml/example-set/) | Score files | 478 give playable tracks. The rest have no notes, drums only, harmonics only, or are damaged |
| [Classical Guitar Corner](https://www.classicalguitarcorner.com/greensleeves-guitar-tab/), Greensleeves | PDF | 17 bars, 128 notes |
| [Music for Music Teachers](https://music-for-music-teachers.com/easiest-guitar-tab-to-play.html), open strings | PDF and picture | PDF: 24 bars, 96 notes. Picture: 18 bars, 74 notes, 17 of them marked |
| [Musicnotes](https://www.musicnotes.com/blog/how-to-read-guitar-tabs), symbols | PDF | 25 bars, 83 notes. No rhythm on the sheet, so it is guessed in 22 bars |
| "West Point", a printed fingerstyle piece | PDF | 17 bars, 258 notes; double drop D and capo 4 recognised |
| [MusicRadar](https://www.musicradar.com/news/how-to-read-guitar-tab), guide | PDF | 1 bar, 13 notes, 2 marked |
| [This Is Classical Guitar](https://www.thisisclassicalguitar.com/greensleeves-cutting-free-pdf-tab/), Greensleeves | PDF, ordinary notes | 66 bars, 674 notes. The first of its two versions was compared by eye: all 33 bars match, after finger numbers stopped being taken for triplets |
| [guitarguitar](https://www.guitarguitar.co.uk/news/141808/), an arpeggio | Photo of handwriting | All 11 notes right |
| guitarguitar, hammer-ons and pull-offs | Photo of handwriting | 13 of 14 notes |
| guitarguitar, slides | Photo of handwriting | 3 of 4 notes. **A 7 was read as 1 and not marked** |
| Guitar Pro window with singer, staff, tab and mixer | Screenshot of a program | 5 bars, 13 notes, 8 marked |
| Musicnotes, a well-known bass line in two versions | Picture | 5 and 12 notes read |
| Musicnotes, slide, hammer-on and pull-off side by side on green cards | Picture | **Only 2 of 8 notes read** |
| [Gear4music](https://www.gear4music.com/blog/how-to-read-guitar-tabs) drawings of a fretboard, chord boxes, pictures with staff notation only | Picture | Not read; the app says why |
| Musicnotes, chart of bends | Picture | Stopped the reader with an error at first. Fixed, with a test; now it says there are no fret numbers it can read |

## What this means

- Prefer Guitar Pro or MusicXML if you have the choice, then PDF or typed text, then a straight, sharp screenshot, then a photo.
- If a sheet shows no rhythm, the reader guesses it from the spacing. Check it on the review screen or with **Hear It**.
- Handwriting sometimes works. It wasn't trained for it.
- With ordinary notes, pitches are right almost always. The rhythm of a busy page with three voices needs a check. Triplets and sextuplets are
  read, other groups such as seven in the time of eight are not; grace notes are left out and counted in a remark; first and second endings are read one after the other.
- Natural harmonics, D.S./Coda jumps and tempo changes inside a piece are not read. Score files list such things under what was left out.
