import numpy as np
import pytest
import torch

from ishara_ml.models import MODELS
from ishara_ml.train import baselines, fit, score, vary_crops, vary_points


@pytest.fixture(scope="module")
def tiny():
    rng = np.random.default_rng(0)
    label = np.repeat(np.arange(32), 6).astype(np.int64)
    shapes = rng.normal(size=(32, 21, 3))
    points = (shapes[label] + rng.normal(scale=0.03, size=(192, 21, 3))).astype(np.float32)
    colours = rng.integers(40, 215, size=(32, 2, 2, 3))
    crops = np.kron(colours[label], np.ones((1, 32, 32, 1))).astype(np.uint8)
    turn = np.tile(np.arange(6), 32)
    split = {"train": np.flatnonzero(turn < 4), "val": np.flatnonzero(turn == 4), "test": np.flatnonzero(turn == 5)}
    return {"points": points, "crops": crops, "label": label, "found": np.ones(192, bool)}, split


@pytest.mark.parametrize("kind", MODELS)
def test_shapes(kind):
    net = MODELS[kind](pretrained=False).eval()
    assert net(torch.zeros(2, 21, 3), torch.zeros(2, 3, 128, 128)).shape == (2, 32)


def test_points_network_is_small():
    assert sum(p.numel() for p in MODELS["points"]().parameters()) < 1_000_000


def test_a_photo_without_a_hand_counts_as_wrong():
    prob = np.eye(32)[[0, 1, 2, 3]]
    s = score(prob, np.arange(4), np.array([True, True, True, False]))
    assert s["accuracy"] == 0.75 and s["accuracy_when_found"] == 1.0 and s["top3"] == 0.75


def test_variations_keep_shape_and_range():
    assert vary_points(torch.randn(5, 21, 3)).shape == (5, 21, 3)
    x = vary_crops(torch.rand(5, 3, 64, 64))
    assert x.shape == (5, 3, 64, 64) and x.min() >= 0 and x.max() <= 1


def test_points_network_learns_an_easy_task(tiny):
    data, split = tiny
    _, r = fit("points", data, split, 0, epochs=60, log=lambda *_: None)
    assert r["test"]["accuracy"] > 0.9


def test_baselines_run(tiny):
    data, split = tiny
    for _, r in baselines(data, split).values():
        assert r["test"]["accuracy"] > 0.9
