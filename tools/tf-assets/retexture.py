"""Puts back the colour under a texture's alpha in converted items.

  python retexture.py --out E:\\party-tf\\assets --models <list> [--models ...] \
      [--game <TF2 install>\\tf] [--loose <folder>] [--quality 90] \
      [--skins] [--leave <list>] [--jobs 4]

TF2 reads an item texture's alpha as a mask, not as see-through: where it is
0 the item shows its own colour, where it is high the tint or the paint goes
(`$blendtintbybasealpha`, convert_items.py's rn_mask). A WebP encoder that is
not told to keep it (Blender's, and gltf-transform's in the shrink step)
takes a texel with alpha 0 for one nobody sees and smears its row's colour
over it: the Medical Monarch came out black instead of red, and every
paintable item lost its unpainted parts the same way.

For each model in the lists this reads the model's materials (mdl.py) and
their base textures (vmt.py) from the game, and writes every WebP texture
of <out>/models/<model>.glb that has an alpha channel again from the game's
VTF (vtf.py), at the size it had, with WebP's exact mode, which keeps every
colour. With --skins it does the same for the model's textures in
<out>/skins (skins.py's BLU looks), when they are there. Other textures and the rest of
the GLB are left as they are. Re-running it is safe.

Where a material's paint takes the place of the colour under it
(`$blendtintcoloroverbase`: the Wet Works' cloth is black in its texture), the
texture is written whiter there (mdl_material.py), for the site multiplies the
two and black times any paint stays black. A material without paint that shares
the texture (the glass of the Towering Pillar of Summer Shades) keeps the game's own picture.
What the newer converter drew as light (`$additive`: the glass of the festive
Jarate) is written as light again, not as the solid picture the game adds.
A BLU texture is one file for both, so look at an item's BLU look where paint
and glass share it: the Blast Bowl's visor would turn white. --leave names a
list of BLU textures that stay as they are (lists/textures-left.txt).
texture_check.py compares the result with the game.

--loose names a folder of game files (materials/..., as in the VPKs) read
before the VPKs: a server's textures VPK has no archives, so the textures a
run needs can be copied in from a client install.

Needs Pillow.
"""

import argparse
import io
import json
import os
import struct
import sys
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
# Run with python -I, which leaves the script's folder off the path.
sys.path.insert(0, HERE)

from PIL import Image  # noqa: E402

import mdl  # noqa: E402
import mdl_material  # noqa: E402
import vmt  # noqa: E402
import vtf  # noqa: E402
from toolkit import DEFAULT_GAME, behind_others, make_log, read_list  # noqa: E402
from vpk import Vpk, clean_path, textures_vpk  # noqa: E402

GLB_MAGIC = 0x46546C67
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
MESHOPT = "EXT_meshopt_compression"


def texture_stem(path):
    return clean_path(path).rsplit("/", 1)[-1]


class Game:
    """Game files: a loose folder first, then the VPKs."""

    def __init__(self, game, textures, loose):
        self.loose = loose
        dirs = [os.path.join(game, "tf2_misc_dir.vpk")]
        textures_dir = textures_vpk(game, textures)
        if os.path.exists(textures_dir):
            dirs.append(textures_dir)
        self.vpk = Vpk(dirs)

    def read(self, path):
        path = clean_path(path)
        if self.loose:
            local = os.path.join(self.loose, *path.split("/"))
            if os.path.exists(local):
                with open(local, "rb") as handle:
                    return handle.read()
        try:
            return self.vpk.read(path)
        except OSError:
            # Indexed, but its archive is not here (a server install).
            return None

    def text(self, path):
        data = self.read(path)
        return None if data is None else data.decode("utf-8", "replace")

    def exists(self, path):
        path = clean_path(path)
        if self.loose and os.path.exists(os.path.join(self.loose, *path.split("/"))):
            return True
        return path in self.vpk.index


