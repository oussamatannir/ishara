import numpy as np
import torch

from ishara_ml.train import fit
from ishara_ml.watch import Watch


def test_watching_does_not_change_the_training():
    rng = np.random.default_rng(0)
    label = np.repeat(np.arange(4), 30)
    points = (rng.normal(size=(4, 21, 3))[label] + rng.normal(size=(120, 21, 3)) * 0.1).astype(np.float32)
    data = {"points": points, "label": label, "found": np.ones(120, bool)}
    order = rng.permutation(120)
    split = {"train": order[:80], "val": order[80:]}
    w = Watch(data, split["val"], each=5)
    quiet = lambda *_: None
    a, _ = fit("points", data, split, 0, epochs=2, log=quiet, watch=w, signs=4)
    b, _ = fit("points", data, split, 0, epochs=2, log=quiet, signs=4)
    assert all(torch.equal(x, y) for x, y in zip(a.state_dict().values(), b.state_dict().values()))
    m = w.maps()
    assert m["epochs"] == [0, 1, 2] and len(m["accuracy"]) == 2
    assert all(len(x) == 2 * len(m["labels"]) and max(map(abs, x)) <= 500 for x in m["maps"])
