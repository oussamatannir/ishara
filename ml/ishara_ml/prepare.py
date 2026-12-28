"""Read the two photo sets and turn every photo into 21 hand points, a hand crop and a scene description.

Hand points come from MediaPipe's ready-made hand finder. Nothing here is trained by us.
"""

import hashlib
import io
import multiprocessing as mp
import os
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from .labels import LABELS
from .points import normalise

HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
CROP = 128
MAX_SIDE = 640

# AASL folder name (lower case, letters only) -> our label. Checked by eye before any score is computed.
# Careful: ArSL21L calls the two finger sign (Teh) "ta" and the Tah sign "taa".
AASL_TO_LABEL = {
    "ain": "ain", "al": "al", "alef": "aleff", "beh": "bb", "dad": "dhad", "dal": "dal", "feh": "fa",
    "ghain": "ghain", "hah": "haa", "heh": "ha", "jeem": "jeem", "kaf": "kaaf", "khah": "khaa", "laa": "la",
    "lam": "laam", "meem": "meem", "noon": "nun", "qaf": "gaaf", "reh": "ra", "sad": "saad", "seen": "seen",
    "sheen": "sheen", "tah": "taa", "teh": "ta", "tehmarbuta": "toot", "thal": "thal", "theh": "thaa",
    "waw": "waw", "yeh": "yaa", "zah": "dha", "zain": "zay",
}


def hand_model(folder: Path) -> Path:
    path = Path(folder) / "hand_landmarker.task"
    if not path.exists():
        urllib.request.urlretrieve(HAND_MODEL, path)
    return path


def open_photo(raw: bytes) -> np.ndarray:
    """RGB, turned upright using the camera's note, and no larger than needed."""
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    im.thumbnail((MAX_SIDE, MAX_SIDE))
    return np.asarray(im)


def crop_hand(photo: np.ndarray, xy: np.ndarray, left: bool) -> np.ndarray:
    """A square around the hand, with a margin. Left hands are mirrored, like the points."""
    lo, hi = xy.min(0), xy.max(0)
    half = max(float((hi - lo).max()) * 0.65, 4.0)
    cx, cy = (lo + hi) / 2
    box = (cx - half, cy - half, cx + half, cy + half)
    im = Image.fromarray(photo).transform((CROP, CROP), Image.Transform.EXTENT, box, Image.Resampling.BILINEAR)
    return np.asarray(ImageOps.mirror(im) if left else im)


def scene_picture(photo: np.ndarray, xy: np.ndarray | None) -> np.ndarray:
    """A small colour picture of the photo with the hand greyed out. It describes the place and the clothes."""
    p = photo.copy()
    if xy is not None:
        lo, hi = xy.min(0), xy.max(0)
        m = (hi - lo).max() * 0.15
        x0, y0 = np.maximum(lo - m, 0).astype(int)
        x1, y1 = np.maximum(hi + m, 0).astype(int)
        p[y0:y1, x0:x1] = 128
    return np.asarray(Image.fromarray(p).resize((96, 96), Image.Resampling.BILINEAR))


def read_hand(finder, photo: np.ndarray):
    """Pixel positions [21,3] and whether it is a left hand, or None."""
    import mediapipe as mpipe

    r = finder.detect(mpipe.Image(image_format=mpipe.ImageFormat.SRGB, data=np.ascontiguousarray(photo)))
    if not r.hand_landmarks:
        return None
    k = int(np.argmax([h[0].score for h in r.handedness]))
    h, w = photo.shape[:2]
    xyz = np.array([[p.x * w, p.y * h, p.z * w] for p in r.hand_landmarks[k]], np.float32)
    return xyz, r.handedness[k][0].category_name == "Left"


def make_finder(model: str):
    from mediapipe.tasks import python as tasks
    from mediapipe.tasks.python import vision

    return vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=tasks.BaseOptions(model_asset_path=str(model)),
            num_hands=2,
            min_hand_detection_confidence=0.3,
        )
    )


def _shard(args):
    items, model = args
    finder, out = make_finder(model), []
    for raw, label in items:
        try:
            photo = open_photo(raw() if callable(raw) else raw)
        except OSError:
            continue
        hand = read_hand(finder, photo)
        xyz, left = hand if hand else (np.zeros((21, 3), np.float32), False)
        out.append((
            normalise(xyz, left), label, hand is not None, left,
            crop_hand(photo, xyz[:, :2], left) if hand else np.zeros((CROP, CROP, 3), np.uint8),
            scene_picture(photo, xyz[:, :2] if hand else None),
            xyz / max(photo.shape[:2]),
        ))
    return out


def run(items: list, model: Path) -> dict[str, np.ndarray]:
    """`items` is a list of (bytes, label number). Order is kept: neighbouring photos matter for scenes."""
    size = 64
    jobs = [(items[i : i + size], str(model)) for i in range(0, len(items), size)]
    rows, workers = [], os.cpu_count() or 1
    if workers == 1 or len(jobs) == 1:
        for j in jobs:
            rows += _shard(j)
    else:
        with mp.get_context("spawn").Pool(workers) as pool:
            for n, part in enumerate(pool.imap(_shard, jobs), 1):
                rows += part
                if n % 40 == 0:
                    print(f"  {len(rows)}/{len(items)} photos", flush=True)
    points, label, found, left, crops, scenes, raw = zip(*rows)
    return {
        "points": np.stack(points), "label": np.array(label, np.int64), "found": np.array(found),
        "left": np.array(left), "crops": np.stack(crops), "scenes": np.stack(scenes),
        "raw": np.stack(raw).astype(np.float32),
    }


def read_arsl21l(files: list[Path]) -> list:
    import pyarrow.parquet as pq

    items = []
    for f in files:
        for batch in pq.ParquetFile(f).iter_batches(batch_size=256):
            items += [(r["image"]["bytes"], int(r["label"])) for r in batch.to_pylist()]
    return items


def aasl_label(name: str) -> int | None:
    """Label number for a file path such as `RGB ArSL dataset/Teh_Marbuta/Teh_Marbuta_3.jpg`."""
    parts = name.replace("\\", "/").split("/")
    if len(parts) < 2 or not parts[-1].lower().endswith((".jpg", ".jpeg", ".png")):
        return None
    folder = "".join(c for c in parts[-2].lower() if c.isalpha())
    return LABELS.index(AASL_TO_LABEL[folder]) if folder in AASL_TO_LABEL else None


def read_aasl(archive: Path, seen: set[str] | None = None) -> list:
    """Photos shrunk while reading, so 5 GB of originals fit in memory. Exact copies are dropped."""
    items, seen = [], seen if seen is not None else set()
    with zipfile.ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            label = aasl_label(name)
            if label is None:
                continue
            raw = z.read(name)
            mark = hashlib.sha256(raw).hexdigest()
            if mark in seen:
                continue
            seen.add(mark)
            buffer = io.BytesIO()
            Image.fromarray(open_photo(raw)).save(buffer, "JPEG", quality=95)
            items.append((buffer.getvalue(), label))
    return items
