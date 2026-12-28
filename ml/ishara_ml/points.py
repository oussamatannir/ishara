"""Turn 21 hand points into a form that does not depend on place, size or which hand is used."""

import numpy as np

WRIST, MIDDLE_KNUCKLE = 0, 9


def normalise(xyz: np.ndarray, left: bool) -> np.ndarray:
    """Wrist at the origin, palm length 1, left hands mirrored. Rotation is kept: direction carries meaning."""
    p = np.asarray(xyz, dtype=np.float32).reshape(21, 3).copy()
    p -= p[WRIST]
    if left:
        p[:, 0] *= -1
    size = float(np.linalg.norm(p[MIDDLE_KNUCKLE]))
    if size < 1e-6:
        return np.zeros_like(p)
    return p / size