def model_textures(game, key):
    """The model's base textures, by skin family (0 RED, 1 BLU when it has
    one; family 0 can name the BLU materials too): [{texture stem: (game path
    without .vtf, how far the paint takes the place of its colour)}]. None when
    the model is not in the game files."""
    data = game.read(f"models/{key}.mdl")
    if data is None:
        return None
    _, folders = mdl.materials(data)
    families = mdl.skins(data) or [mdl.materials(data)[0]]
    out = []
    for names in families[:2]:
        found = {}
        for name in names:
            if not name:
                continue
            path = mdl.material_path(name, folders, game.exists)
            if path is None:
                continue
            params = vmt.params(game.text, f"materials/{path}.vmt") or {}
            base = params.get("$basetexture")
            if base:
                texture = vmt.texture_key(base)
                stem, over = texture_stem(texture), mdl_material.over_base(params)
                first, most = found.get(stem, (texture, over))
                found[stem] = (first, max(most, over) if first == texture else most)
        out.append(found)
    return out


def skin_textures(families):
    """{texture: how far its paint takes the place of its colour} of all the
    looks of a model, as skins/ keeps them: one file, whatever uses it."""
    out = {}
    for texture, over in (found for family in families for found in family.values()):
        out[texture] = max(over, out.get(texture, 0.0))
    return out


def skin_path(out, texture):
    return os.path.join(out, "skins", *texture.split("/")) + ".webp"


def exact_webp(image, quality):
    """The image as WebP, every colour kept under alpha 0. Method 6 takes 36
    times as long for a file 4% smaller: half an hour for all items, not a minute."""
    out = io.BytesIO()
    image.save(out, "WEBP", quality=quality, alpha_quality=100, method=4, exact=True)
    return out.getvalue()


def from_game(game, texture, size, quality, over=0.0, glow=False):
    """The game's texture at `size`, as exact WebP, whiter where the paint takes
    the place of its colour (`over`), or as the light it adds (`glow`); None
    when it cannot be read."""
    data = game.read(f"materials/{texture}.vtf")
    if data is None:
        return None
    try:
        image = vtf.load(data)
    except vtf.VtfError:
        return None
    if image.size != size:
        # Apart: Pillow resizes RGBA premultiplied, which blacks out the
        # colour under alpha 0, the very colour this keeps.
        rgb = image.convert("RGB").resize(size, Image.LANCZOS)
        alpha = image.getchannel("A").resize(size, Image.LANCZOS)
        image = Image.merge("RGBA", (*rgb.split(), alpha))
    if glow:
        image = mdl_material.as_light(image)
    elif over:
        image = mdl_material.as_multiplied(image, over)
    return exact_webp(image, quality)


def read_glb(data):
    magic, _version, _length = struct.unpack_from("<3I", data, 0)
    if magic != GLB_MAGIC:
        raise ValueError("not a GLB")
    json_length, json_type = struct.unpack_from("<2I", data, 12)
    if json_type != JSON_CHUNK:
        raise ValueError("no JSON chunk first")
    doc = json.loads(data[20 : 20 + json_length])
    at = 20 + json_length
    binary = b""
    if at < len(data):
        bin_length, bin_type = struct.unpack_from("<2I", data, at)
        if bin_type == BIN_CHUNK:
            binary = data[at + 8 : at + 8 + bin_length]
    return doc, binary


def _pad(data, fill=b"\0"):
    return data + fill * (-len(data) % 4)


def write_glb(doc, binary):
    text = _pad(json.dumps(doc, separators=(",", ":")).encode("utf-8"), b" ")
    binary = _pad(binary)
    length = 12 + 8 + len(text) + (8 + len(binary) if binary else 0)
    out = struct.pack("<3I", GLB_MAGIC, 2, length) + struct.pack("<2I", len(text), JSON_CHUNK) + text
    if binary:
        out += struct.pack("<2I", len(binary), BIN_CHUNK) + binary
    return out


def glb_bin_buffer(doc):
    """The index of the buffer the GLB's BIN chunk holds: the one with no uri
    that is not a meshopt fallback."""
    for index, buffer in enumerate(doc.get("buffers", [])):
        if "uri" in buffer:
            continue
        if buffer.get("extensions", {}).get(MESHOPT, {}).get("fallback"):
            continue
        return index
    return None


