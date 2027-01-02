/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { BOTTOM, sceneRows, TOP } from "./scenes";

describe("the rows of the picture reel", () => {
	test("at Christmas every picture is in its own row", () => {
		expect(sceneRows(true)).toEqual([TOP, BOTTOM]);
	});

	test("the rest of the year the winter pictures are out and no row is shorter", () => {
		const [top, bottom] = sceneRows(false);
		expect(top).toHaveLength(TOP.length);
		expect(bottom).toHaveLength(BOTTOM.length);
		for (const row of [top, bottom]) {
			expect(row.filter((scene) => scene.festive)).toEqual([]);
			expect(new Set(row.map((scene) => scene.file)).size).toBe(row.length);
		}
	});
});
