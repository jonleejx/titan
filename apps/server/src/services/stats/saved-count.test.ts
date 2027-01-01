// bun test apps/server/src/services/stats/saved-count.test.ts
// A slow count answers from the database after a release emptied the memory
// (#2032).
import { beforeEach, describe, expect, test } from "bun:test";
import { setTimeout as sleep } from "node:timers/promises";
import { SavedCountModel } from "@hype/db";

import { setupTestDb } from "../commerce/test-helpers";
import { clearCache } from "./cache";
import { cachedAndSaved } from "./saved-count";

setupTestDb("saved-count");

const KEY = "saved-count-test:item";

/** Reads the count; 100 and more is slow. */
const read = (count: () => Promise<number>) =>
	cachedAndSaved(KEY, 60_000, count, 60_000, (n) => n >= 100);

const never = () => Promise.reject(new Error("counted again"));

beforeEach(async () => {
	clearCache(KEY);
	await SavedCountModel.deleteMany({});
});

describe("saved counts", () => {
	test("after a release the saved count answers while a new one runs", async () => {
		expect(await read(async () => 100)).toBe(100);
		// The release.
		clearCache(KEY);
		let counts = 0;
		const { promise, resolve } = Promise.withResolvers<number>();
		const count = () => {
			counts += 1;
			return promise;
		};
		// Nobody waits for the count, which is still running.
		expect(await Promise.all([read(count), read(count)])).toEqual([100, 100]);
		expect(counts).toBe(1);
		resolve(101);
		await sleep(250);
		expect(await read(never)).toBe(101);
		clearCache(KEY);
		expect(await read(never)).toBe(101);
	});

	test("a quick count is not saved", async () => {
		expect(await read(async () => 99)).toBe(99);
		expect(await SavedCountModel.countDocuments()).toBe(0);
		clearCache(KEY);
		expect(await read(async () => 98)).toBe(98);
	});

	test("a failed count with nothing saved is an error, and is tried again", async () => {
		await expect(read(never)).rejects.toThrow("counted again");
		expect(await read(async () => 5)).toBe(5);
	});
});
