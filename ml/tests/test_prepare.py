import io

import numpy as np
from PIL import Image

from ishara_ml.export import answers, to_weights, typical_hands
from ishara_ml.labels import LABELS
from ishara_ml.models import MODELS
from ishara_ml.prepare import AASL_TO_LABEL, CROP, aasl_label, crop_hand, open_photo, scene_picture


def test_every_test_folder_maps_to_a_different_letter():
    assert len(AASL_TO_LABEL) == len(set(AASL_TO_LABEL.values())) == 31
    assert set(AASL_TO_LABEL.values()) <= set(LABELS)


def test_folder_names():
    assert aasl_label("RGB ArSL dataset/Teh_Marbuta/Teh_Marbuta_3.jpg") == LABELS.index("toot")
    assert aasl_label("x/Teh/Teh_1.jpg") == LABELS.index("ta") and aasl_label("x/Tah/Tah_1.jpg") == LABELS.index("taa")
    assert aasl_label("x/Unknown/a.jpg") is None and aasl_label("x/Beh/readme.txt") is None


def test_sideways_phone_photo_is_turned_upright():
    im = Image.new("RGB", (40, 20))
    exif = im.getexif()
    exif[274] = 6
    b = io.BytesIO()
    im.save(b, "JPEG", exif=exif)
    assert open_photo(b.getvalue()).shape[:2] == (40, 20)


def test_left_crop_is_the_mirror_of_the_right_crop():
    photo = np.random.default_rng(0).integers(0, 255, (100, 120, 3)).astype(np.uint8)
    xy = np.array([[30.0, 30], [60, 70]])
    a, b = crop_hand(photo, xy, False), crop_hand(photo, xy, True)
    assert a.shape == (CROP, CROP, 3)
    np.testing.assert_array_equal(a[:, ::-1], b)


def test_hand_at_the_edge_does_not_fail():
    photo = np.zeros((50, 50, 3), np.uint8)
    xy = np.array([[-8.0, -5], [12, 60]])
    assert crop_hand(photo, xy, False).shape == (CROP, CROP, 3)
    assert scene_picture(photo, xy).shape == (96, 96, 3)


def test_website_file_holds_every_number_of_the_network(tmp_path):
    net = MODELS["points"]()
    index = to_weights(net, tmp_path / "n.bin")
    numbers = np.fromfile(tmp_path / "n.bin", "<f4")
    assert len(numbers) == sum(v.numel() for v in net.state_dict().values())
    for t in index:
        size = int(np.prod(t["shape"]))
        np.testing.assert_array_equal(numbers[t["at"] : t["at"] + size], net.state_dict()[t["name"]].numpy().ravel())


def test_answers_are_odds():
    a = answers(MODELS["points"](), np.zeros((2, 21, 3), np.float32))
    assert len(a) == 2 and abs(sum(a[0]["odds"]) - 1) < 1e-4


def test_typical_hand_is_a_real_example():
    rng = np.random.default_rng(0)
    p = rng.normal(size=(8, 21, 3)).round(4)
    t = typical_hands(p, np.zeros(8, int), np.ones(8, bool))
    assert list(t) == ["ain"] and any(np.allclose(t["ain"], q) for q in p)
