# Training the readers of numbers and notes

Three small networks: `print` reads the numbers of engraved tabs, `mono` those in screenshots of typed tabs, and `notes` the
symbols of ordinary notation. Their weights are in `src/tabs/image/` (`print.json`, `mono.json`, `notes.json`). The app only
contains the weights, no fonts.

```bash
python tools/glyphs/train.py <folder with .ttf files> [print|mono|both] [scenes] [epochs]
python tools/glyphs/train.py <folder with music fonts, .otf> notes 3600 5
```

Needs Python with torch, numpy, pillow and fonttools. `scenes.py` draws small pieces of tab with random fonts, sizes, line
positions, blur, noise and neighbours; `notes.py` does the same with scraps of ordinary notation. `train.py` learns from those.
No picture of a real sheet is used for training.

Use fonts whose licence allows it. The weights here were trained with 81 free fonts (77 Open Font Licence, 3 Apache-2.0, 1 Ubuntu Font Licence). After training,
measure with `tools/tabsheets/make.ts` and `score.ts` and run `npx vitest run tests/tabs-image.test.ts`.

The network for notes was trained with ten music fonts under the Open Font Licence, from the `@vexflow-fonts` packages: Bravura, Finale
Maestro, Finale Ash, Finale Broadway, Finale Jazz, Gootville, Leland, MuseJazz, Petaluma and Sebastian. Gonville and Leipzig were
left out to see how it does with fonts it has never seen. Measure with `tools/tabsheets/notes.ts` and run
`npx vitest run tests/notes-image.test.ts`.
