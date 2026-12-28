"""
Trains the two small networks behind the picture reader and writes src/tabs/image/weights.ts.
  python tools/glyphs/train.py <folder with .ttf files> [print|mono|both] [scenes] [epochs]
Needs torch, numpy, pillow. Fonts: see tools/glyphs/README.md. Only the trained weights go into the app.
"""
import base64, json, os, random, sys, time
from multiprocessing import Pool
import numpy as np
import torch
from torch import nn
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scenes as S

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'tabs', 'image')


def job(a):
    kind, seed, pool, count = a
    rng = random.Random(seed)
    X, Y = [], []
    for _ in range(count):
        x, y = (S.print_windows if kind == 'print' else S.mono_windows)(rng, pool)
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
    def __init__(self, h, w, classes, ch, hidden):
        super().__init__()
        a, b, c = ch
        self.conv = nn.ModuleList([nn.Conv2d(1, a, 3, padding=1), nn.Conv2d(a, b, 3, padding=1), nn.Conv2d(b, c, 3, padding=1)])
        self.norm = nn.ModuleList([nn.BatchNorm2d(n) for n in ch])
        self.flat = c * (h // 8) * (w // 8)
        self.fc1 = nn.Linear(self.flat, hidden)
        self.fc2 = nn.Linear(hidden, classes)
        self.drop = nn.Dropout(.2)

    def forward(self, x):
        for conv, norm in zip(self.conv, self.norm):
            x = torch.max_pool2d(torch.relu(norm(conv(x))), 2)
        return self.fc2(self.drop(torch.relu(self.fc1(x.flatten(1)))))


def train(kind, folder, scenes, epochs):
    a, b = S.fonts(folder, False)
    ha, hb = S.fonts(folder, True)
    pool, held = (a, ha) if kind == 'print' else (b, hb)
    classes = S.PRINT_CLASSES if kind == 'print' else S.MONO_CLASSES
    t = time.time()
    X, Y = make(kind, pool, scenes, 1000)
    VX, VY = make(kind, held, 400, 9_000_000)
    print(kind, len(pool), 'cuts,', len(held), 'held out;', X.shape, VX.shape, f'{time.time() - t:.0f}s', flush=True)
    h, w = X.shape[1:]
    net = Net(h, w, len(classes), (12, 24, 32) if kind == 'print' else (16, 32, 40), 64 if kind == 'print' else 112)
    opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-3)
    batch = 512
    steps = epochs * (len(X) // batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 6e-3, total_steps=steps + 1)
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
        seen = vy != (len(classes) - 1 if kind == 'print' else 0)
        print(f'  {e + 1}/{epochs} loss {total / max(1, len(order) // batch):.4f}  held-out fonts: all {good.mean() * 100:.2f} %, symbols {good[seen].mean() * 100:.2f} %, rest {good[~seen].mean() * 100:.2f} %  {time.time() - t:.0f}s', flush=True)
    wrong = {}
    for q, r in zip(p.tolist(), vy.tolist()):
        if q != r:
            wrong[(classes[r], classes[q])] = wrong.get((classes[r], classes[q]), 0) + 1
    print('  most confused:', sorted(wrong.items(), key=lambda x: -x[1])[:14], flush=True)
    return export(net, h, w, classes)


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
    for kind in ('print', 'mono'):
        if which in (kind, 'both'):
            data = train(kind, folder, scenes, epochs)
            with open(os.path.join(OUT, f'{kind}.json'), 'w') as f:
                json.dump(data, f, separators=(',', ':'))
            print('  wrote', kind, os.path.getsize(os.path.join(OUT, f'{kind}.json')) // 1024, 'KB', flush=True)
