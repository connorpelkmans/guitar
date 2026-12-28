# How well tabs are read

Guitar Pro and MusicXML files say exactly what to play. Pictures, PDFs and typed text have to be read, and that can go wrong.
Doubtful notes are marked on the review screen, next to the original.

## Sheets with a known answer

The built-in pieces were printed by four unrelated programs (LilyPond, MuseScore, alphaTab in the look of Guitar Pro, and typed text
shown as screenshots) and read back. Seven pieces were used while building the reader. **The numbers below come from the other 36**, which were not.
"Photo" is the same sheet with a simulated camera: turned, bent, uneven light, blur, noise and compression.

<!-- results -->

## Samples found online

Looked for on purpose in many kinds, read once by the finished app. There is no answer sheet for these, so this lists what came out, not a score.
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
| [This Is Classical Guitar](https://www.thisisclassicalguitar.com/greensleeves-cutting-free-pdf-tab/), Greensleeves | PDF | The file has standard notation only; the app says it found no tab |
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
- Natural harmonics, D.S./Coda jumps and tempo changes inside a piece are not read. Score files list such things under what was left out.
