"""Draws random scraps of ordinary notation and cuts labelled windows out of them, for the network that reads notes."""
import glob, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scenes import font, ink, worn

PER = 8           # pixels between two lines in the pictures the network sees
WIN = 24          # its window: three line distances each way
CTX = 8           # more around it, because the app runs the convolutions over a whole staff at once and shares the results
BIG = 40          # pixels between two lines while drawing
WIDE, HIGH, TOP = 46, 23, 9.5   # size of a scrap and where its top line is, in line distances

# b h w: black, half and whole heads, x: crossed, g: grace, o8 o15: the number under or over a clef, ': ' is a repeat dot.
CLASSES = ['', 'b', 'h', 'w', 'x', 'g', '#', 'f', 'n', '.', ':', 'r1', 'r2', 'r4', 'r8', 'r16', 'r32', 'G', 'F', 'C', 'P', 'o8', 'o15',
           't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 'tC', 'tI']
INDEX = {c: i for i, c in enumerate(CLASSES)}
RESTS = {'r1': 0xE4E3, 'r2': 0xE4E4, 'r4': 0xE4E5, 'r8': 0xE4E6, 'r16': 0xE4E7, 'r32': 0xE4E8}
HEADS = {'b': 0xE0A4, 'h': 0xE0A3, 'w': 0xE0A2, 'x': 0xE0A9}
SIGNS = {'#': 0xE262, 'f': 0xE260, 'n': 0xE261}
# Things that are none of the above.
OTHER = [0xE500, 0xE047, 0xE048, 0xE566, 0xE4CE, 0xE650, 0xE220, 0xE100, 0xE610, 0xE612, 0xE614, 0xE4BA, 0xE56C, 0xE883]
SHARPS, FLATS = [0, 3, -1, 2, 5, 1, 4], [4, 1, 5, 2, 6, 3, 7]


def fonts(folder, held):
    """(music fonts, text fonts). Handwritten looks count for less."""
    out = []
    for f in sorted(glob.glob(os.path.join(folder, '*.otf'))):
        name = os.path.basename(f)[:-4]
        if (name in ('gonville', 'leipzig')) == held:
            out += [f] * (1 if name in ('petaluma', 'finalejazz', 'finaleash', 'finalebroadway', 'musejazz') else 3)
    text = [f for n in ('LiberationSerif-Regular', 'LiberationSerif-Bold', 'LiberationSerif-Italic', 'LiberationSans-Regular', 'FreeSerif', 'DejaVuSerif', 'Caladea-Regular', 'Carlito-Regular')
            for f in glob.glob(f'/usr/share/fonts/**/{n}.[to]tf', recursive=True)]
    return [(f, t) for f in out for t in text]


_has = {}
def has(path, code):
    k = (path, code)
    if k not in _has:
        b = font(path, 80).getbbox(chr(code))
        _has[k] = b[2] > b[0]
        if path not in _has:
            from fontTools.ttLib import TTFont
            _has[path] = set(TTFont(path).getBestCmap())
        _has[k] = _has[k] and code in _has[path]
    return _has[k]


class Scrap:
    def __init__(self, rng, pool):
        self.rng = rng
        self.path, self.text = rng.choice(pool)
        self.img = Image.new('L', (WIDE * BIG, HIGH * BIG), 255)
        self.d = ImageDraw.Draw(self.img)
        self.shade = rng.choice([0, 0, 0, 0, 0, 40, 80])
        self.pale = rng.randint(95, 170) if rng.random() < .15 else None      # some programs print a second voice in grey
        self.marks = []       # x, row, class; rows count half line distances down from the top line
        self.void = []        # x0, x1, row0, row1: not used at all
        self.line = max(2, rng.uniform(.06, .16) * BIG)
        self.stem = max(2, rng.uniform(.07, .16) * BIG)
        self.f = font(self.path, 4 * BIG)

    def y(self, row):
        return (TOP + row / 2) * BIG

    def rect(self, x0, y0, x1, y1, shade=None):
        self.d.rectangle([min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)], fill=self.shade if shade is None else shade)

    def staff(self, row=0, lines=5):
        for k in range(lines):
            y = self.y(row + 2 * k)
            self.rect(0, y - self.line / 2, WIDE * BIG, y + self.line / 2)

    def put(self, code, x, row, name=None, f=None):
        """Draws a glyph with its left edge at x; returns its box."""
        f = f or self.f
        b = f.getbbox(chr(code), anchor='ls')
        y = self.y(row)
        self.d.text((x - b[0], y), chr(code), font=f, fill=self.shade, anchor='ls')
        if name:
            self.marks.append((x + (b[2] - b[0]) / 2, row, name))
        return x, y + b[1], x + b[2] - b[0], y + b[3]

    def width(self, code, f=None):
        b = (f or self.f).getbbox(chr(code), anchor='ls')
        return b[2] - b[0]

    def words(self, x, row, text, size):
        f = font(self.text, size * BIG)
        self.d.text((x, self.y(row)), text, font=f, fill=self.shade, anchor='ls')
        return self.d.textlength(text, font=f)

    # -- the things a staff is made of

    def clef(self, x):
        rng = self.rng
        kind = rng.choice(['G', 'G', 'G8', 'G8', 'G8', 'G15', 'F', 'F', 'F8', 'C', 'P', '8G'])
        if kind[0] in 'G8':
            b = self.put(0xE050, x, 6, 'G')
            if kind != 'G':
                name = 'o15' if kind == 'G15' else 'o8'
                self.octave(x + (b[2] - b[0]) / 2, b[1] if kind == '8G' else b[3], -1 if kind == '8G' else 1, name)
        elif kind[0] == 'F':
            b = self.put(0xE062, x, 2, 'F')
            self.void.append((b[2] - .55 * BIG, b[2] + .1 * BIG, 0, 4))
            if kind == 'F8':
                self.octave(x + (b[2] - b[0]) / 2, b[3], 1, 'o8')
        elif kind == 'C':
            b = self.put(0xE05C, x, rng.choice([4, 4, 2]), 'C')
        else:
            b = self.put(0xE069, x, 4, 'P')
        x = b[2] + rng.uniform(.4, 1) * BIG
        if kind != 'P' and rng.random() < .85:
            n = rng.randint(0, 7)
            sharp = rng.random() < .55
            shift = {'G': 0, '8': 0, 'F': 2, 'C': 1}[kind[0]]
            for k in range(n):
                b = self.put(SIGNS['#' if sharp else 'f'], x, (SHARPS if sharp else FLATS)[k] + shift, '#' if sharp else 'f')
                x = b[2] + rng.uniform(-.05, .15) * BIG
            x += rng.uniform(.4, 1) * BIG
        return x

    def octave(self, cx, edge, way, name):
        """The 8 or 15 under a clef, right at its end or a little into it."""
        f = font(self.text if self.rng.random() < .5 else self.path, BIG)
        digits = '8' if name == 'o8' else '15'
        if f.path == self.path:
            digits = ''.join(chr(0xE080 + int(c)) for c in digits)
        size = self.rng.uniform(1.15, 1.7) * BIG
        b = f.getbbox(digits)
        f = font(f.path, BIG * size / max(1, b[3] - b[1]))
        cx += self.rng.uniform(-.25, .3) * BIG
        cy = edge + way * (size / 2 + self.rng.uniform(-.35, .15) * BIG)
        self.d.text((cx, cy), digits, font=f, fill=self.shade, anchor='mm')
        b = self.d.textbbox((cx, cy), digits, font=f, anchor='mm')
        row = ((b[1] + b[3]) / 2 / BIG - TOP) * 2
        self.marks.append(((b[0] + b[2]) / 2, row, name))

    def meter(self, x):
        rng = self.rng
        if rng.random() < .25:
            c = rng.choice(['tC', 'tI'])
            return self.put(0xE08A if c == 'tC' else 0xE08B, x, 4, c)[2]
        over, under = str(rng.choice([2, 3, 4, 4, 5, 6, 7, 9, 12, rng.randint(0, 19)])), str(rng.choice([4, 4, 8, 2, 16]))
        wide = [sum(self.width(0xE080 + int(c)) for c in s) for s in (over, under)]
        for s, row, w in ((over, 2, wide[0]), (under, 6, wide[1])):
            at = x + (max(wide) - w) / 2
            for c in s:
                at = self.put(0xE080 + int(c), at, row, 't' + c)[2]
        return x + max(wide)

    def bar_line(self, x):
        rng = self.rng
        kind = rng.choice(['|', '|', '|', '||', '|:', ':|', '|.'])
        thin, thick = max(2, rng.uniform(.08, .2) * BIG), rng.uniform(.4, .6) * BIG
        y0, y1 = self.y(0) - self.line / 2, self.y(8) + self.line / 2
        if rng.random() < .3:
            y1 = HIGH * BIG
        parts = {'|': 't', '||': 't t', '|:': 'T t:', ':|': ':t T', '|.': 't T'}[kind]
        for p in parts:
            if p == ':':
                x += .25 * BIG
                r = self.dot()
                for row in (3, 5):
                    self.d.ellipse([x, self.y(row) - r, x + 2 * r, self.y(row) + r], fill=self.shade)
                    self.marks.append((x + r, row, ':'))
                x += 2 * r + .25 * BIG
            elif p == ' ':
                x += rng.uniform(.25, .5) * BIG
            else:
                w = thin if p == 't' else thick
                self.rect(x, y0, x + w, y1)
                x += w
        return x

    def dot(self):
        return self.rng.uniform(.17, .25) * BIG

    def rest(self, x):
        rng = self.rng
        name = rng.choice(['r1', 'r2', 'r4', 'r4', 'r4', 'r8', 'r8', 'r8', 'r16', 'r16', 'r32'])
        row = (2 if name == 'r1' else 4) + (rng.choice([-4, -2, 2, 4]) if rng.random() < .12 else 0)
        if not has(self.path, RESTS[name]):
            return x
        b = self.put(RESTS[name], x, row, name)
        x = b[2]
        if rng.random() < .2:
            x += rng.uniform(.25, .45) * BIG
            r = self.dot()
            self.d.ellipse([x, self.y(3 if row == 4 else row - 1) - r, x + 2 * r, self.y(3 if row == 4 else row - 1) + r], fill=self.shade)
            self.marks.append((x + r, 3 if row == 4 else row - 1, '.'))
            x += 2 * r
        return x

    def rows(self):
        rng = self.rng
        n = rng.choice([1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 5, 6])
        at = int(round(rng.gauss(5, 4))) if n < 4 else rng.randint(4, 14)
        out = [at]
        for _ in range(n - 1):
            out.append(out[-1] - rng.choice([1, 2, 2, 2, 2, 3, 3, 4, 5]))
        return [r for r in out if -11 <= r <= 19]

    def chord(self, x, rows, up, name, small=False, signs=True, dots=None):
        """Heads, their short lines, signs and dots. Returns where the stem goes and the right edge."""
        rng = self.rng
        f = font(self.path, 4 * BIG * .62) if small else self.f
        code = HEADS[name]
        w = self.width(code, f)
        rows = sorted(rows, reverse=True)
        if signs:
            marked = [r for r in rows if rng.random() < (.16 if len(rows) < 3 else .1)]
            lanes = []
            for r in marked:
                sign = rng.choice('##ffn')
                lane = next((i for i, l in enumerate(lanes) if all(abs(r - q) >= 6 for q in l)), len(lanes))
                if lane == len(lanes):
                    lanes.append([])
                lanes[lane].append(r)
                marked[marked.index(r)] = (r, sign, lane)
            if marked:
                x += (len(lanes) * 1.15 + .1) * BIG
            for r, sign, lane in marked:
                self.put(SIGNS[sign], x - (lane + 1) * 1.1 * BIG - rng.uniform(.05, .2) * BIG, r, sign)
        aside = {}
        for i, r in enumerate(rows):
            aside[r] = i > 0 and rows[i - 1] - r == 1 and not aside[rows[i - 1]]
        if not up:
            aside, last = {}, None
            for r in reversed(rows):
                aside[r] = last is not None and r - last == 1 and not aside[last]
                last = r
        for r in rows:
            at = x + (w - self.stem if up else -(w - self.stem)) * aside[r]
            self.put(code, at, r, 'g' if small else name, f)
        ext = rng.uniform(.2, .45) * BIG
        for r in range(-2, min(rows) - 1, -2):
            self.rect(x - ext, self.y(r) - self.line / 2, x + w + ext, self.y(r) + self.line / 2)
        for r in range(10, max(rows) + 1, 2):
            self.rect(x - ext, self.y(r) - self.line / 2, x + w + ext, self.y(r) + self.line / 2)
        right = x + w + (w if up and any(aside.values()) else 0)
        if (rng.random() < .16 if dots is None else dots) and not small:
            for k in range(1 if rng.random() < .95 else 2):
                r0 = self.dot()
                at = right + rng.uniform(.22, .5) * BIG
                for r in {r if r % 2 else r - 1 for r in rows}:
                    self.d.ellipse([at, self.y(r) - r0, at + 2 * r0, self.y(r) + r0], fill=self.shade)
                    self.marks.append((at + r0, r, '.'))
                right = at + 2 * r0
        for r in (min(rows), max(rows)):        # small signs over and under the head: not dots
            if rng.random() < .07 and not small:
                code = rng.choice([0xE4A2, 0xE4A2, 0xE4A0, 0xE4A4, 0xE4C0])
                if has(self.path, code):
                    way = -1 if r == min(rows) else 1
                    b = self.f.getbbox(chr(code), anchor='ls')
                    self.put(code, x + w / 2 - (b[2] - b[0]) / 2, r + way * rng.choice([2, 2, 3]))
        return (x + w - self.stem / 2 if up else x + self.stem / 2), right

    def note(self, x):
        """One note or chord with its stem and flags."""
        rng = self.rng
        name = rng.choice('bbbbbbbbbhhhwwx')
        rows = self.rows()
        up = rng.random() < (.8 if sum(rows) / len(rows) > 4 else .2)
        if rng.random() < .08:
            sx, right = self.chord(x, rows[:1], True, 'b', small=True, signs=False)
            self.rect(sx - self.stem / 2, self.y(rows[0]), sx + self.stem / 2, self.y(rows[0] - 4.5))
            if rng.random() < .6:
                self.d.line([sx - .7 * BIG, self.y(rows[0] - 2), sx + .7 * BIG, self.y(rows[0] - 4)], fill=self.shade, width=int(self.stem))
            x = right + rng.uniform(.3, .8) * BIG
        sx, right = self.chord(x, rows, up, name)
        if name != 'w':
            edge = min(rows) if up else max(rows)
            far = max(rows) if up else min(rows)
            tip = self.y(edge) + (-1 if up else 1) * rng.uniform(3, 4.2) * BIG
            self.rect(sx - self.stem / 2, self.y(far), sx + self.stem / 2, tip)
            if name in 'bx' and rng.random() < .35:
                flags = rng.choice([1, 1, 2, 3])
                code = 0xE240 + 2 * (flags - 1) + (0 if up else 1)
                if has(self.path, code):
                    self.d.text((sx - self.stem / 2, tip), chr(code), font=self.f, fill=self.shade, anchor='ls')
                    right += (.8 * BIG if up else 0)
        return right

    def group(self, x):
        """Notes under a beam."""
        rng = self.rng
        n = rng.randint(2, 6)
        step = rng.uniform(1.7, 3.4) * BIG
        first = self.rows()
        chords = [first if rng.random() < .5 else [r + rng.randint(-3, 3) for r in first] for _ in range(n)] if rng.random() < .6 else [self.rows()[:2] for _ in range(n)]
        chords = [[r for r in sorted(set(c)) if -10 <= r <= 18] or [4] for c in chords]
        up = rng.random() < .55
        name = 'x' if rng.random() < .08 else 'b'
        stems = []
        for c in chords:
            sx, right = self.chord(x, c, up, name, signs=rng.random() < .3, dots=rng.random() < .1)
            stems.append((sx, c))
            x = max(x + step, right + .35 * BIG)
        slope = rng.uniform(-.12, .12)
        way = -1 if up else 1
        x0 = stems[0][0]
        base = min(self.y(min(c)) - slope * (sx - x0) for sx, c in stems) if up else max(self.y(max(c)) - slope * (sx - x0) for sx, c in stems)
        base += way * rng.uniform(2.4, 3.6) * BIG
        thick = rng.uniform(.4, .6) * BIG
        apart = thick + rng.uniform(.2, .35) * BIG
        levels = [rng.choice([1, 1, 2, 2, 3]) for _ in stems] if rng.random() < .5 else [rng.choice([1, 2])] * n
        for (sx, c), _ in zip(stems, levels):
            self.rect(sx - self.stem / 2, self.y(max(c) if up else min(c)), sx + self.stem / 2, base + slope * (sx - x0))
        for i in range(n):
            for k in range(3):
                if levels[i] <= k:
                    continue
                if i + 1 < n and levels[i + 1] > k:
                    a, b = stems[i][0], stems[i + 1][0]
                elif i > 0 and levels[i - 1] > k:
                    continue
                else:
                    a = stems[i][0]
                    b = a + (1.1 if i == 0 else -1.1) * BIG
                ya, yb = (base + slope * (q - x0) - way * k * apart for q in (a, b))
                self.d.polygon([(a, ya), (b, yb), (b, yb - way * thick), (a, ya - way * thick)], fill=self.shade)
        if rng.random() < .15:
            self.words((x0 + stems[-1][0]) / 2, ((base / BIG - TOP) * 2) + way * 1 + (1 if up else 2), '3', rng.uniform(1.2, 1.8))
        return max(x - step + 1.3 * BIG, right)

    def arc(self, x0, x1, row, way):
        h = self.rng.uniform(.5, 1.6) * BIG * way
        y = self.y(row)
        pts = []
        for t in np.linspace(0, 1, 24):
            pts.append((x0 + (x1 - x0) * t, y + h * 4 * t * (1 - t) * .8))
        for t in np.linspace(1, 0, 24):
            pts.append((x0 + (x1 - x0) * t, y + (h - way * .22 * BIG) * 4 * t * (1 - t) * .8))
        self.d.polygon(pts, fill=self.shade)
        self.d.line(pts[:24], fill=self.shade, width=max(2, int(self.line * .8)))

    def draw(self):
        rng = self.rng
        self.staff()
        x = rng.uniform(.3, 2) * BIG
        self.rect(0, self.y(0), self.stem, self.y(8)) if rng.random() < .3 else None
        if rng.random() < .6:
            x = self.clef(x)
            if rng.random() < .5:
                x = self.meter(x)
            x += rng.uniform(.5, 1.5) * BIG
        xs = []
        dense = rng.random() < .4
        while x < (WIDE - 8) * BIG:
            r = rng.random()
            xs.append(x)
            own = self.shade
            if self.pale is not None and rng.random() < .5:
                self.shade = self.pale
            if r < .33:
                x = self.group(x)
            elif r < .68:
                x = self.note(x)
            elif r < .87:
                x = self.rest(x)
            elif r < .97:
                x = self.bar_line(x)
            elif r < .985:
                x = self.meter(x)
            else:
                code = rng.choice(OTHER)
                if has(self.path, code):
                    x = self.put(code, x, rng.choice([2, 4, 4, 6, -2, 8]))[2]
            self.shade = own
            x += (rng.uniform(.35, .9) if dense else rng.uniform(.5, 2.4)) * BIG
        for a, b in zip(xs, xs[1:]):
            if rng.random() < .22:
                self.arc(a + .7 * BIG, b + .5 * BIG, rng.uniform(-6, 14), rng.choice([-1, 1]))
        if rng.random() < .5:       # words of a song
            at = rng.uniform(0, 3) * BIG
            row = rng.uniform(12, 17)
            size = rng.uniform(1.3, 2)
            while at < WIDE * BIG:
                at += self.words(at, row, rng.choice(['you', 'die', 'smi - le', 'I\'d', 'ov-er', 'the', 'oooh', 'lo', '-', '____', 'world', 'go,', 'night', 'was end']), size) + rng.uniform(.4, 3) * BIG
        if rng.random() < .3:
            for a in xs[::rng.randint(1, 3)]:
                self.words(a, rng.uniform(-9, -4), rng.choice(['Am', 'C', 'G/B', 'F#m7', 'Dsus4', 'E7', 'Bb', '13', '3', 'mf', '1.', 'Pre-Chorus', 'let ring', 'a', 'p', 'i', '0', '4', '2']), rng.uniform(1.2, 2.2))
        if rng.random() < .2:
            for a in xs[::4]:
                if has(self.path, 0xE52D):
                    self.put(rng.choice([0xE52D, 0xE520, 0xE522]), a, rng.uniform(12, 15))
        if rng.random() < .3:       # the next staff, or beams that hang down from the one above
            if rng.random() < .5:
                self.staff(rng.choice([-1, 1]) * rng.randint(15, 19))
            else:
                a = rng.uniform(0, 20) * BIG
                y = self.y(rng.choice([-9, -11, 17, 19]))
                self.rect(a, y, a + rng.uniform(3, 14) * BIG, y + .5 * BIG)


