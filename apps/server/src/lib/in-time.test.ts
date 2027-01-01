import { describe, expect, test } from "bun:test";

import { inTime } from "./in-time";

describe("inTime", () => {
	test("passes on an answer that is there in time, null too", async () => {
		expect(await inTime(Promise.resolve(3), 50)).toBe(3);
		expect(await inTime(Promise.resolve(null), 50)).toBeNull();
	});

	test("a read that takes too long is left out", async () => {
		const never = new Promise<number>(() => undefined);
		expect(await inTime(never, 5)).toBeUndefined();
	});

	test("a failed read fails", async () => {
		const failed = Promise.reject(new Error("no answer"));
		await expect(inTime(failed, 50)).rejects.toThrow("no answer");
	});
});
