import json
from pathlib import Path

import numpy as np

from ishara_ml.labels import LABELS
from ishara_ml.points import normalise

FIXTURE = Path(__file__).parents[2] / "shared" / "points-fixture.json"


def hand(seed=0):
    return np.random.default_rng(seed).normal(size=(21, 3)).astype(np.float32)


def test_there_are_32_different_letters():
    assert len(LABELS) == len(set(LABELS)) == 32


def test_place_and_size_do_not_matter():
    h = hand()
    np.testing.assert_allclose(normalise(h * 3 + 5, False), normalise(h, False), atol=1e-5)


def test_left_hand_equals_mirrored_right_hand():
    h = hand()
    mirrored = h * np.array([-1, 1, 1], dtype=np.float32)
    np.testing.assert_allclose(normalise(mirrored, True), normalise(h, False), atol=1e-6)


def test_collapsed_hand_gives_zeros():
    out = normalise(np.ones((21, 3)), False)
    assert np.isfinite(out).all() and not out.any()


def test_matches_the_fixture_shared_with_the_browser():
    for case in json.loads(FIXTURE.read_text()):
        np.testing.assert_allclose(normalise(np.array(case["input"]), case["left"]), case["output"], atol=1e-5)
