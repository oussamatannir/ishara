"""Prepare the 3D hand for the website: a smooth surface, its joints, and a skin picture that takes any skin tone.

Source: the right hand of the MakeHuman base mesh and one of its photographic skins (both CC0, see assets/hand/LICENSE.txt).
  python tools/make_hand.py --extract FOLDER   cut the hand out of the MakeHuman files, once
  python tools/make_hand.py                    build web/public/hand/* and web/src/core/hand-model.json
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).parents[1]
SOURCE = ROOT / "assets/hand"
SKIN = "middleage_lightskinned_male_diffuse.png"
SIZE = 1024
NAMES = ["thumb"] + [f"{f}-finger" for f in ("index", "middle", "ring", "pinky")]
PARTS = {"thumb": ["metacarpal", "phalanx-proximal", "phalanx-distal"]}
JOINTS = ["wrist"] + [f"{n}-{p}" for n in NAMES for p in PARTS.get(n, ["phalanx-proximal", "phalanx-intermediate", "phalanx-distal"]) + ["tip"]]


def extract(folder: Path) -> None:
    """Keep only the right hand, in metres, with the wrist at zero."""
    v, vt, quads, quads_uv, group = [], [], [], [], ""
    for line in (folder / "base.obj").read_text().splitlines():
        p = line.split()
        if p[:1] == ["v"]:
            v.append([float(x) for x in p[1:4]])
        elif p[:1] == ["vt"]:
            vt.append([float(x) for x in p[1:3]])
        elif p[:1] == ["g"]:
            group = p[1]
        elif p[:1] == ["f"] and group == "body":
            corner = [[int(x) - 1 for x in c.split("/")[:2]] for c in p[1:]]
            quads.append([c[0] for c in corner])
            quads_uv.append([c[1] for c in corner])
    v, vt, quads, quads_uv = np.array(v), np.array(vt), np.array(quads), np.array(quads_uv)
    weights = json.loads((folder / "default_weights.mhw").read_text())["weights"]
    rig = json.loads((folder / "default.mhskel").read_text())

    share = np.zeros((len(v), len(JOINTS)))
    for bone, pairs in weights.items():
        if bone.startswith("finger") and bone.endswith(".R"):
            k = 1 + (int(bone[6]) - 1) * 4 + int(bone[8]) - 1
        elif bone in ("wrist.R", "lowerarm02.R") or (bone.startswith("metacarpal") and bone.endswith(".R")):
            k = 0
        else:
            continue
        for i, w in pairs:
            share[i, k] += w
    keep = (share.sum(1)[quads] > 0.5).all(1)
    used, back = np.unique(quads[keep], return_inverse=True)
    used_uv, back_uv = np.unique(quads_uv[keep], return_inverse=True)

    spot = {k: v[i].mean(0) for k, i in rig["joints"].items()}
    ends = [spot["wrist.R____head"]]
    hinges = []
    for f in range(1, 6):
        ends += [spot[f"finger{f}-{k}.R____head"] for k in (1, 2, 3)] + [spot[f"finger{f}-3.R____tail"]]
        a, b, c = (spot[n] for n in rig["planes"][f"finger{f}-2.R____plane"])
        n = -np.cross(b - a, c - b)
        hinges.append(n / np.linalg.norm(n))
    w = share[used] / share[used].sum(1, keepdims=True)
    np.savez_compressed(
        SOURCE / "hand.npz", v=((v[used] - ends[0]) / 10).astype("f4"), uv=vt[used_uv].astype("f4"), quads=back.reshape(-1, 4).astype("i2"),
        quads_uv=back_uv.reshape(-1, 4).astype("i2"), weights=w.astype("f4"), joints=((np.array(ends) - ends[0]) / 10).astype("f4"), hinges=np.array(hinges).astype("f4"),
    )
    skin = Image.open(folder / SKIN).convert("RGB").crop((0, 270, 1200, 2048))
    only_hand(skin, vt[quads_uv[keep]]).save(SOURCE / "skin.png", optimize=True)


def on_skin(uv):
    """Where the corners of the mesh are on `skin.png`, in pixels."""
    return np.stack([uv[..., 0] * 2048, (1 - uv[..., 1]) * 2048 - 270], -1)


def only_hand(skin, uv):
    """The skin picture covers a whole body. Only the two pieces used for the hand stay, with some room around them."""
    px, out = on_skin(uv), Image.new("RGB", skin.size, (218, 172, 143))
    arm = px[:, :, 0].max(1) < 400
    for piece in (~arm, arm):
        q = px[piece].reshape(-1, 2)
        box = (max(0, int(q[:, 0].min()) - 40), max(0, int(q[:, 1].min()) - 40), min(skin.width, int(q[:, 0].max()) + 40), min(skin.height, int(q[:, 1].max()) + 40))
        out.paste(skin.crop(box), box[:2])
    return out


def rounder(v, quads, uv):
    """One round of Catmull-Clark: every four-sided face becomes four, and the surface gets rounder. `uv` is per corner."""
    n = len(v)
    centre = v[quads].mean(1)
    sides = np.sort(np.stack([quads, np.roll(quads, -1, 1)], -1).reshape(-1, 2), 1)
    edge, back, count = np.unique(sides, axis=0, return_inverse=True, return_counts=True)
    back = back.reshape(-1)
    of_edge = np.zeros((len(edge), v.shape[1]))
    np.add.at(of_edge, back, np.repeat(centre, 4, 0))
    ends = v[edge].sum(1)
    inner = (count == 2)[:, None]
    middle = np.where(inner, (ends + of_edge) / 4, ends / 2)

    faces, face_n, around, edge_n, rim, rim_n = np.zeros_like(v), np.zeros((n, 1)), np.zeros_like(v), np.zeros((n, 1)), np.zeros_like(v), np.zeros((n, 1))
    np.add.at(faces, quads.reshape(-1), np.repeat(centre, 4, 0))
    np.add.at(face_n, quads.reshape(-1), 1)
    for k in (0, 1):
        np.add.at(around, edge[:, k], ends / 2)
        np.add.at(edge_n, edge[:, k], 1)
        np.add.at(rim, edge[count == 1, k], ends[count == 1] / 2)
        np.add.at(rim_n, edge[count == 1, k], 1)
    moved = (faces / face_n + 2 * around / edge_n + (edge_n - 3) * v) / edge_n
    moved = np.where(rim_n > 0, (rim / np.maximum(rim_n, 1) + v) / 2, moved)

    e = back.reshape(-1, 4) + n
    c = np.arange(len(quads)) + n + len(edge)
    uv_next = (uv + np.roll(uv, -1, 1)) / 2
    uv_mid = uv.mean(1)
    out, out_uv = [], []
    for k in range(4):
        out.append(np.stack([quads[:, k], e[:, k], c, e[:, k - 1]], 1))
        out_uv.append(np.stack([uv[:, k], uv_next[:, k], uv_mid, uv_next[:, k - 1]], 1))
    return np.concatenate([moved, middle, centre]), np.concatenate(out), np.concatenate(out_uv)


def normals(p, quads):
    n = np.zeros_like(p)
    face = np.cross(p[quads[:, 2]] - p[quads[:, 0]], p[quads[:, 3]] - p[quads[:, 1]])
    for k in range(4):
        np.add.at(n, quads[:, k], face)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def skin_pictures(uv):
    """Cut the two hand pieces out of the skin, divide by the average tone, and draw the fine relief. Returns the new uv."""
    photo = np.asarray(Image.open(SOURCE / "skin.png"), float) / 255
    px = on_skin(uv)
    arm = px[:, :, 0].max(1) < 400
    colour, inside = np.zeros((SIZE, SIZE, 3)), np.zeros((SIZE, SIZE), bool)
    out = np.zeros_like(px)
    top = 0
    for piece, tall in ((~arm, 830), (arm, SIZE - 830)):
        q = px[piece]
        low, high = q.reshape(-1, 2).min(0) - 3, q.reshape(-1, 2).max(0) + 3
        zoom = min((SIZE - 4) / (high - low)[0], (tall - 4) / (high - low)[1])
        out[piece] = (q - low) * zoom + (0, top)
        w, h = np.ceil((high - low) * zoom).astype(int)
        y, x = np.mgrid[0:h, 0:w]
        for c in range(3):
            colour[top : top + h, :w, c] = ndimage.map_coordinates(photo[..., c], [(y / zoom + low[1]), (x / zoom + low[0])], order=3, mode="nearest")
        mask = Image.new("L", (SIZE, SIZE))
        draw = ImageDraw.Draw(mask)
        for f in out[piece]:
            draw.polygon([tuple(c) for c in f], fill=1)
        inside |= np.asarray(mask, bool)
        top += tall
    # Skin runs on past its edge, so no foreign colour shows along the seams.
    core = ndimage.binary_erosion(inside, iterations=4)
    near = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
    colour = np.clip(colour[near[0], near[1]], 0.02, 1)
    light = colour**2.2
    even = light / np.median(light[core], 0)
    # The photo has its own soft light in it: take half of that away and keep the creases.
    broad = np.stack([ndimage.gaussian_filter(even[..., c], 40) for c in range(3)], -1)
    even = even / broad**0.45
    # Blood under the skin: make the reds and pinks that are there a little stronger.
    tone = even.mean(-1, keepdims=True)
    even = tone * (even / tone) ** 1.7
    grey = even.mean(-1)
    lines = ndimage.gaussian_filter(grey, 0.8) - ndimage.gaussian_filter(grey, 7)
    rng = np.random.default_rng(3)
    dots = rng.random((SIZE, SIZE))
    pores = ndimage.gaussian_filter(dots, 1.1) - ndimage.gaussian_filter(dots, 2.6)
    relief = np.clip(0.5 + lines / lines[core].std() * 0.1 + pores / pores.std() * 0.02, 0, 1)
    where = ROOT / "web/public/hand"
    Image.fromarray((np.clip(even * 0.6, 0, 1) ** (1 / 2.2) * 255).round().astype("u1")).save(where / "skin.webp", quality=88, method=6)
    Image.fromarray((relief * 255).round().astype("u1")).convert("RGB").save(where / "relief.webp", quality=80, method=6)
    return np.stack([out[..., 0] / SIZE, 1 - out[..., 1] / SIZE], -1)


def forearm(p, joints):
    """Where the sleeve goes: the middle of the wrist, the way down the arm, and how wide and thick the arm is there."""
    down = -joints[1 + 2 * 4] / np.linalg.norm(joints[1 + 2 * 4])
    middle = np.zeros(3)
    for _ in range(4):
        far = p[(p @ down) > (p @ down).max() - 0.012].mean(0)
        middle = p[np.abs((p - joints[0]) @ down - 0.004) < 0.007].mean(0)
        down = (far - middle) / np.linalg.norm(far - middle)
    side = joints[1 + 4] - joints[1 + 16]
    side -= down * (side @ down)
    side /= np.linalg.norm(side)
    ring = p[((p - middle) @ down > 0.005) & ((p - middle) @ down < 0.045)] - middle
    reach = [float(np.abs(ring @ d).max()) for d in (side, np.cross(down, side))]
    return {"at": middle.round(5).tolist(), "way": down.round(5).tolist(), "side": side.round(5).tolist(), "wide": round(reach[0], 5), "thick": round(reach[1], 5)}


def build() -> None:
    src = np.load(SOURCE / "hand.npz")
    v = np.concatenate([src["v"], src["weights"]], 1).astype(float)
    v, quads, uv = rounder(v, src["quads"].astype(int), src["uv"][src["quads_uv"]].astype(float))
    p, w, joints = v[:, :3], v[:, 3:], src["joints"].astype(float)
    n = normals(p, quads)
    (ROOT / "web/public/hand").mkdir(parents=True, exist_ok=True)
    uv = skin_pictures(uv)

    # A point on a seam of the picture is needed once for each side.
    corner = np.concatenate([quads.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 65535)], 1).astype(int)
    points, index = np.unique(corner, axis=0, return_inverse=True)
    index = index.reshape(-1, 4)
    at = points[:, 0]
    tri = index[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3)
    four = np.argsort(-w, 1)[:, :4]
    share = np.take_along_axis(w, four, 1)
    share = np.round(share / share.sum(1, keepdims=True) * 255).astype(int)
    share[:, 0] += 255 - share.sum(1)

    parts, blob = {}, b""
    for name, a in {
        "position": p[at].astype("<f4"), "normal": np.pad(np.round(n[at] * 127), ((0, 0), (0, 1))).astype("i1"), "joint": four[at].astype("u1"),
        "share": share[at].astype("u1"), "uv": points[:, 1:].astype("<u2"), "index": tri.astype("<u2"),
    }.items():
        blob += b"\0" * (-len(blob) % 4)
        parts[name] = [len(blob), a.size]
        blob += a.tobytes()
    assert len(points) < 65536
    (ROOT / "web/public/hand/hand.bin").write_bytes(blob)
    model = {"parts": parts, "joints": [{"name": k, "at": j.round(6).tolist()} for k, j in zip(JOINTS, joints)], "hinges": src["hinges"].round(5).tolist(), "arm": forearm(p, joints)}
    (ROOT / "web/src/core/hand-model.json").write_text(json.dumps(model, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(points), "points", len(tri), "triangles", len(blob), "bytes", model["arm"])


if __name__ == "__main__":
    if sys.argv[1:2] == ["--extract"]:
        extract(Path(sys.argv[2]))
    else:
        build()
