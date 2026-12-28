import numpy as np
import pytest

from ishara_ml.scenes import grouped_split, random_split, scene_ids


def test_bursts_of_one_place_become_one_scene():
    rng = np.random.default_rng(0)
    places = rng.normal(size=(3, 40))
    order = [0, 0, 0, 1, 1, 1, 2, 2, 0, 0, 1, 1]
    label = np.array([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1])
    f = np.stack([places[p] + rng.normal(scale=0.05, size=40) for p in order])
    got = scene_ids(f, label, 0.2)
    for a in range(12):
        for b in range(12):
            assert (got[a] == got[b]) == (order[a] == order[b])


def make(n_scenes=60, letters=32):
    rng = np.random.default_rng(1)
    scene = np.repeat(np.arange(n_scenes), letters * 2)
    label = np.tile(np.repeat(np.arange(letters), 2), n_scenes)
    keep = rng.random(len(scene)) < 0.7
    return scene[keep], label[keep]


def test_no_scene_is_shared_between_parts():
    scene, label = make()
    s = grouped_split(scene, label, 0)
    sets = [set(scene[s[k]]) for k in ("train", "val", "test")]
    assert not (sets[0] & sets[1] or sets[0] & sets[2] or sets[1] & sets[2])
    assert sum(len(v) for v in s.values()) == len(scene)
    assert 0.6 < len(s["train"]) / len(scene) < 0.8
    assert all(len(np.unique(label[v])) == 32 for v in s.values())


def test_same_seed_same_split():
    scene, label = make()
    a, b = grouped_split(scene, label, 3), grouped_split(scene, label, 3)
    assert all((a[k] == b[k]).all() for k in a)


def test_missing_letter_is_refused():
    with pytest.raises(ValueError):
        grouped_split(np.array([0, 0, 1, 1, 2, 2]), np.array([0, 1, 0, 0, 1, 1]), 0)


def test_random_split_covers_everything_once():
    s = random_split(100, 0)
    assert sorted(np.concatenate(list(s.values()))) == list(range(100))


def test_the_largest_scene_is_for_training():
    sizes = [300, 150, 120] + [15] * 40
    scene = np.repeat(np.arange(len(sizes)), sizes)
    label = np.concatenate([np.arange(n) % 3 for n in sizes])
    split = grouped_split(scene, label, 0)
    assert set(np.flatnonzero(scene == 0)) <= set(split["train"])
    assert 0.6 < len(split["train"]) / len(scene) < 0.8
