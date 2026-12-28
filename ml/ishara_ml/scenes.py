"""Group photos that show the same person in the same place, and split by group.

ArSL21L has no person labels. Its photos come in bursts, so a random split would put near copies of a
training photo in the test set. We describe each photo without its hand and cluster those descriptions.
"""

import numpy as np
from sklearn.cluster import AgglomerativeClustering


def scene_ids(features: np.ndarray, labels: np.ndarray, threshold: float) -> np.ndarray:
    """One scene number per photo. Neighbouring photos form bursts; similar bursts are then merged."""
    f = features / np.maximum(np.linalg.norm(features, axis=1, keepdims=True), 1e-9)
    burst = np.zeros(len(f), dtype=int)
    for i in range(1, len(f)):
        same = labels[i] == labels[i - 1] and 1 - float(f[i] @ f[i - 1]) < threshold
        burst[i] = burst[i - 1] + (0 if same else 1)
    centres = np.stack([f[burst == b].mean(0) for b in range(burst[-1] + 1)])
    if len(centres) == 1:
        return np.zeros(len(f), dtype=int)
    merged = AgglomerativeClustering(
        n_clusters=None, distance_threshold=threshold, metric="cosine", linkage="average"
    ).fit_predict(centres)
    return merged[burst]


def grouped_split(scene: np.ndarray, label: np.ndarray, seed: int, parts=(0.70, 0.15, 0.15)) -> dict[str, np.ndarray]:
    """Give whole scenes to train, val or test, keeping letters balanced. Same seed, same split."""
    rng = np.random.default_rng(seed)
    n_labels = int(label.max()) + 1
    scenes = np.unique(scene)
    counts = np.stack([np.bincount(label[scene == s], minlength=n_labels) for s in scenes])
    order = np.lexsort((rng.random(len(scenes)), -counts.sum(1)))
    target = np.outer(parts, counts.sum(0)).astype(float)
    have = np.zeros_like(target)
    owner = np.zeros(len(scenes), dtype=int)
    for i in order:
        need = ((target - have) / np.maximum(target, 1)) @ (counts[i] / counts[i].sum())
        owner[i] = int(np.argmax(need.round(6)))  # rounded, so a tie goes to train and never to rounding noise
        have[owner[i]] += counts[i]
    where = dict(zip(scenes, owner))
    part = np.array([where[s] for s in scene])
    split = {name: np.flatnonzero(part == k) for k, name in enumerate(("train", "val", "test"))}
    for name, idx in split.items():
        missing = set(range(n_labels)) - set(label[idx].tolist())
        if missing:
            raise ValueError(f"{name} has no photo of labels {sorted(missing)}")
    return split


def random_split(n: int, seed: int, parts=(0.70, 0.15, 0.15)) -> dict[str, np.ndarray]:
    """The careless split, kept only to measure how much it flatters the score."""
    order = np.random.default_rng(seed).permutation(n)
    a, b = int(n * parts[0]), int(n * (parts[0] + parts[1]))
    return {"train": np.sort(order[:a]), "val": np.sort(order[a:b]), "test": np.sort(order[b:])}