def replace_views(doc, binary, new_data):
    """The BIN chunk laid out again with bufferViews `new_data` ({view index:
    bytes}) swapped in; every range in the chunk keeps its order, offsets
    move up or down, a meshopt view's compressed range included."""
    own = glb_bin_buffer(doc)
    ranges = []  # (old offset, length, setter)
    for index, view in enumerate(doc.get("bufferViews", [])):
        ext = view.get("extensions", {}).get(MESHOPT)
        if ext is not None and ext.get("buffer") == own:
            ranges.append((ext.get("byteOffset", 0), ext["byteLength"], index, ext))
        elif view.get("buffer") == own:
            ranges.append((view.get("byteOffset", 0), view["byteLength"], index, view))
    ranges.sort(key=lambda item: item[0])
    out = bytearray()
    for offset, length, index, holder in ranges:
        data = new_data.get(index, binary[offset : offset + length])
        out += b"\0" * (-len(out) % 4)
        holder["byteOffset"] = len(out)
        holder["byteLength"] = len(data)
        out += data
    doc["buffers"][own]["byteLength"] = len(out)
    return bytes(out)


def has_alpha(data):
    try:
        with Image.open(io.BytesIO(data)) as image:
            return image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info, image.size
    except OSError:
        return False, None


def _image_of(texture):
    """The part of a glTF texture that names its image, or None."""
    for holder in (texture.get("extensions", {}).get("EXT_texture_webp", {}), texture):
        if "source" in holder:
            return holder
    return None


def _base_images(doc, wanted):
    """The images that are the colour of a material `wanted` says yes to."""
    out = set()
    for material in doc.get("materials", []):
        slot = material.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        holder = _image_of(doc["textures"][slot["index"]]) if slot else None
        if holder and wanted(material):
            out.add(holder["source"])
    return out


def glow_images(doc):
    """The images mdl_material.py wrote as light: see-through where they are dark."""

    def glows(material):
        factor = material["pbrMetallicRoughness"].get("baseColorFactor", (1, 1, 1, 1))
        return abs(factor[3] - mdl_material.GLOW_OPACITY) < 0.001

    return _base_images(doc, glows)


def masked_images(doc):
    """The images whose alpha a material reads, as a mask or as see-through."""

    def masked(material):
        extras = material.get("extras", {})
        return bool(extras.get("rn_mask") or extras.get("rn_alpha") or material.get("alphaMode", "OPAQUE") != "OPAQUE")

    return _base_images(doc, masked)


def painted_images(doc):
    """{image: whether a painted material uses it}. An image that painted and
    other materials share is split in two first, the new one for the others."""
    users = {}
    for material in doc.get("materials", []):
        slot = material.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        holder = _image_of(doc["textures"][slot["index"]]) if slot else None
        if holder:
            painted = bool(material.get("extras", {}).get("rn_mask"))
            users.setdefault(holder["source"], {True: [], False: []})[painted].append(slot)
    out = {}
    for image, by_paint in users.items():
        out[image] = bool(by_paint[True])
        if not (by_paint[True] and by_paint[False]):
            continue
        view = dict(doc["bufferViews"][doc["images"][image]["bufferView"]])
        doc["bufferViews"].append(view)
        doc["images"].append({**doc["images"][image], "bufferView": len(doc["bufferViews"]) - 1})
        out[len(doc["images"]) - 1] = False
        texture = json.loads(json.dumps(doc["textures"][by_paint[False][0]["index"]]))
        _image_of(texture)["source"] = len(doc["images"]) - 1
        doc["textures"].append(texture)
        for slot in by_paint[False]:
            slot["index"] = len(doc["textures"]) - 1
    return out


