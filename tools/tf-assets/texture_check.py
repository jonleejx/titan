"""Compares the textures of converted items with the game's own, and lists
what is off.

  python texture_check.py --out E:\\party-tf\\assets --models <list> [--models ...] \
      [--game <TF2 install>\\tf] [--skins] [--leave <list>] [--report <file>.json] [--jobs 4]

retexture.py puts the colour back under a texture's alpha; this says whether
that worked, and for which files it still has to be done. For every model in
the lists it takes each texture of <out>/models/<model>.glb that the game has
too, makes of the game's VTF what the site should have (whiter where the paint
takes the place of the colour, mdl_material.py), and measures how far the two
are apart: the colour also where the alpha is 0, for that is what TF2 shows
there. The alpha is measured the same way, and the worse of the two counts: it
says where the paint goes. A texture that is drawn as light is measured by the
light it gives. With --skins it does the same for the BLU textures in
<out>/skins.

A texture is off when its colours or its alpha are more than MEAN steps (of
255) from the game's over the whole picture, or more than SPOT in one of its
256 squares: a small part that is black hides in the mean of a large picture.
WebP's own loss stays far under both. Pictures are compared small first; only one that
looks off is measured again at its full size.

--leave names textures that are different on purpose, one game path a line.
They are measured and listed apart. It only reads. Exits 1 when a texture is
off or could not be compared.

Needs Pillow.
"""

import argparse
import functools
import io
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
# Run with python -I, which leaves the script's folder off the path.
sys.path.insert(0, HERE)

from PIL import Image, ImageChops, ImageStat  # noqa: E402

import mdl_material  # noqa: E402
import retexture  # noqa: E402
import vtf  # noqa: E402
from toolkit import DEFAULT_GAME, behind_others, make_log, read_list  # noqa: E402

MEAN = 6.0
SPOT = 40.0
# The side of the small pictures, and how many squares a side SPOT looks at.
_SMALL = 128
_SQUARES = 16


def resized(image, size):
    """The image at `size`, its alpha apart: together, Pillow blacks out the
    colour under alpha 0."""
    image = image.convert("RGBA")
    if image.size == size:
        return image
    rgb = image.convert("RGB").resize(size, Image.BOX)
    return Image.merge("RGBA", (*rgb.split(), image.getchannel("A").resize(size, Image.BOX)))


def light_of(image):
    """What a picture drawn as light gives: its colours, darker where it is
    see-through, and how much it hides, which is its alpha."""
    image = image.convert("RGBA")
    alpha = image.getchannel("A")
    seen = Image.composite(image.convert("RGB"), Image.new("RGB", image.size), alpha)
    return Image.merge("RGBA", (*seen.split(), alpha))


def apart(one, other):
    """(mean, worst square) of how far two RGBA pictures of one size are apart,
    in steps of 255: of their colours, whatever their alpha, or of their alpha
    where that is more."""
    means, worst = [], []
    for mode in ("RGB", "A"):
        off = ImageChops.difference(*(p.convert("RGB") if mode == "RGB" else p.getchannel("A") for p in (one, other)))
        squares = off.resize((min(_SQUARES, off.width), min(_SQUARES, off.height)), Image.BOX)
        bands = len(mode)
        worst.append(max(sum(spot) / bands for spot in zip(*[iter(squares.tobytes())] * bands)))
        means.append(sum(ImageStat.Stat(off).mean) / bands)
    return max(means), max(worst)


def is_off(measured):
    return measured[0] > MEAN or measured[1] > SPOT


class Checker:
    """Measures textures against a game. Keeps the last small pictures it made:
    the nine class models of a hat share one texture."""

    def __init__(self, game):
        self.game = game
        self.expected = functools.lru_cache(maxsize=24)(self._expected)
        self.small = functools.lru_cache(maxsize=64)(self._small)

    def _small(self, texture, full, size, over, glow):
        """Smaller only after the paint is in it: on a nearly black spot the
        two the other way round give another mask."""
        image = self.expected(texture, full, over, glow)
        return image and resized(image, size)

    def _expected(self, texture, size, over, glow):
        data = self.game.read(f"materials/{texture}.vtf")
        if data is None:
            return None
        try:
            image = vtf.load(data)
            image = resized(light_of(mdl_material.as_light(image)) if glow else image, size)
        except vtf.VtfError:
            return None
        return mdl_material.as_multiplied(image, over) if over else image

    def measure(self, data, texture, over, glow=False):
        """(mean, worst square) of a WebP against the game's texture, or None
        when the game's cannot be read."""
        with Image.open(io.BytesIO(data)) as opened:
            image = light_of(opened) if glow else opened.convert("RGBA")
        size = tuple(min(_SMALL, side) for side in image.size)
        expected = self.small(texture, image.size, size, over, glow)
        if expected is None:
            return None
        found = apart(resized(image, size), expected)
        if is_off(found) and size != image.size:
            found = apart(image, self.expected(texture, image.size, over, glow))
        return found

    def model(self, path, textures):
        """{texture: (mean, worst square) or None} of a GLB's textures that have
        an alpha, or whose material reads one."""
        with open(path, "rb") as handle:
            doc, binary = retexture.read_glb(handle.read())
        paint = retexture.painted_images(doc)
        glow, masked = retexture.glow_images(doc), retexture.masked_images(doc)
        out = {}
        for number, image in enumerate(doc.get("images", [])):
            index = image.get("bufferView")
            if index is None or image.get("mimeType") != "image/webp":
                continue
            view = doc["bufferViews"][index]
            if retexture.MESHOPT in view.get("extensions", {}):
                continue
            offset = view.get("byteOffset", 0)
            data = binary[offset : offset + view["byteLength"]]
            texture, over = textures.get(str(image.get("name", "")).lower(), (None, 0.0))
            if not paint.get(number, True):
                over = 0.0
            if not (retexture.has_alpha(data)[0] or number in masked):
                continue
            name = texture or str(image.get("name", "?"))
            found = self.measure(data, texture, over, number in glow) if texture else None
            # Two images of one texture (a painted one and glass): the worse counts.
            if name in out and (out[name] is None or (found and found[1] <= out[name][1])):
                continue
            out[name] = found
        return out


