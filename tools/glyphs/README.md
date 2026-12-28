# Training the number reader

Two small networks read the numbers in tab pictures: `print` for engraved sheets, `mono` for screenshots of typed tabs. Their
weights are in `src/tabs/image/print.json` and `mono.json`. The app only contains the weights, no fonts.

```bash
python tools/glyphs/train.py <folder with .ttf files> [print|mono|both] [scenes] [epochs]
```

Needs Python with torch, numpy and pillow. `scenes.py` draws small pieces of tab with random fonts, sizes, line positions, blur,
noise and neighbours, and `train.py` learns from those. No picture of a real sheet is used for training.

Use fonts whose licence allows it. The weights here were trained with 81 free fonts (77 Open Font Licence, 3 Apache-2.0, 1 Ubuntu Font Licence). After training,
measure with `tools/tabsheets/make.ts` and `score.ts` and run `npx vitest run tests/tabs-image.test.ts`.
