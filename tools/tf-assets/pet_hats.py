"""How high the mini hats stand on every pet (#6858), measured on the models.

  python tools/tf-assets/pet_hats.py [--tf2 "<Team Fortress 2>"]
      [--files "<folder with models/>"] [--only 119,120]

Poses each pet of pets.cfg in frames of every animation it plays, puts the
stand of "hat", "hat_on" or "hat_bone" on it as the plugin does, and measures
the model's surface below the hat. Writes scripts/game/pet-hat-heights.json:
for each pet one line with the settings it measured (SETTINGS), and the height of the surface in the
middle of the hat ("middle") and of its highest point ("top") in the first
frame, and the lowest "top" of all frames ("none": nothing is there). A height is a part of the hat's
width: 0 = the hat just stands on it, above 0 = it is that deep in, below 0 =
there is a gap.
scripts/game/pet-hat-heights.test.ts checks them. Run it again after a change
of a model, an animation or a hat place in pets.cfg. Needs numpy.
"""

import argparse
import functools
import json
import os
import sys
from multiprocessing import Pool

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import mdl  # noqa: E402
import mdl_anim  # noqa: E402
import mdl_glb  # noqa: E402
import mdl_mesh  # noqa: E402
import pet_models  # noqa: E402
from toolkit import DEFAULT_GAME  # noqa: E402

OUT = os.path.join(HERE, "..", "..", "scripts", "game", "pet-hat-heights.json")
# What the height depends on; the test compares them with pets.cfg.
SETTINGS = ("model", "anim_idle", "anim_walk", "hat", "hat_on", "hat_bone", "hat_flip")
# The measuring points across the width of the hat.
GRID = 15
FRAMES = (0, 0.25, 0.5, 0.75)


def numbers(text):
    return [float(word) for word in text.split()]


def matrix(quat, pos):
    x, y, z, w = quat
    out = np.eye(4)
    out[:3, :3] = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    out[:3, 3] = pos
    return out


def placed(place):
    """The matrix of "x y z pitch yaw roll", as AngleMatrix of the game."""
    pitch, yaw, roll = np.radians(place[3:6])
    sp, cp, sy, cy = np.sin(pitch), np.cos(pitch), np.sin(yaw), np.cos(yaw)
    sr, cr = np.sin(roll), np.cos(roll)
    out = np.eye(4)
    out[:3, :3] = [
        [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy],
        [cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy],
        [-sp, sr * cp, cr * cp],
    ]
    out[:3, 3] = place[:3]
    return out


class Model:
    """One model of a pet: its points, their bones and its triangles."""

    def __init__(self, read, path, body, without):
        self.path = path
        self.data, vvd, vtx = mdl_glb._files(read, path)
        model = mdl_mesh.read(self.data, vvd, vtx)
        groups = mdl_glb._chosen(model.bodygroups, body)
        mdl_glb._leave_out(groups, mdl.materials(self.data)[0], without)
        parts = [part for _, chosen in groups for one in chosen for part in one.parts]
        counts = np.cumsum([0] + [len(part.positions) for part in parts])
        self.bones, self.attachments = model.bones, model.attachments
        self.points = np.vstack([np.c_[part.positions, np.ones(len(part.positions))] for part in parts])
        self.joints = np.vstack([part.joints for part in parts])
        self.weights = np.vstack([part.weights for part in parts])
        self.triangles = np.vstack(
            [np.array(part.indices).reshape(-1, 3) + start for part, start in zip(parts, counts)]
        )
        self.inverse = np.array([np.reshape([*bone.pose_to_bone, 0, 0, 0, 1], (4, 4)) for bone in self.bones])

    def local(self, read, sequence, frame):
        """Each bone from its parent."""
        pose = {}
        if sequence:
            data, animations, number = mdl_glb._find_sequence(read, self.path, self.data, sequence)
            bones = mdl_anim.bones(data)
            at = mdl_anim.frame_pose(data, animations, number, frame)
            pose = dict(zip([bone.name for bone in bones], mdl_anim.local_pose(bones, at)))
        return [matrix(*pose.get(bone.name, (bone.quat, bone.pos))) for bone in self.bones]

    def world(self, local, shared):
        """Each bone in the pet; one of the same name as the pet's own is there."""
        out = []
        for bone, own in zip(self.bones, local):
            out.append(shared[bone.name] if bone.name in shared else own if bone.parent < 0 else out[bone.parent] @ own)
        return np.array(out)

    def skinned(self, world):
        moved = (world @ self.inverse)[self.joints]
        return np.einsum("vi,vijk,vk->vj", self.weights, moved, self.points)[:, :3]


def posed(read, models, look, sequence, frame):
    """The points and triangles of a pet and its parts, and its own bones."""
    shared, points, triangles, start = {}, [], [], 0
    for number, model in enumerate(models):
        own = (sequence, frame) if number == 0 else (look.parts[number - 1][1], 0)
        world = model.world(model.local(read, *own), shared)
        if number == 0:
            shared = {bone.name: world[i] for i, bone in enumerate(model.bones)}
        points.append(model.skinned(world))
        triangles.append(model.triangles + start)
        start += len(model.points)
    return np.vstack(points), np.vstack(triangles), shared


