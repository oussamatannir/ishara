"""The steps the notebook runs, in order. Each one saves its result, so a step can be repeated alone."""

from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageDraw

from .export import answers, to_weights, typical_hands, write_json
from .labels import LABELS
from .models import MODELS, PhotoEncoder
from .scenes import grouped_split, random_split
from .train import baselines, fit, predict, score

SEEDS = (0, 1, 2)


@torch.no_grad()
def describe_scenes(scenes: np.ndarray) -> np.ndarray:
    """Place and clothes as numbers: ImageNet features plus coarse colours, hand greyed out."""
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    net, out = PhotoEncoder().to(dev).eval(), []
    for i in range(0, len(scenes), 256):
        x = torch.from_numpy(scenes[i : i + 256]).to(dev).permute(0, 3, 1, 2).float() / 255
        deep = torch.nn.functional.normalize(net(x), dim=1)
        colour = torch.nn.functional.adaptive_avg_pool2d(x, 6).flatten(1)
        colour = torch.nn.functional.normalize(colour - colour.mean(1, keepdim=True), dim=1)
        out.append(torch.cat([deep, colour], 1).cpu().numpy())
    return np.concatenate(out)


def sheet(pictures, titles, columns=12, side=96) -> Image.Image:
    """A contact sheet for checking by eye. It is never saved to the repository."""
    rows = -(-len(pictures) // columns)
    s = Image.new("RGB", (columns * (side + 4), rows * (side + 18)), "white")
    d = ImageDraw.Draw(s)
    for i, (p, t) in enumerate(zip(pictures, titles)):
        x, y = i % columns * (side + 4), i // columns * (side + 18)
        s.paste(Image.fromarray(p).resize((side, side)), (x, y + 14))
        d.text((x + 2, y + 1), str(t)[:16], fill="black")
    return s


def spread(runs: list[dict], part: str) -> dict:
    """Mean and standard deviation over seeds."""
    keys = [k for k in runs[0][part] if k != "photos"]
    return {k: {"mean": round(float(np.mean([r[part][k] for r in runs])), 4),
                "sd": round(float(np.std([r[part][k] for r in runs], ddof=1)) if len(runs) > 1 else 0.0, 4)} for k in keys}


def compare(data, scene, out: Path, seeds=SEEDS):
    """Baselines and the three networks on the same scene split. Returns the trained networks."""
    split = grouped_split(scene, data["label"], 0)
    simple = baselines(data, split)
    report = {"photos": {k: int(len(v)) for k, v in split.items()}, "scenes": int(len(np.unique(scene))),
              "seeds": list(seeds), "baselines": {k: r for k, (_, r) in simple.items()}, "networks": {}}
    nets = {}
    for kind in MODELS:
        runs = [fit(kind, data, split, s) for s in seeds]
        nets[kind] = [n for n, _ in runs]
        report["networks"][kind] = {"parameters": sum(p.numel() for p in runs[0][0].parameters()),
                                    "seconds_per_run": runs[0][1]["seconds"],
                                    "val": spread([r for _, r in runs], "val"), "test": spread([r for _, r in runs], "test"),
                                    "runs": [r for _, r in runs]}
        print(kind, report["networks"][kind]["val"]["macro_f1"], flush=True)
        write_json(out / "validation.json", report)
    return split, simple, nets, report


def ablate(data, scene, out: Path, seeds=SEEDS):
    """What helped? Each row changes one thing about the points network."""
    split, careless = grouped_split(scene, data["label"], 0), random_split(len(scene), 0)
    quiet = lambda *_: None
    rows = {
        "as built": [fit("points", data, split, s, log=quiet)[1] for s in seeds],
        "no random variation in training": [fit("points", data, split, s, vary=False, log=quiet)[1] for s in seeds],
        "points not normalised": [fit("points", {**data, "points": data["raw"]}, split, s, log=quiet)[1] for s in seeds],
        "careless random split": [fit("points", data, careless, s, log=quiet)[1] for s in seeds],
    }
    report = {name: spread(r, "test") for name, r in rows.items()}
    write_json(out / "ablation.json", report)
    return report


def final_test(chosen: str, nets, simple, other, out: Path):
    """The one look at the second photo set. Run it only when every choice is made."""
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    y, found, idx = other["label"], other["found"], np.arange(len(other["label"]))
    report = {"chosen_before_this_test": chosen, "baselines": {}, "networks": {}}
    for name, (m, _) in simple.items():
        report["baselines"][name] = score(m.predict_proba(other["points"].reshape(len(y), -1)), y, found)
    for kind, group in nets.items():
        crops = None if kind == "points" else other["crops"]
        odds = [predict(n.to(dev), other["points"], crops, idx, dev) for n in group]
        runs = [{"test": score(o, y, found)} for o in odds]
        report["networks"][kind] = {**spread(runs, "test"), "runs": [r["test"] for r in runs]}
        if kind == chosen:
            guess = np.where(found, odds[0].argmax(1), -1)
            report["per_letter"] = {LABELS[k]: {"photos": int((y == k).sum()), "accuracy": round(float((guess[y == k] == k).mean()), 4)}
                                    for k in np.unique(y)}
            pairs = [(LABELS[a], LABELS[b], int(((y == a) & (guess == b)).sum())) for a in np.unique(y) for b in range(32) if a != b]
            report["most_confused"] = [{"sign": a, "seen_as": b, "times": n} for a, b, n in sorted(pairs, key=lambda t: -t[2])[:12]]
    write_json(out / "final.json", report)
    return report


def examples(data, test, seed=0, each=4, names=LABELS) -> dict[str, list]:
    """Hand points of a few test photos per letter, picked at random, for the website's example without a camera."""
    rng, out = np.random.default_rng(seed), {}
    for k, name in enumerate(names):
        have = test[(data["label"][test] == k) & data["found"][test]]
        pick = rng.choice(have, min(each, len(have)), replace=False)
        out[name] = [np.round(data["points"][i].reshape(-1), 3).tolist() for i in pick]
    return out


def confusions(net, data, test, names=LABELS) -> dict[str, list]:
    """For each letter, the two letters it was most often mistaken for in our own test."""
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    use = test[data["found"][test]]
    y, guess = data["label"][use], predict(net.to(dev), data["points"], data.get("crops"), use, dev).argmax(1)
    out = {}
    for k, name in enumerate(names):
        n = np.bincount(guess[y == k], minlength=len(names))
        n[k] = 0
        out[name] = [{"seen_as": names[j], "share": round(float(n[j] / max(1, (y == k).sum())), 3)} for j in np.argsort(-n)[:2] if n[j]]
    return out


def ship(kind: str, net, data, split, out: Path) -> dict:
    """The files the website needs."""
    if kind != "points":
        raise ValueError(f"the website runs the points network, but validation chose '{kind}': it needs its own export")
    train, test = split["train"], split["test"]
    index = to_weights(net, out / "ishara.bin")
    write_json(out / "network.json", {"signs": LABELS, "tensors": index})
    hands = test[data["found"][test]][:: max(1, int(data["found"][test].sum()) // 12)][:12]
    write_json(out / "answers.json", answers(net, data["points"][hands]))
    write_json(out / "guides.json", typical_hands(data["points"][train], data["label"][train], data["found"][train]))
    write_json(out / "examples.json", examples(data, test))
    write_json(out / "confusions.json", confusions(net, data, test))
    return {"numbers": sum(int(np.prod(t["shape"])) for t in index), "bytes": (out / "ishara.bin").stat().st_size}