_checker = None


def _start(game, textures, loose):
    global _checker
    behind_others()
    _checker = Checker(retexture.Game(game, textures, loose))


def _model(job):
    """(model, {texture: measured} or why not, {BLU texture: over})"""
    out, key = job
    path = os.path.join(out, "models", *key.split("/")) + ".glb"
    if not os.path.exists(path):
        return key, None, {}
    families = retexture.model_textures(_checker.game, key)
    if families is None:
        return key, "not in the game files", {}
    return key, _checker.model(path, families[0]), retexture.skin_textures(families)


def _skin(job):
    out, texture, over = job
    with open(retexture.skin_path(out, texture), "rb") as handle:
        data = handle.read()
    if not (retexture.has_alpha(data)[0] or over):
        return texture, ()
    return texture, _checker.measure(data, texture, over)


def check(args):
    """{"models": n, "textures": n, "measured": {file: {texture: [mean, worst square]}}, "off":
    those of them that are, "left": the ones of --leave, "failed": {file: why}}"""
    leave = {line.lower() for line in read_list(args.leave)} if args.leave else set()
    report = {"models": 0, "textures": 0, "measured": {}, "off": {}, "left": {}, "failed": {}}

    def note(name, texture, measured):
        if measured is None:
            report["failed"][name] = f"no game texture for {texture}"
            return
        report["textures"] += 1
        report["measured"].setdefault(name, {})[texture] = [round(value, 1) for value in measured]
        if texture in leave:
            report["left"][name] = [round(value, 1) for value in measured]
        elif is_off(measured):
            report["off"].setdefault(name, {})[texture] = [round(value, 1) for value in measured]

    with ProcessPoolExecutor(args.jobs, initializer=_start, initargs=(args.game, args.textures, args.loose)) as pool:
        looks = {}
        for key, found, blu in pool.map(_model, [(args.out, key) for key in read_list(args.models)], chunksize=16):
            for texture, over in blu.items():
                looks[texture] = max(over, looks.get(texture, 0.0))
            if found is None:
                continue
            report["models"] += 1
            if isinstance(found, str):
                report["failed"][key] = found
                continue
            for texture, measured in found.items():
                note(key, texture, measured)
        if args.skins:
            jobs = [
                (args.out, texture, over)
                for texture, over in sorted(looks.items())
                if os.path.exists(retexture.skin_path(args.out, texture))
            ]
            for texture, measured in pool.map(_skin, jobs, chunksize=8):
                if measured != ():
                    note(f"skin {texture}", texture, measured)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--models", action="append", required=True)
    parser.add_argument("--game", default=DEFAULT_GAME)
    parser.add_argument("--textures", default=DEFAULT_GAME)
    parser.add_argument("--loose")
    parser.add_argument("--skins", action="store_true")
    parser.add_argument("--leave", action="append")
    parser.add_argument("--report")
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()

    log = make_log()
    report = check(args)
    if args.report:
        with open(args.report, "w", encoding="utf-8") as handle:
            json.dump(report, handle, indent="\t", sort_keys=True)
    for name, found in sorted(report["off"].items()):
        for texture, (mean, spot) in found.items():
            log("  off", name, texture, "mean", mean, "worst square", spot)
    for name, (mean, spot) in sorted(report["left"].items()):
        log("  left on purpose", name, "mean", mean, "worst square", spot)
    for name, why in sorted(report["failed"].items()):
        log("  not compared", name, why)
    log(
        "models:", report["models"], "textures:", report["textures"], "off in:", len(report["off"]),
        "left on purpose:", len(report["left"]), "not compared:", len(report["failed"]),
    )  # fmt: skip
    return 1 if report["off"] or report["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
