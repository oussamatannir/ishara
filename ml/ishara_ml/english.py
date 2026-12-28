"""The English (American) sign alphabet: the same points network, trained on other people's hands.

J and Z are drawn in the air, so a single picture cannot hold them. They are left out: 24 letters.
Each photo set has its own job, fixed before anything was scored:
  ASL Now + Cabana -> training, Rasband -> picking the best epoch, SignAlphaSet -> the one final test.
"""

import hashlib
import json
import random
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np

from .points import normalise

LETTERS = list("ABCDEFGHIKLMNOPQRSTUVWXY")
# ASL Now stores points as fractions of a webcam picture whose shape it does not say. At 3:2 its hands have the most
# equal bone lengths. The same check gives the true shape for the Arabic hands, where it is known.
ASLNOW_SHAPE = (3.0, 2.0)


def letter_of(name: str) -> int | None:
    """Label number from the folder a photo is in, for example `Train/B/B_12.jpg`. The hidden files macOS adds are not photos."""
    parts = name.replace("\\", "/").split("/")
    if parts[-1].startswith("._") or "__MACOSX" in parts:
        return None
    folder = parts[-2].strip().upper() if len(parts) > 1 else ""
    return LETTERS.index(folder) if folder in LETTERS else None


def read_photos(archive: Path, each: int | None = None, seed=0, keep=lambda name: True) -> list:
    """(bytes, label) for up to `each` photos per letter, picked at random but always the same ones. Exact copies are dropped."""
    by_letter, seen = defaultdict(list), set()
    with zipfile.ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            label = letter_of(name)
            if label is not None and name.lower().endswith((".jpg", ".jpeg", ".png", ".webp")) and keep(name):
                by_letter[label].append(name)
        rng, items = random.Random(seed), []
        for label, names in sorted(by_letter.items()):
            pick = sorted(rng.sample(names, min(each, len(names)))) if each else names
            for raw in map(z.read, pick):
                mark = hashlib.sha256(raw).digest()
                if mark not in seen:
                    seen.add(mark)
                    items.append((raw, label))
    return items


def read_aslnow(folder: Path) -> dict[str, np.ndarray]:
    """Hand points only, as recorded. The set does not say which hand it was. Training flips half of all hands, so it does not matter."""
    points, label = [], []
    for f in sorted(Path(folder).glob("*/*.json")):
        k = letter_of(f.as_posix())
        marks = json.loads(f.read_text())
        if k is None or len(marks) != 21:
            continue
        w, h = ASLNOW_SHAPE
        points.append(normalise(np.array([[m["x"] * w, m["y"] * h, m["z"] * w] for m in marks], np.float32), False))
        label.append(k)
    return {"points": np.stack(points), "label": np.array(label, np.int64), "found": np.ones(len(label), bool)}


def flipped(d: dict) -> dict[str, np.ndarray]:
    """The same hands as seen in a mirror."""
    return {**d, "points": d["points"] * np.array([-1, 1, 1], np.float32)}


def join(parts: list[dict]) -> dict[str, np.ndarray]:
    return {k: np.concatenate([p[k] for p in parts]) for k in ("points", "label", "found")}
