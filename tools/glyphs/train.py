"""
Trains the small networks behind the picture reader and writes their weights to src/tabs/image.
  python tools/glyphs/train.py <folder with .ttf files> [print|mono|both] [scenes] [epochs]
  python tools/glyphs/train.py <folder with .otf music fonts> notes [scenes] [epochs] [weights to start from]
Needs torch, numpy, pillow. Fonts: see tools/glyphs/README.md. Only the trained weights go into the app.
"""
import base64, json, os, random, sys, time
from multiprocessing import Pool
import numpy as np
import torch
from torch import nn
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import notes as N
import scenes as S

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'tabs', 'image')


def job(a):
    kind, seed, pool, count = a
    rng = random.Random(seed)
    X, Y = [], []
    for _ in range(count):
        x, y = {'print': S.print_windows, 'mono': S.mono_windows, 'notes': N.windows}[kind](rng, pool)
        X += x
        Y += y
    return np.array(X, np.uint8), np.array(Y, np.int64)


def make(kind, pool, scenes, seed):
    per = 20
    with Pool(4) as p:
        got = p.map(job, [(kind, seed + i, pool, per) for i in range(max(1, scenes // per))])
    got = [g for g in got if len(g[1])]
    return np.concatenate([g[0] for g in got]), np.concatenate([g[1] for g in got])


class Net(nn.Module):
    def __init__(self, h, w, classes, ch, hidden, around=0):
        super().__init__()
        self.around = around
        a, b, c = ch
        self.conv = nn.ModuleList([nn.Conv2d(1, a, 3, padding=1), nn.Conv2d(a, b, 3, padding=1), nn.Conv2d(b, c, 3, padding=0 if around else 1)])
        self.norm = nn.ModuleList([nn.BatchNorm2d(n) for n in ch])
        self.flat = c * (h // 8) * (w // 8)
        self.fc1 = nn.Linear(self.flat, hidden)
        self.fc2 = nn.Linear(hidden, classes)
        self.drop = nn.Dropout(.2)

    def forward(self, x):
        for k, (conv, norm) in enumerate(zip(self.conv, self.norm)):
            if k == 2 and self.around:      # what is left of the margin: one cell on every side, just what this layer needs
                x = x[:, :, 1:-1, 1:-1]
            x = torch.max_pool2d(torch.relu(norm(conv(x))), 2)
        return self.fc2(self.drop(torch.relu(self.fc1(x.flatten(1)))))


    def start_from(self, data, sample):
        """Continues from weights that are already in the app."""
        def back(l):
            q = np.frombuffer(base64.b64decode(l['data']), np.int8).astype(np.float32).reshape(l['shape'][0], -1) * np.array(l['scale'], np.float32)[:, None]
            return torch.from_numpy(q.reshape(l['shape'])), torch.tensor(l['bias'])
        with torch.no_grad():
            for m, l in zip([*self.conv, self.fc1, self.fc2], data['layers']):
                W, B = back(l)
                m.weight.copy_(W)
                m.bias.copy_(B)
            x = sample
            for k, (conv, norm) in enumerate(zip(self.conv, self.norm)):
                if k == 2 and self.around:
                    x = x[:, :, 1:-1, 1:-1]
                x = conv(x)
                mean, var = x.mean((0, 2, 3)), x.var((0, 2, 3)) + 1e-4
                norm.running_mean.copy_(mean)
                norm.running_var.copy_(var)
                norm.weight.copy_(torch.sqrt(var + norm.eps))
                norm.bias.copy_(mean)
                x = torch.max_pool2d(torch.relu(x), 2)


SIZES = {'print': ((12, 24, 32), 64), 'mono': ((16, 32, 40), 112), 'notes': ((16, 32, 48), 96)}


def train(kind, folder, scenes, epochs, start=None):
    if kind == 'notes':
        pool, held, classes, nothing = N.fonts(folder, False), N.fonts(folder, True), N.CLASSES, 0
    else:
        a, b = S.fonts(folder, False)
        ha, hb = S.fonts(folder, True)
        pool, held = (a, ha) if kind == 'print' else (b, hb)
        classes = S.PRINT_CLASSES if kind == 'print' else S.MONO_CLASSES
        nothing = len(classes) - 1 if kind == 'print' else 0
    t = time.time()
    X, Y = make(kind, pool, scenes, 1000)
    VX, VY = make(kind, held, 400, 9_000_000)
    print(kind, len(pool), 'cuts,', len(held), 'held out;', X.shape, VX.shape, f'{time.time() - t:.0f}s', flush=True)
    around = N.CTX if kind == 'notes' else 0
    h, w = X.shape[1] - 2 * around, X.shape[2] - 2 * around
    net = Net(h, w, len(classes), *SIZES[kind], around)
    if start:
        with open(start) as f:
            net.start_from(json.load(f), torch.from_numpy(X[:4096]).float()[:, None] / 255)
    opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-3)
    batch = 512
    steps = epochs * (len(X) // batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3 if start else 6e-3, total_steps=steps + 1)
    tx, ty = torch.from_numpy(X), torch.from_numpy(Y)
    vx, vy = torch.from_numpy(VX), torch.from_numpy(VY)
    for e in range(epochs):
        net.train()
        order = torch.randperm(len(tx))
        total = 0.
        for i in range(0, len(order) - batch + 1, batch):
            j = order[i:i + batch]
            loss = nn.functional.cross_entropy(net(tx[j].float()[:, None] / 255), ty[j], label_smoothing=.03)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            total += loss.item()
        net.eval()
        with torch.no_grad():
            p = torch.cat([net(vx[i:i + 4096].float()[:, None] / 255).argmax(1) for i in range(0, len(vx), 4096)])
        good = (p == vy).float()
        seen = vy != nothing
        print(f'  {e + 1}/{epochs} loss {total / max(1, len(order) // batch):.4f}  held-out fonts: all {good.mean() * 100:.2f} %, symbols {good[seen].mean() * 100:.2f} %, rest {good[~seen].mean() * 100:.2f} %  {time.time() - t:.0f}s', flush=True)
    wrong = {}
    for q, r in zip(p.tolist(), vy.tolist()):
        if q != r:
            wrong[(classes[r], classes[q])] = wrong.get((classes[r], classes[q]), 0) + 1
    print('  most confused:', sorted(wrong.items(), key=lambda x: -x[1])[:14], flush=True)
    return {**export(net, h, w, classes), **({'around': around} if around else {})}


def export(net, h, w, classes):
    """Batch norm folded into the convolutions, then 8-bit numbers with one scale per output channel."""
    layers = []
    for conv, norm in zip(net.conv, net.norm):
        s = norm.weight / torch.sqrt(norm.running_var + norm.eps)
        layers.append((conv.weight * s[:, None, None, None], conv.bias * s + norm.bias - norm.running_mean * s))
    for fc in (net.fc1, net.fc2):
        layers.append((fc.weight, fc.bias))
    out = []
    for W, B in layers:
        W, B = W.detach().numpy(), B.detach().numpy()
        flat = W.reshape(W.shape[0], -1)
        scale = np.maximum(1e-8, np.abs(flat).max(1)) / 127
        q = np.round(flat / scale[:, None]).astype(np.int8)
        out.append({'shape': list(W.shape), 'scale': [float(f'{v:.5g}') for v in scale], 'bias': [float(f'{v:.5g}') for v in B], 'data': base64.b64encode(q.tobytes()).decode()})
    return {'h': h, 'w': w, 'classes': classes, 'layers': out}


if __name__ == '__main__':
    folder, which = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'both'
    scenes, epochs = int(sys.argv[3]) if len(sys.argv) > 3 else 6000, int(sys.argv[4]) if len(sys.argv) > 4 else 8
    torch.manual_seed(1)
    for kind in ('print', 'mono', 'notes'):
        if which == kind or (which == 'both' and kind != 'notes'):
            data = train(kind, folder, scenes, epochs, sys.argv[5] if len(sys.argv) > 5 else None)
            with open(os.path.join(OUT, f'{kind}.json'), 'w') as f:
                json.dump(data, f, separators=(',', ':'))
            print('  wrote', kind, os.path.getsize(os.path.join(OUT, f'{kind}.json')) // 1024, 'KB', flush=True)