def retexture_glb(path, textures, game, quality):
    """Rewrites the GLB's alpha textures from the game. Answers (rewritten, missing)."""
    with open(path, "rb") as handle:
        doc, binary = read_glb(handle.read())
    if glb_bin_buffer(doc) is None:
        return 0, []
    views = doc.get("bufferViews", [])
    # Only a texture that is written whiter has to be split.
    paint = painted_images(doc) if any(over for _, over in textures.values()) else {}
    glow, masked = glow_images(doc), masked_images(doc)
    new_data, missing = {}, []
    for number, image in enumerate(doc.get("images", [])):
        index = image.get("bufferView")
        if index is None or image.get("mimeType") != "image/webp":
            continue
        view = views[index]
        if MESHOPT in view.get("extensions", {}):
            continue
        offset = view.get("byteOffset", 0)
        alpha, size = has_alpha(binary[offset : offset + view["byteLength"]])
        texture, over = textures.get(str(image.get("name", "")).lower(), (None, 0.0))
        if not paint.get(number, True):
            over = 0.0
        # An alpha that is the same all over is not in the file, or it got lost
        # (the hay pile's): a material that reads one gets the game's again.
        if size is None or not (alpha or over or number in masked):
            continue
        data = from_game(game, texture, size, quality, over, number in glow) if texture else None
        if data is None:
            missing.append(image.get("name", "?"))
            continue
        new_data[index] = data
    if new_data:
        binary = replace_views(doc, binary, new_data)
        temp = path + ".tmp"
        with open(temp, "wb") as handle:
            handle.write(write_glb(doc, binary))
        os.replace(temp, path)
    return len(new_data), missing


def retexture_skin(path, texture, game, quality, over=0.0):
    """Rewrites one BLU texture file from the game, if it has alpha or is painted over."""
    with open(path, "rb") as handle:
        alpha, size = has_alpha(handle.read())
    if size is None or not (alpha or over):
        return False
    data = from_game(game, texture, size, quality, over)
    if data is None:
        return None
    temp = path + ".tmp"
    with open(temp, "wb") as handle:
        handle.write(data)
    os.replace(temp, path)
    return True


_game = None


def _start(*folders):
    global _game
    behind_others()
    _game = Game(*folders)


def _model(job):
    """(model, textures rewritten or None without a file, why it failed, its skin_textures)"""
    out, key, quality = job
    glb = os.path.join(out, "models", *key.split("/")) + ".glb"
    if not os.path.exists(glb):
        return key, None, "", {}
    families = model_textures(_game, key)
    if families is None:
        return key, None, "not in the game files", {}
    count, missing = retexture_glb(glb, families[0], _game, quality)
    return key, count, "no game texture for " + ", ".join(missing) if missing else "", skin_textures(families)


def _skin(job):
    out, texture, over, quality = job
    return texture, retexture_skin(skin_path(out, texture), texture, _game, quality, over)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--models", action="append", required=True)
    parser.add_argument("--game", default=DEFAULT_GAME)
    parser.add_argument("--textures", default=DEFAULT_GAME)
    parser.add_argument("--loose")
    parser.add_argument("--quality", type=int, default=90)
    parser.add_argument("--skins", action="store_true")
    parser.add_argument("--leave", action="append", default=[])
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()

    log = make_log()
    report = {"rewritten": 0, "skins": 0, "failed": {}}
    folders = (args.game, args.textures, args.loose)
    with ProcessPoolExecutor(args.jobs, initializer=_start, initargs=folders) as pool:
        skins = {}
        models = [(args.out, key, args.quality) for key in read_list(args.models)]
        for key, count, why, looks in pool.map(_model, models, chunksize=8):
            if why:
                report["failed"][key] = why
            if count is None:
                continue
            report["rewritten"] += count
            log(key, count, "texture(s)")
            for texture, over in looks.items():
                skins[texture] = max(over, skins.get(texture, 0.0))
        if args.skins:
            # skins/ only has the textures a BLU look swaps in. Each is written
            # once, after the models: many of them share one.
            leave = set(read_list(args.leave))
            jobs = [
                (args.out, texture, over, args.quality)
                for texture, over in sorted(skins.items())
                if texture not in leave and os.path.exists(skin_path(args.out, texture))
            ]
            for texture, done in pool.map(_skin, jobs, chunksize=4):
                if done:
                    report["skins"] += 1
                elif done is None:
                    report["failed"][f"skin {texture}"] = "no game texture"
    log("textures rewritten:", report["rewritten"], "BLU textures:", report["skins"], "failed:", len(report["failed"]))
    for key, why in sorted(report["failed"].items()):
        log("  ", key, why)
    return 1 if report["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
