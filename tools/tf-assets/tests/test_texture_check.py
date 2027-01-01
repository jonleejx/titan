import os
import tempfile
import unittest

from tests.test_retexture import RED, FakeGame, Image, bgra, make_vtf, webp

if Image is not None:
    import mdl_material
    import retexture
    import texture_check

JACKET = "models/x/jacket"


def glb(image, material):
    """A GLB with one WebP, the colour of one material."""
    data = webp(image, quality=90, exact=True)
    doc = {
        "buffers": [{"byteLength": len(data)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(data)}],
        "images": [{"bufferView": 0, "mimeType": "image/webp", "name": "jacket"}],
        "textures": [{"extensions": {"EXT_texture_webp": {"source": 0}}}],
        "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}, **material}],
    }
    return retexture.write_glb(doc, data)


@unittest.skipUnless(Image, "needs Pillow")
class TextureCheckTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = os.path.join(folder.name, "item.glb")

    def write(self, image, **material):
        with open(self.path, "wb") as handle:
            handle.write(glb(image, material))

    def measure(self, pixels, over=0.0):
        game = FakeGame({f"materials/{JACKET}.vtf": make_vtf(32, 32, [pixels])})
        found = texture_check.Checker(game).model(self.path, {"jacket": (JACKET, over)})
        return game, found

    def repair(self, game, over=0.0):
        retexture.retexture_glb(self.path, {"jacket": (JACKET, over)}, game, 90)
        return texture_check.Checker(game).model(self.path, {"jacket": (JACKET, over)})

    def test_finds_the_colour_lost_under_the_mask_and_passes_the_repair(self):
        self.write(Image.new("RGBA", (32, 32), (0, 0, 0, 0)), extras={"rn_mask": 1})
        game, found = self.measure(bgra(RED, 0, 1024))
        self.assertTrue(texture_check.is_off(found[JACKET]))
        self.assertFalse(texture_check.is_off(self.repair(game)[JACKET]))

    def test_finds_a_small_black_part_in_a_good_picture(self):
        image = Image.new("RGBA", (32, 32), (*RED, 0))
        image.paste((0, 0, 0, 0), (0, 0, 4, 4))
        self.write(image, extras={"rn_mask": 1})
        mean, worst = self.measure(bgra(RED, 0, 1024))[1][JACKET]
        self.assertLess(mean, texture_check.MEAN)
        self.assertGreater(worst, texture_check.SPOT)

    def test_finds_a_lost_alpha_and_passes_the_repair(self):
        self.write(Image.new("RGB", (32, 32), RED), alphaMode="BLEND")
        game, found = self.measure(bgra(RED, 90, 1024))
        self.assertTrue(texture_check.is_off(found[JACKET]))
        self.assertFalse(texture_check.is_off(self.repair(game)[JACKET]))

    def test_paint_over_the_colour_is_expected_whiter(self):
        self.write(Image.new("RGBA", (32, 32), (0, 0, 0, 255)), extras={"rn_mask": 1})
        game, found = self.measure(bgra((0, 0, 0), 255, 1024), over=1.0)
        self.assertTrue(texture_check.is_off(found[JACKET]))
        self.assertFalse(texture_check.is_off(self.repair(game, over=1.0)[JACKET]))

    def test_glass_drawn_as_light_stays_light(self):
        glass = {"pbrMetallicRoughness": {
            "baseColorTexture": {"index": 0}, "baseColorFactor": [1, 1, 1, mdl_material.GLOW_OPACITY],
        }}  # fmt: skip
        dark = (60, 30, 20)
        self.write(mdl_material.as_light(Image.new("RGB", (32, 32), dark)), **glass)
        game, found = self.measure(bgra(dark, 255, 1024))
        self.assertFalse(texture_check.is_off(found[JACKET]))
        self.assertFalse(texture_check.is_off(self.repair(game)[JACKET]))
        # The solid picture of the game gives the same light, but hides what is behind it.
        self.write(Image.new("RGB", (32, 32), dark), alphaMode="BLEND", **glass)
        self.assertTrue(texture_check.is_off(self.measure(bgra(dark, 255, 1024))[1][JACKET]))

    def test_says_when_the_game_has_no_such_texture(self):
        self.write(Image.new("RGBA", (32, 32), (*RED, 0)), extras={"rn_mask": 1})
        found = texture_check.Checker(FakeGame({})).model(self.path, {"jacket": (JACKET, 0.0)})
        self.assertEqual(found, {JACKET: None})


@unittest.skipUnless(Image, "needs Pillow")
class LeaveListTest(unittest.TestCase):
    def test_the_list_in_the_repo_names_game_paths(self):
        lists = os.path.join(os.path.dirname(os.path.abspath(retexture.__file__)), "lists", "textures-left.txt")
        names = texture_check.read_list([lists])
        self.assertTrue(names)
        for name in names:
            self.assertRegex(name, r"^models/[a-z0-9_/]+$")


if __name__ == "__main__":
    unittest.main()