def stand(pet, model, bones):
    """Where its hats stand, as pets_tf2/hats.sp puts them, and their width."""
    x, y, z, width, yaw = numbers(pet["hat"])
    if pet.get("hat_on"):
        name, place = pet["hat_on"].split(None, 1)
        found = [one for one in model.attachments if one["name"].lower() == name.lower()]
        if not found:
            raise ValueError(f"no attachment {name}")
        local = np.vstack([np.reshape(found[0]["local"], (3, 4)), [0, 0, 0, 1]])
        return bones[found[0]["bone"]] @ local @ placed(numbers(place)), width
    if pet.get("hat_bone"):
        *place, name = pet["hat_bone"].split(None, 6)
        if name not in bones:
            raise ValueError(f"no bone {name}")
        on = bones[name] @ placed([float(one) for one in place])
        if on[2, 2] < 0 and pet.get("hat_flip"):
            on = bones[name] @ placed(numbers(pet["hat_flip"]))
        return on, width
    return placed([x, y, z, 0, yaw, 0]), width


def surface(points, triangles, width):
    """The height of the model at the middle of a hat, and its highest point
    in the round of the hat; None where there is nothing below the middle."""
    line = np.linspace(-width / 2, width / 2, GRID)
    corners = points[triangles]
    low, high = corners.min(1)[:, :2], corners.max(1)[:, :2]
    near = ((low <= width / 2) & (high >= -width / 2)).all(1)
    heights = np.full((GRID, GRID), -np.inf)
    x, y = np.meshgrid(line, line, indexing="ij")
    for a, b, c in corners[near]:
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        inside = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        at = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
        heights[inside] = np.maximum(heights[inside], at[inside])
    off = np.hypot(x, y)
    return [
        round(float(height / width), 2) + 0.0 if np.isfinite(height) else None
        for height in (heights[off <= width * 0.12].max(), heights[off <= width / 2].max())
    ]


def played(pet):
    """The animations a pet plays by itself."""
    names = [pet["anim_idle"], pet["anim_walk"]]
    for key in ("idle_extra", "anim_kill", "anim_eat", "anim_act"):
        for word in pet.get(key, "").split():
            names += word.split("@")[0].split("+")
    return list(dict.fromkeys(name for name in names if name))


def measure(read, pet):
    look = pet_models.look_of(pet)
    models = [Model(read, pet["model"].lower(), int(pet.get("body", 0)), look.without)]
    models += [Model(read, path, 0, look.without) for path, _ in look.parts]
    rest, gap = None, None
    for sequence in played(pet):
        try:
            data, _, number = mdl_glb._find_sequence(read, models[0].path, models[0].data, sequence)
            last = int(mdl_anim.animation_length(data, number)[1]) - 1
        except (TypeError, ValueError, KeyError):
            continue  # a name the plugin replaces as well
        for frame in sorted({round(part * last) for part in FRAMES}):
            points, triangles, bones = posed(read, models, look, sequence, frame)
            on, width = stand(pet, models[0], bones)
            seen = (np.c_[points, np.ones(len(points))] @ np.linalg.inv(on).T)[:, :3]
            heights = surface(seen, triangles, width)
            rest = rest or heights
            top = heights[1]
            gap = top if gap is None or (top is not None and top < gap) else gap
    return rest[0], rest[1], gap


_READ = None


def _start(tf2, files):
    global _READ
    read = mdl_glb._reader(files, None) if files else pet_models.game_reader(tf2)
    _READ = functools.lru_cache(64)(read)


def _one(item):
    number, pet = item
    heights = ["none" if height is None else str(height) for height in measure(_READ, pet)]
    return number, " | ".join([pet.get(key) or "" for key in SETTINGS] + heights)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--tf2", default=os.path.dirname(DEFAULT_GAME), help="the Team Fortress 2 folder")
    parser.add_argument("--files", help="read the game's files from this folder, not from its VPKs")
    parser.add_argument("--config", default=pet_models.PETS_CFG)
    parser.add_argument("--out", default=OUT)
    parser.add_argument("--only", help="numbers of species, with commas")
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args(argv)
    pets = pet_models.read_pets(args.config)
    known = {}
    if args.only:
        with open(args.out, encoding="utf-8") as handle:
            known = json.load(handle)
        pets = {number: pets[number] for number in args.only.split(",")}
    _start(args.tf2, args.files)  # a wrong folder ends it here, not in each process again and again
    with Pool(args.jobs, _start, (args.tf2, args.files)) as pool:
        known.update(pool.imap_unordered(_one, pets.items(), 2))
    with open(args.out, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(dict(sorted(known.items(), key=lambda one: int(one[0]))), handle, indent=2)
        handle.write("\n")
    print(f"{len(pets)} pets measured")


if __name__ == "__main__":
    main()
