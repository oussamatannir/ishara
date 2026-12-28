"""Write the chosen network for the browser, and one typical hand per letter for the guide."""

import json
from pathlib import Path

import numpy as np
import torch

from .labels import LABELS


def to_weights(net, path: Path) -> list[dict]:
    """Save the points network as plain 32-bit numbers, and return what is where. The website does the arithmetic itself."""
    index, at = [], 0
    with open(path, "wb") as f:
        for name, value in net.state_dict().items():
            raw = value.detach().cpu().numpy().astype("<f4")
            index.append({"name": name, "shape": list(raw.shape), "at": at})
            f.write(raw.tobytes())
            at += raw.size
    return index


@torch.no_grad()
def answers(net, points) -> list[dict]:
    """Real hands with the odds PyTorch gives them. The website's arithmetic is tested against these."""
    net = net.cpu().eval()
    odds = net(torch.from_numpy(points)).softmax(1).numpy()
    return [{"points": np.round(p.reshape(-1), 6).tolist(), "odds": np.round(o, 7).tolist()} for p, o in zip(points, odds)]


def typical_hands(points, label, found, names=LABELS) -> dict[str, list]:
    """For each letter, the real example closest to all others. It becomes the drawn guide hand."""
    out = {}
    for k, name in enumerate(names):
        p = points[(label == k) & found].reshape(-1, 63)
        if len(p):
            d = np.linalg.norm(p - np.median(p, 0), axis=1)
            out[name] = np.round(p[d.argmin()].reshape(21, 3), 4).tolist()
    return out


def write_json(path: Path, value) -> None:
    Path(path).write_text(json.dumps(value, indent=1, ensure_ascii=False), encoding="utf-8")