def windows(rng, pool):
    s = Scrap(rng, pool)
    s.draw()
    # As small as pages come, in pixels between two lines.
    gap = rng.choice([rng.uniform(5, 8), rng.uniform(6.5, 12), rng.uniform(10, 24)])
    small = worn(s.img, gap / BIG, rng)
    img = small.resize((WIDE * PER, HIGH * PER), Image.BILINEAR if gap < PER * 1.5 else Image.BOX)
    a = ink(img, rng)
    page = np.pad(a, WIN, mode='constant')
    X, Y = [], []

    def cut(cx, row, name):
        x = int(round(cx / BIG * PER - WIN / 2)) + WIN - CTX
        y = int(round((TOP + row / 2) * PER - WIN / 2)) + WIN - CTX
        full = WIN + 2 * CTX
        if not (0 <= x <= page.shape[1] - full and 0 <= y <= page.shape[0] - full):
            return
        w = page[y:y + full, x:x + full]
        if name == '' and w[16:24, 16:24].max() < 60:
            return
        X.append(np.clip(w, 0, 255).astype(np.uint8))
        Y.append(INDEX[name])

    marks = [m for m in s.marks if m[0] < WIDE * BIG]
    at = np.array([(m[0] / BIG, m[1]) for m in marks]) if marks else np.zeros((0, 2))

    def free(cx, row):
        x = cx / BIG
        if any(a <= cx <= b and r0 - .6 <= row <= r1 + .6 for a, b, r0, r1 in s.void):
            return False
        return not len(at) or not ((np.abs(at[:, 0] - x) < .45) & (np.abs(at[:, 1] - row) < .7)).any()

    for x, row, name in marks:
        for _ in range(2 if name in ('b', '', '.') else 3):
            cut(x + rng.uniform(-.2, .2) * BIG, row + rng.uniform(-.2, .2), name)
        for dx, dr in ((0, 1), (0, -1), (.6, 0), (-.6, 0), (rng.uniform(-1.2, 1.2), rng.randint(-3, 3))):
            r = round(row) + dr
            if rng.random() < .55 and free(x + dx * BIG, r):
                cut(x + dx * BIG, r + rng.uniform(-.15, .15), '')
    for _ in range(40):
        x, r = rng.uniform(0, WIDE) * BIG, rng.randint(-14, 22)
        if free(x, r):
            cut(x, r + rng.uniform(-.15, .15), '')
    return X, Y


if __name__ == '__main__':
    import sys
    pool = fonts(sys.argv[1], False)
    rng = random.Random(int(sys.argv[3]) if len(sys.argv) > 3 else 1)
    out = Image.new('L', (WIDE * 16, HIGH * 16 * 4), 255)
    for k in range(4):
        s = Scrap(rng, pool)
        s.draw()
        out.paste(s.img.resize((WIDE * 16, HIGH * 16), Image.BOX), (0, k * HIGH * 16))
    out.save(sys.argv[2])
