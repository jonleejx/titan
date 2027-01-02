import { describe, expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

import { boxOf } from "./engine-hat";
import { type Owned, prepare } from "./engine-materials";

/** A part of a model from `low` to `high`, drawn with one choice of its group. */
function part(
	bodygroup: string,
	choice: number,
	low: number,
	high: number
): Group {
	const height = high - low;
	const mesh = new Mesh(new BoxGeometry(1, height, 1));
	mesh.position.y = low + height / 2;
	const node = new Group().add(mesh);
	node.userData = { bodygroup, choice };
	return node;
}

/** The Competitive Badge's parts: laurels hang below it, a star is on top. */
function badge(): GLTF {
	const scene = new Group().add(
		part("main", 0, -4, 4),
		part("main", 1, -8, 8),
		part("laurels", 1, -5, 4),
		part("star", 1, 3, 6)
	);
	const json = {
		extras: { skinGroups: { 1: { star: 1 }, 2: { laurels: 1, star: 1 } } },
	};
	return { parser: { json }, scene } as unknown as GLTF;
}

/** The lowest and the highest point of a rank. */
async function rank(skin: number): Promise<number[]> {
	const gltf = badge();
	const owned: Owned = {
		materials: new Set(),
		targets: new Set(),
		textures: new Set(),
	};
	await prepare(gltf, skin, {}, undefined, owned);
	gltf.scene.updateMatrixWorld(true);
	const { max, min } = boxOf(gltf.scene);
	return [min.y, max.y];
}

describe("the size of a pet (#2673)", () => {
	test("is that of the parts its rank has", async () => {
		expect(await rank(0)).toEqual([-4, 4]);
		expect(await rank(1)).toEqual([-4, 6]);
		expect(await rank(2)).toEqual([-5, 6]);
	});
});
