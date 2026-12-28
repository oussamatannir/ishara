import json
import zipfile

import numpy as np

from ishara_ml import english as E


def test_letters_leave_out_the_two_that_move():
    assert len(E.LETTERS) == 24 and "J" not in E.LETTERS and "Z" not in E.LETTERS


def test_letter_comes_from_the_folder():
    assert E.letter_of("Set/Train/b/x_1.jpg") == 1
    assert E.letter_of("Set/J/x.jpg") is None
    assert E.letter_of("x.jpg") is None
    assert E.letter_of("__MACOSX/Set/B/x.jpg") is None and E.letter_of("Set/B/._x.jpg") is None


def test_photos_are_capped_and_repeatable(tmp_path):
    a = tmp_path / "a.zip"
    with zipfile.ZipFile(a, "w") as z:
        for i in range(9):
            z.writestr(f"s/A/{i}.jpg", bytes([i]))
        z.writestr("s/A/copy.jpg", bytes([3]))
        z.writestr("s/Z/0.jpg", b"z")
        z.writestr("s/A/note.txt", b"n")
    one = E.read_photos(a, 4)
    assert 3 <= len(one) <= 4 and one == E.read_photos(a, 4) and {k for _, k in one} == {0}
    assert len(E.read_photos(a)) == 9


def test_aslnow_hands_are_read_at_the_right_shape(tmp_path):
    (tmp_path / "C").mkdir()
    marks = [{"x": 0.5 + j * 0.01, "y": 0.8 - j * 0.02, "z": 0.0} for j in range(21)]
    (tmp_path / "C" / "x.json").write_text(json.dumps(marks))
    d = E.read_aslnow(tmp_path)
    assert d["label"].tolist() == [2] and d["found"].tolist() == [True]
    x, y, _ = d["points"][0][9]
    np.testing.assert_allclose([np.hypot(x, y), y / x], [1, -0.02 * 2 / (0.01 * 3)], atol=1e-5)
    np.testing.assert_allclose(E.flipped(d)["points"][0][9], [-x, y, 0], atol=1e-6)


def test_mirror_flips_only_the_side_and_only_a_share_of_the_hands():
    import torch

    from ishara_ml.train import vary_points

    torch.manual_seed(0)
    p = torch.zeros(4000, 21, 3)
    p[:, :, 0], p[:, :, 1] = 3.0, -3.0
    out = vary_points(p, mirror=0.3)
    flipped = (out[:, :, 0].mean(1) < 0).float().mean().item()
    assert 0.27 < flipped < 0.33 and (out[:, :, 1].mean(1) < 0).float().mean() > 0.99
    assert (vary_points(p)[:, :, 0].mean(1) > 0).float().mean() > 0.99
