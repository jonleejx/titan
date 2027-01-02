// The pet eggs (titan#1608, titan#2001): a matte egg with a paw print in a nest
// of straw, one look for each kind. The model is the one the site shows in 3D
// (src/components/pets/egg-3d), on the stage of the item pictures.
import { PET_EGG_KEYS } from "@hype/contracts/pets/eggs";
import {
	SPECIAL_EGG_KEYS,
	specialEggImage,
} from "@hype/contracts/pets/special-eggs";
import {
	CanvasTexture,
	CatmullRomCurve3,
	Group,
	LatheGeometry,
	Mesh,
	MeshStandardMaterial,
	SRGBColorSpace,
	TubeGeometry,
	Vector2,
	Vector3,
} from "three";

import {
	EGG_LOOKS,
	SHOP_EGG_LOOK,
	SPECIAL_EGG_LOOKS,
} from "../../src/components/pets/egg-3d/egg-looks";
import { buildPetEgg } from "../../src/components/pets/egg-3d/egg-model";

/** The parts of three.js the model takes from its caller. */
const three = {
	CanvasTexture,
	CatmullRomCurve3,
	Group,
	LatheGeometry,
	Mesh,
	MeshStandardMaterial,
	SRGBColorSpace,
	TubeGeometry,
	Vector2,
	Vector3,
};

const picture = (look) => ({
	build: () => buildPetEgg(three, look),
	fit: 0.83,
	pose: { x: 0.2, y: 0, z: 0 },
	shadows: true,
	// The near edge of the nest hangs lower than the box's middle.
	shift: [0, -0.024],
});

/** "pet-egg-incubator-rare": its picture file without folder and ending. */
const specialName = (key) =>
	specialEggImage(key).split("/").at(-1).replace(".webp", "");

/** By the name of the picture: `pet-egg` is the one the shop sells. */
export const petEggs = {
	"pet-egg": picture(SHOP_EGG_LOOK),
	...Object.fromEntries(
		PET_EGG_KEYS.map((key) => [`pet-egg-${key}`, picture(EGG_LOOKS[key])])
	),
	...Object.fromEntries(
		SPECIAL_EGG_KEYS.map((key) => [
			specialName(key),
			picture(SPECIAL_EGG_LOOKS[key]),
		])
	),
};
