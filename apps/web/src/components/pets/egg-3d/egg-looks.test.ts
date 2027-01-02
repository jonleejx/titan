/// <reference types="bun" />
// The eggs that wait (#5430) have a look and a picture of their own.
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	SPECIAL_EGG_KEYS,
	specialEggImage,
} from "@hype/contracts/pets/special-eggs";

import {
	EGG_LOOKS,
	eggLook,
	SHOP_EGG_LOOK,
	SPECIAL_EGG_LOOKS,
} from "./egg-looks";

const PUBLIC = join(import.meta.dir, "../../../../public");

describe("the looks of the eggs", () => {
	test("no two eggs have the same shell", () => {
		const shells = [
			SHOP_EGG_LOOK,
			...Object.values(EGG_LOOKS),
			...Object.values(SPECIAL_EGG_LOOKS),
		].map(({ shell }) => shell);
		expect(new Set(shells).size).toBe(shells.length);
	});

	test("an egg is found by its key, and without one it is the shop's", () => {
		expect(eggLook("rare")).toBe(EGG_LOOKS.rare);
		expect(eggLook("incubatorRare")).toBe(SPECIAL_EGG_LOOKS.incubatorRare);
		expect(eggLook(null)).toBe(SHOP_EGG_LOOK);
	});

	test("every egg that waits has its picture, large and small", () => {
		const files = SPECIAL_EGG_KEYS.map(specialEggImage).flatMap((file) => [
			file,
			file.replace("art/items/", "art/items-256/"),
		]);
		expect(files.filter((file) => !existsSync(join(PUBLIC, file)))).toEqual([]);
	});
});
