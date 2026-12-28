"""Draws random scraps of tablature and cuts labelled windows out of them. All pictures are made here, none are copied."""
import glob, io, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

GAP = 16          # distance between lines after the reader has scaled a staff
WIN = 24          # window the digit reader looks at
CELL = 12         # width of one typed character after scaling
MW, MH = 24, 28   # window the typed-text reader looks at
SS = 3            # drawn this much larger, then shrunk

PRINT_CLASSES = list('0123456789') + ['x', '(', ')', '']
MONO_CLASSES = [chr(c) for c in range(32, 127)]

# Never trained on, only tested on. LilyPond's and MuseScore's own number fonts are unknown to the reader as well.
HELD_PRINT = {'work-sans', 'pt-serif', 'karla', 'asap', 'tinos', 'architects-daughter'}
HELD_MONO = {'ubuntu-mono', 'courier-prime', 'roboto-mono', 'fira-mono', 'noto-sans-mono'}
HAND = {'patrick-hand', 'caveat', 'indie-flower', 'architects-daughter', 'kalam', 'gloria-hallelujah', 'shadows-into-light', 'handlee', 'coming-soon',
        'permanent-marker', 'reenie-beanie', 'gochi-hand', 'neucha', 'schoolbell', 'itim', 'balsamiq-sans'}
MONO = {'courier-prime', 'cousine', 'fira-mono', 'fira-code', 'source-code-pro', 'inconsolata', 'ubuntu-mono', 'roboto-mono', 'ibm-plex-mono', 'jetbrains-mono',
        'space-mono', 'pt-mono', 'overpass-mono', 'oxygen-mono', 'noto-sans-mono', 'anonymous-pro', 'share-tech-mono', 'dm-mono', 'red-hat-mono',
        'nanum-gothic-coding', 'cutive-mono', 'b612-mono', 'azeret-mono', 'martian-mono', 'sometype-mono'}
SYSTEM_PRINT = ['LiberationSans-Regular', 'LiberationSans-Bold', 'LiberationSans-Italic', 'LiberationSerif-Regular', 'LiberationSerif-Bold', 'LiberationSerif-Italic',
                'DejaVuSans', 'DejaVuSans-Bold', 'DejaVuSerif', 'DejaVuSerif-Bold', 'FreeSans', 'FreeSansBold', 'Carlito-Regular', 'Carlito-Bold', 'Caladea-Regular', 'Caladea-Bold', 'Loma', 'Loma-Bold']
SYSTEM_MONO = ['LiberationMono-Regular', 'LiberationMono-Bold', 'DejaVuSansMono', 'DejaVuSansMono-Bold', 'FreeMono', 'FreeMonoBold']


def fonts(folder, held):
    """(print fonts, mono fonts) as file paths; `held` picks the held-out ones instead."""
    a, b = [], []
    for f in sorted(glob.glob(os.path.join(folder, '*.ttf'))):
        name = os.path.basename(f).rsplit('-', 2)[0]
        mono = name in MONO
        out = name in (HELD_MONO if mono else HELD_PRINT)
        if out == held:
            (b if mono else a).append(f)
    if not held:
        def find(names):
            return [f for n in names for f in glob.glob(f'/usr/share/fonts/**/{n}.[to]tf', recursive=True)]
        # These are what most people's tabs are really printed in, so they count more.
        a += find(SYSTEM_PRINT) * 3
        b += find(SYSTEM_MONO) * 3
    return a, b


_cache = {}
def font(path, size):
    size = max(6, int(round(size)))
    k = (path, size)
    if k not in _cache:
        if len(_cache) > 3000:
            _cache.clear()
        _cache[k] = ImageFont.truetype(path, size)
    return _cache[k]


def digit_height(path):
    f = font(path, 100)
    b = f.getbbox('0')
    return (b[3] - b[1]) / 100


def worn(img, factor, rng):
    """Shrinks the clean drawing to the size a scan, screenshot or photo would have, wears it, and scales it back the way the app does."""
    w, h = img.size
    small = img.resize((max(8, int(w * factor)), max(8, int(h * factor))), Image.BOX if rng.random() < .5 else Image.BILINEAR)
    if rng.random() < .45:
        small = small.filter(ImageFilter.GaussianBlur(rng.uniform(.2, .95)))
    a = np.asarray(small, np.float32)
    if rng.random() < .5:
        a = a + np.random.default_rng(rng.getrandbits(32)).normal(0, rng.uniform(1, 16), a.shape)
    if rng.random() < .3:
        gy, gx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
        a = a - rng.uniform(0, 40) * (gx / a.shape[1] if rng.random() < .5 else gy / a.shape[0])
    small = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if rng.random() < .4:
        b = io.BytesIO()
        small.save(b, 'JPEG', quality=rng.randint(35, 92))
        small = Image.open(b).convert('L')
    return small


