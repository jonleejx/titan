"""unusual_fx.py on small materials, without the game's files."""

import json
import os
import struct
import tempfile
import unittest
from types import SimpleNamespace

import unusual_fx

try:
    from PIL import Image
except ImportError:
    Image = None

FILES = {
    "materials/a/glow.vmt": b'"SpriteCard" {\n "$basetexture" "A\\Glow"\n "$additive" "1"\n "$overbrightfactor" "2"\n}',
    "materials/a/chain.vmt": b'"Sprite" {\n "$basetexture" "A\\Glow"\n "$spriterendermode" "5"\n}',
    "materials/a/clear.vmt": b'"Sprite" {\n "$basetexture" "A\\Glow"\n "$spriterendermode" "4"\n}',
    "materials/a/haze.vmt": b'"Refract" {\n "$normalmap" "a/haze_normal"\n "$refractamount" "-.2"\n'
    b' "$refracttint" "{255 0 128}"\n}',
    "materials/a/lost.vmt": b'"SpriteCard" { "$basetexture" "a/nowhere" }',
    "materials/a/plain.vmt": b'"UnlitGeneric" { "$color" "[1 1 1]" }',
    "materials/vgui/white.vmt": b'"UnlitGeneric" { "$vertexcolor" 1 }',
}


def picture(width, height):
    """The head of a VTF 7.2, without its pictures."""
    return struct.pack("<4s3I2H", b"VTF\0", 7, 2, 80, width, height).ljust(80, b"\0")


TEXTURES = {"materials/a/glow.vtf": picture(64, 32), "materials/a/haze_normal.vtf": picture(8, 8)}


def effect(*names, **more):
    return {"materials": {}, "name": "test", "systems": [{"material": name} for name in names], **more}


class MaterialsTest(unittest.TestCase):
    def setUp(self):
        self.vpk = SimpleNamespace(read={**FILES, **TEXTURES}.get)

    def test_only_what_an_effect_lacks_is_added(self):
        made = effect("a/glow", "a/kept", "a/lost", "")
        made["materials"]["a/kept"] = {"kept": True}
        added = unusual_fx.add_materials(self.vpk, made)
        self.assertEqual(list(added), ["fx/tex/a__glow.png"])
        self.assertEqual(made["materials"]["a/kept"], {"kept": True})
        glow = made["materials"]["a/glow"]
        self.assertEqual((glow["additive"], glow["overbright"], glow["w"], glow["h"]), (True, 2, 64, 32))
        self.assertNotIn("refracts", made)
        self.assertEqual(unusual_fx.add_materials(self.vpk, made), {})

    def test_a_sprite_adds_light_in_render_mode_5_only(self):
        made = effect("a/chain", "a/clear")
        unusual_fx.add_materials(self.vpk, made)
        materials = made["materials"]
        self.assertEqual((materials["a/chain"]["additive"], materials["a/clear"]["additive"]), (True, False))

    def test_what_bends_the_view_is_apart(self):
        made = effect("a/haze")
        unusual_fx.add_materials(self.vpk, made)
        self.assertEqual(made["materials"], {})
        haze = made["refracts"]["a/haze"]
        self.assertEqual((haze["amount"], haze["tint"], haze["additive"]), (-0.2, "#ff0080", False))
        self.assertEqual(unusual_fx.add_materials(self.vpk, made), {})

    def test_no_texture_is_white_but_for_the_helpers(self):
        made = effect("a/plain", "vgui/white")
        self.assertEqual(unusual_fx.add_materials(self.vpk, made), {"fx/tex/a__plain.png": None})
        self.assertEqual(list(made["materials"]), ["a/plain"])


@unittest.skipUnless(Image, "needs Pillow")
class RepairTest(unittest.TestCase):
    def test_a_folder_is_repaired_from_plain_files(self):
        with tempfile.TemporaryDirectory() as folder:
            files, out = os.path.join(folder, "files"), os.path.join(folder, "out")
            for path, data in FILES.items():
                full = os.path.join(files, *path.split("/"))
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "wb") as handle:
                    handle.write(data)
            os.makedirs(os.path.join(out, "fx"))
            for number, name in ((1, "a/plain"), (2, "a/plain"), (3, "a/lost")):
                unusual_fx.save_effect(os.path.join(out, "fx", f"{number}.json"), effect(name))
            unusual_fx.main(["--out", out, "--repair", "--files", files, "--ids", "1,3"])
            found = []
            for number in (1, 2, 3):
                with open(os.path.join(out, "fx", f"{number}.json"), encoding="utf-8") as handle:
                    found.append(list(json.load(handle)["materials"]))
            self.assertEqual(found, [["a/plain"], [], []])
            self.assertEqual(sorted(os.listdir(os.path.join(out, "fx", "tex"))), ["a__plain.png", "a__plain.webp"])


if __name__ == "__main__":
    unittest.main()
