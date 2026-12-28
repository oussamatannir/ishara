"""Write the examples that keep the Python and browser versions of `normalise` identical."""

import json
from pathlib import Path

import numpy as np

from ishara_ml.points import normalise

rng = np.random.default_rng(7)
cases = []
for i in range(4):
    h = np.round(rng.uniform(0, 1, (21, 3)), 5)
    left = bool(i % 2)
    cases.append({"left": left, "input": h.tolist(), "output": np.round(normalise(h, left), 6).tolist()})
out = Path(__file__).parents[1] / "shared" / "points-fixture.json"
out.write_text(json.dumps(cases), encoding="utf-8")
print("wrote", out.name, len(cases))