def ink(img, rng):
    a = 255 - np.asarray(img, np.float32)
    lo = np.percentile(a, 25)
    a = np.clip(a - lo, 0, 255)
    top = np.percentile(a[a > 40], 90) if (a > 40).sum() > 20 else 255
    if top < 225:
        a = a * 235 / max(60, top)
    if rng.random() < .2:
        a = 255 * (np.clip(a, 0, 255) / 255) ** rng.uniform(.6, 1.5)
    return np.clip(a, 0, 255)


def pick_fret(rng):
    r = rng.random()
    return rng.randint(0, 9) if r < .62 else rng.randint(10, 24)


def print_scene(rng, pool):
    g = GAP * SS
    W, H = int(27 * g), int(11 * g)
    img = Image.new('L', (W, H), 255)
    d = ImageDraw.Draw(img)
    path = rng.choice(pool)
    height = rng.uniform(.62, 1.28) if rng.random() < .8 else rng.uniform(.8, 1.05)
    size = height * g / digit_height(path)
    f = font(path, size)
    shade = rng.choice([0, 0, 0, 0, 30, 60, 90])
    line_shade = rng.choice([shade, shade, 0, 60, 110, 150, 170])
    thick = max(1, int(round(rng.uniform(.025, .12) * g)))
    top = 2.6 * g
    ys = [top + k * g for k in range(6)]
    for y in ys:
        d.rectangle([0, y - thick / 2, W, y + thick / 2], fill=line_shade)
    knock = rng.choice(['none', 'tight', 'tight', 'loose'])
    bias = rng.uniform(-.09, .09) * g
    marks = []
    x = rng.uniform(.8, 2) * g
    cols = []
    crowded = rng.random() < .35
    if rng.random() < .3:
        clef = font(rng.choice(pool), rng.uniform(1.3, 2.2) * g)
        for k, c in enumerate('TAB'):
            d.text((x, ys[0] + (k * 1.55 + .9) * g), c, font=clef, fill=shade, anchor='mm')
        x += 2.2 * g
    if rng.random() < .25:
        big = font(rng.choice(pool), rng.uniform(2.2, 3) * g)
        d.text((x, ys[1] + .1 * g), str(rng.choice([2, 3, 4, 6, 12])), font=big, fill=shade, anchor='mm')
        d.text((x, ys[3] + .3 * g), str(rng.choice([4, 8])), font=big, fill=shade, anchor='mm')
        x += 2.4 * g
    while x < W - 1.6 * g:
        n = rng.choice([1, 1, 1, 1, 2, 2, 3, 4, 5, 6])
        lines = sorted(rng.sample(range(6), n))
        col = []
        for k in lines:
            r = rng.random()
            t = 'x' if r < .07 else 'X' if r < .1 else str(pick_fret(rng))
            col.append((k, t, rng.random() < .06))
        width = max(d.textlength(t, font=f) for _, t, _ in col)
        if rng.random() < .13:       # bar line
            t = max(1, int(rng.uniform(.04, .16) * g))
            d.rectangle([x - t / 2, ys[0], x + t / 2, ys[5]], fill=shade)
            if rng.random() < .25:
                d.rectangle([x + .25 * g, ys[0], x + .25 * g + rng.uniform(.05, .4) * g, ys[5]], fill=shade)
            if rng.random() < .2:
                for yy in (ys[1] + .5 * g, ys[3] + .5 * g):
                    d.ellipse([x + .8 * g, yy - .16 * g, x + 1.12 * g, yy + .16 * g], fill=shade)
            x += rng.uniform(1, 1.8) * g
        x += width / 2
        # stems and flags cross the staff in some print styles
        stem = rng.random() < .22
        if stem:
            up = rng.random() < .6
            yy = ys[lines[0]] if up else ys[lines[-1]]
            far = yy - rng.uniform(2, 3.6) * g if up else yy + rng.uniform(2, 3.6) * g
            t = max(1, int(rng.uniform(.04, .1) * g))
            sx = x + rng.choice([0, 0, width / 2, -width / 2])
            d.rectangle([sx - t / 2, min(yy, far), sx + t / 2, max(yy, far)], fill=shade)
            if cols and rng.random() < .5:
                d.polygon([(sx, far), (cols[-1][0], far + rng.uniform(-.5, .5) * g), (cols[-1][0], far + .35 * g), (sx, far + .35 * g)], fill=shade)
        for k, t, br in col:
            y = ys[k] + bias
            s = f'({t})' if br else t
            box = d.textbbox((x, y), s, font=f, anchor='mm')
            digits = d.textbbox((x, y), '0', font=f, anchor='mm')
            shift = y - (digits[1] + digits[3]) / 2       # centre digits on the line, whatever the font's own middle is
            if t in 'xX':
                shift = y - (box[1] + box[3]) / 2
            if knock != 'none':
                p = (.04 if knock == 'tight' else .2) * g
                d.rectangle([box[0] - p, digits[1] + shift - p / 2, box[2] + p, digits[3] + shift + p / 2], fill=255)
            d.text((x, y + shift), s, font=f, fill=shade, anchor='mm')
            left = x - d.textlength(s, font=f) / 2
            for i, c in enumerate(s):
                a = left + d.textlength(s[:i], font=f)
                b = f.getbbox(c)
                marks.append((a + (b[0] + b[2]) / 2, k, c.lower()))
        cols.append((x, lines, width))
        if len(cols) > 1:
            px, pl, pw = cols[-2]
            both = [k for k in lines if k in pl]
            if both and rng.random() < .3:
                k = both[0]
                a, b = px + pw / 2 + .1 * g, x - width / 2 - .1 * g
                kind = rng.choice(['slide', 'slur', 'slur', 'dash', 'letter'])
                if b - a > .3 * g:
                    if kind == 'slide':
                        u = rng.choice([-1, 1]) * rng.uniform(.25, .45) * g
                        d.line([a, ys[k] + u, b, ys[k] - u], fill=shade, width=max(1, int(.07 * g)))
                    elif kind == 'letter':
                        ff = font(path, size * .8)
                        d.text(((a + b) / 2, ys[k] - rng.choice([0, .8, 1]) * g), rng.choice(['h', 'p', 'H', 'P', 's', 'sl.', '/', '\\', 'b', 'r', '~']), font=ff, fill=shade, anchor='mm')
                if kind == 'slur':
                    up = rng.uniform(.6, 1.4) * g
                    d.arc([px, ys[k] - .55 * g - up / 2, x, ys[k] - .55 * g + up / 2], 180, 360, fill=shade, width=max(1, int(.08 * g)))
        if rng.random() < .08:       # bend arrow
            d.arc([x - .3 * g, ys[lines[0]] - 2.4 * g, x + 1.6 * g, ys[lines[0]]], 0, 90, fill=shade, width=max(1, int(.07 * g)))
        x += width / 2 + (rng.uniform(.28, .8) if crowded else rng.uniform(.5, 2.6)) * g
    # words above and below
    for y in (top - 1.6 * g, ys[5] + 1.9 * g):
        if rng.random() < .5:
            ff = font(rng.choice(pool), rng.uniform(.8, 1.3) * g)
            xx = 0
            while xx < W:
                w = rng.choice(['P.M.', 'let ring', 'full', 'Am', 'G', 'C/G', 'E5', '1/2', 'H', 'P', 'sl.', '3', 'love', 'river', 'D', '- - -', '12', '4', 'x4'])
                d.text((xx + g, y), w, font=ff, fill=shade, anchor='mm')
                xx += rng.uniform(2, 6) * g
    # pretend it was found on a sheet with this line distance
    source = float(np.exp(rng.uniform(np.log(6.5), np.log(34))))
    small = worn(img, source / g, rng)
    err = rng.uniform(.96, 1.04)
    k = GAP / source * err
    out = small.resize((int(small.size[0] * k), int(small.size[1] * k)), Image.BOX if k < .7 else Image.BILINEAR)
    a = ink(out, rng)
    s = 1 / SS * err
    return a, [(m[0] * s, m[1], m[2]) for m in marks], [y * s for y in ys]


