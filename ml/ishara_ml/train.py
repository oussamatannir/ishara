"""Train one network and score it. Photos without a detected hand are skipped in training, and count as wrong in scores."""

import copy
import math
import time

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score
from sklearn.neighbors import KNeighborsClassifier

from .models import MODELS

EPOCHS = {"points": 80, "photo": 25, "joint": 25}
RATE = {"points": 2e-3, "photo": 6e-4, "joint": 6e-4}


def score(prob: np.ndarray, label: np.ndarray, found: np.ndarray) -> dict:
    """Accuracy and macro F1 over all photos. A photo without a hand gets the impossible answer -1."""
    guess = np.where(found, prob.argmax(1), -1)
    top3 = (np.argsort(-prob, 1)[:, :3] == label[:, None]).any(1) & found
    return {
        "photos": int(len(label)),
        "hand_found": round(float(found.mean()), 4),
        "accuracy": round(float((guess == label).mean()), 4),
        "accuracy_when_found": round(float((guess == label)[found].mean()), 4) if found.any() else 0.0,
        "top3": round(float(top3.mean()), 4),
        "macro_f1": round(float(f1_score(label, guess, labels=np.unique(label), average="macro", zero_division=0)), 4),
    }


def vary_points(p, mirror=0.0):
    """Small random turns, stretches and shakes, as real hands and cameras have.

    `mirror` is the share of hands that is also flipped. The hand finder mixes up left and right when it sees a hand from
    the side, and a flipped hand is what the network then gets.
    """
    b, dev = len(p), p.device
    a = torch.randn(b, 3, device=dev) * torch.tensor([0.20, 0.20, 0.22], device=dev)
    c, s = a.cos(), a.sin()
    o, z = torch.ones(b, device=dev), torch.zeros(b, device=dev)
    rx = torch.stack([o, z, z, z, c[:, 0], -s[:, 0], z, s[:, 0], c[:, 0]], 1).view(b, 3, 3)
    ry = torch.stack([c[:, 1], z, s[:, 1], z, o, z, -s[:, 1], z, c[:, 1]], 1).view(b, 3, 3)
    rz = torch.stack([c[:, 2], -s[:, 2], z, s[:, 2], c[:, 2], z, z, z, o], 1).view(b, 3, 3)
    p = p @ (rx @ ry @ rz)
    if mirror:
        p = torch.where((torch.rand(b, 1, 1, device=dev) < mirror) & (torch.arange(3, device=dev) == 0), -p, p)
    return p * (1 + torch.randn(b, 1, 3, device=dev) * 0.06) + torch.randn_like(p) * 0.02


def vary_crops(x):
    """Random framing, light and a hidden patch."""
    b, dev = len(x), x.device
    a, s = torch.randn(b, device=dev) * 0.2, 1 + torch.randn(b, device=dev) * 0.12
    t = torch.randn(b, 2, device=dev) * 0.08
    m = torch.stack([torch.stack([a.cos() * s, -a.sin() * s, t[:, 0]], 1), torch.stack([a.sin() * s, a.cos() * s, t[:, 1]], 1)], 1)
    x = F.grid_sample(x, F.affine_grid(m, x.shape, align_corners=False), padding_mode="border", align_corners=False)
    x = x * (1 + torch.randn(b, 3, 1, 1, device=dev) * 0.12) * (1 + torch.randn(b, 1, 1, 1, device=dev) * 0.25)
    mean = x.mean((1, 2, 3), keepdim=True)
    x = ((x - mean) * (1 + torch.randn(b, 1, 1, 1, device=dev) * 0.25) + mean).clamp(0, 1)
    h = x.shape[-1]
    size, cx, cy = h // 4, int(torch.randint(0, h, (1,))), int(torch.randint(0, h, (1,)))
    hide = torch.rand(b, device=dev) < 0.3
    x[hide, :, cy : cy + size, cx : cx + size] = 0.5
    return x


def _crops(crops, idx, dev):
    return torch.from_numpy(crops[idx]).to(dev).permute(0, 3, 1, 2).float() / 255


@torch.no_grad()
def predict(net, points, crops, idx, dev, batch=256) -> np.ndarray:
    net.eval()
    out = []
    for i in range(0, len(idx), batch):
        k = idx[i : i + batch]
        c = _crops(crops, k, dev) if crops is not None else None
        out.append(net(torch.from_numpy(points[k]).to(dev), c).softmax(1).cpu().numpy())
    return np.concatenate(out)


def fit(kind, data, split, seed, epochs=None, vary=True, pretrained=True, log=print, watch=None, mirror=0.0, **shape):
    """Train `kind` and return the network that did best on validation, with its scores.

    `watch(epoch, net, scores)` is called before training and after every epoch. It must not change anything.
    """
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    points, label, found = data["points"], data["label"], data["found"]
    crops = None if kind == "points" else data["crops"]
    train = split["train"][found[split["train"]]]
    epochs, batch = epochs or EPOCHS[kind], 128
    net = MODELS[kind](pretrained=pretrained, **shape).to(dev)
    opt = torch.optim.AdamW(net.parameters(), lr=RATE[kind], weight_decay=0.05)
    steps = epochs * math.ceil(len(train) / batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, RATE[kind], total_steps=steps, pct_start=0.1)
    best, state, t0 = -1.0, None, time.time()
    if watch:
        watch(0, net, None)
    for e in range(epochs):
        net.train()
        order = rng.permutation(train)
        for i in range(0, len(order), batch):
            k = order[i : i + batch]
            p = torch.from_numpy(points[k]).to(dev)
            c = None if crops is None else _crops(crops, k, dev)
            if vary:
                p, c = vary_points(p, mirror), None if c is None else vary_crops(c)
            loss = F.cross_entropy(net(p, c), torch.from_numpy(label[k]).to(dev), label_smoothing=0.1)
            opt.zero_grad(set_to_none=True)
            loss.backward()
            nn_clip = torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            if torch.isfinite(nn_clip):
                opt.step()
            sched.step()
        v = split["val"]
        s = score(predict(net, points, crops, v, dev), label[v], found[v])
        if s["macro_f1"] > best:
            best, state = s["macro_f1"], copy.deepcopy(net.state_dict())
        if watch:
            watch(e + 1, net, s)
        if e % 5 == 4 or e == epochs - 1:
            log(f"  {kind} seed {seed} epoch {e + 1}/{epochs} loss {loss.item():.3f} val {s['accuracy']:.3f} best f1 {best:.3f}")
    net.load_state_dict(state)
    result = {part: score(predict(net, points, crops, split[part], dev), label[split[part]], found[split[part]]) for part in ("val", "test") if part in split}
    result["seconds"] = round(time.time() - t0)
    return net, result


def baselines(data, split) -> dict:
    """Simple methods on the same hand points. A network has to beat these to be worth its size."""
    x, y, found = data["points"].reshape(len(data["label"]), -1), data["label"], data["found"]
    train = split["train"][found[split["train"]]]
    out = {}
    for name, m in {
        "nearest neighbour": KNeighborsClassifier(5, weights="distance"),
        "logistic regression": LogisticRegression(max_iter=2000, C=1.0),
    }.items():
        m.fit(x[train], y[train])
        out[name] = (m, {p: score(m.predict_proba(x[split[p]]), y[split[p]], found[split[p]]) for p in ("val", "test")})
    return out