def cut(a, cx, cy, w, h):
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    out = np.zeros((h, w), np.uint8)
    H, W = a.shape
    xa, xb, ya, yb = max(0, x0), min(W, x0 + w), max(0, y0), min(H, y0 + h)
    if xb > xa and yb > ya:
        out[ya - y0:yb - y0, xa - x0:xb - x0] = a[ya:yb, xa:xb]
    return out


def print_windows(rng, pool):
    a, marks, ys = print_scene(rng, pool)
    X, Y = [], []
    where = {k: [m[0] for m in marks if m[1] == k] for k in range(6)}
    for x, k, c in marks:
        for _ in range(2):
            X.append(cut(a, x + rng.uniform(-1.8, 1.8), ys[k] + rng.uniform(-1.5, 1.5), WIN, WIN))
            Y.append(PRINT_CLASSES.index(c))
    want = max(24, len(marks) * 2)
    tries = 0
    while want and tries < 600:
        tries += 1
        k = rng.randrange(6)
        if where[k] and rng.random() < .55:
            x = rng.choice(where[k]) + rng.choice([-1, 1]) * rng.uniform(4.2, 13)
        else:
            x = rng.uniform(4, a.shape[1] - 4)
        if any(abs(x - m) < 4.2 for m in where[k]):
            continue
        X.append(cut(a, x, ys[k] + rng.uniform(-1.5, 1.5), WIN, WIN))
        Y.append(len(PRINT_CLASSES) - 1)
        want -= 1
    return X, Y


WORDS = ("love you when the river runs down to sea and I will never let go again tonight we stay under stars verse chorus intro solo bridge outro riff tuning standard capo tempo key "
         "hammer on pull off slide bend release vibrato palm mute let ring repeat times guitar tab by song artist Title Artist Tuning Capo Tempo Intro Verse Chorus Bridge Solo Am Bm Cm Dm Em Fm Gm "
         "A B C D E F G A7 B7 C7 D7 E7 G7 Cadd9 Dsus4 F#m C#m Bb Eb Fmaj7 Gsus2 D/F# G/B x2 x4 4/4 3/4 120 bpm 1 2 3 4 & e + a").split()


def mono_line(rng, n):
    r = rng.random()
    if r < .68:
        s = rng.choice(['e', 'B', 'G', 'D', 'A', 'E', 'E', '', 'b', 'g', 'd', 'a', 'C', 'F#', 'Eb']) + rng.choice(['|', '|', '|', ':', '||', '|-', ' |'])
        while len(s) < n:
            q = rng.random()
            if q < .55:
                s += '-' * rng.randint(1, 7)
            elif q < .8:
                s += str(pick_fret(rng))
            elif q < .87:
                s += '|'
            else:
                s += rng.choice(['h', 'p', 'b', 'r', '/', '\\', '~', '~~~', 'x', 'X', 's', 't', 'v', '(', ')', '<12>', '^', '=', '*', ':', '.', 'o', '[7]', '(5)', 'PM', '5h7', '7p5', '7b9', '7b9r7', '5/7', '7\\5'])
    elif r < .8:
        s = ''
        while len(s) < n:
            s += rng.choice(WORDS[60:]) + ' ' * rng.randint(1, 9)
    elif r < .92:
        s = ''
        while len(s) < n:
            s += rng.choice(WORDS) + ' '
    else:
        s = ''.join(rng.choice(MONO_CLASSES) for _ in range(n))
    return s[:n]


def mono_windows(rng, pool):
    path = rng.choice(pool)
    em = 60
    f = font(path, em)
    cw = f.getlength('0')
    if abs(f.getlength('i') - cw) > .5 or abs(f.getlength('W') - cw) > .5:
        return [], []
    k0 = CELL * SS / cw
    f = font(path, em * k0)
    cw = f.getlength('0')
    size = em * k0
    b = f.getbbox('-', anchor='ls')
    dash = (b[1] + b[3]) / 2           # above the baseline, so negative
    lead = rng.uniform(1.0, 1.65) * size
    n, rows = rng.randint(26, 44), rng.randint(5, 8)
    W, H = int((n + 3) * cw), int((rows + 2) * lead)
    img = Image.new('L', (W, H), 255)
    d = ImageDraw.Draw(img)
    text = [mono_line(rng, n) for _ in range(rows)]
    shade = rng.choice([0, 0, 0, 20, 50, 80])
    x0 = 1.5 * cw + rng.uniform(-.5, .5)
    base = [1.6 * lead + i * lead for i in range(rows)]
    for y, s in zip(base, text):
        for i, c in enumerate(s):
            if c != ' ':
                d.text((x0 + i * cw, y), c, font=f, fill=shade, anchor='ls')
    source = float(np.exp(rng.uniform(np.log(5.2), np.log(24))))
    small = worn(img, source / cw, rng)
    err = rng.uniform(.975, 1.025)
    k = CELL / source * err
    out = small.resize((int(small.size[0] * k), int(small.size[1] * k)), Image.BOX if k < .7 else Image.BILINEAR)
    a = ink(out, rng)
    s = CELL / cw * err
    X, Y = [], []
    for y, t in zip(base, text):
        for i, c in enumerate(t):
            if c == ' ' and rng.random() < .8 or c == '-' and rng.random() < .6:
                continue
            X.append(cut(a, (x0 + (i + .5) * cw) * s + rng.uniform(-1.3, 1.3), (y + dash) * s + rng.uniform(-1.3, 1.3), MW, MH))
            Y.append(MONO_CLASSES.index(c))
    return X, Y
