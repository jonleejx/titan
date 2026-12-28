/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { clearDrafts, draftKey, loadDraft, saveDraft } from "./drafts";

const EMPTY = { message: "", tagIds: [] as string[], title: "" };

function memoryStorage() {
	const map = new Map<string, string>();
	return {
		getAllKeys: () => Promise.resolve([...map.keys()]),
		getItem: (key: string) => Promise.resolve(map.get(key) ?? null),
		map,
		multiRemove: (keys: string[]) => {
			for (const key of keys) {
				map.delete(key);
			}
			return Promise.resolve();
		},
		removeItem: (key: string) => {
			map.delete(key);
			return Promise.resolve();
		},
		setItem: (key: string, value: string) => {
			map.set(key, value);
			return Promise.resolve();
		},
	};
}

describe("drafts", () => {
	const key = draftKey("u1", "thread");

	test("a draft comes back after the app closed", async () => {
		const storage = memoryStorage();
		const draft = { message: "Who is in?", tagIds: ["t1"], title: "Tonight" };
		await saveDraft(storage, key, draft);
		expect(await loadDraft(storage, key, EMPTY)).toEqual(draft);
	});

	test("another account and another box have their own", async () => {
		const storage = memoryStorage();
		await saveDraft(storage, key, { ...EMPTY, title: "Mine" });
		expect(await loadDraft(storage, draftKey("u2", "thread"), EMPTY)).toBe(
			null
		);
		expect(await loadDraft(storage, draftKey("u1", "other"), EMPTY)).toBe(null);
	});

	test("a draft with nothing in it is removed", async () => {
		const storage = memoryStorage();
		await saveDraft(storage, key, { ...EMPTY, title: "Tonight" });
		await saveDraft(storage, key, { ...EMPTY, title: "  " });
		expect(storage.map.size).toBe(0);
	});

	test("damaged or older data never breaks the screen", async () => {
		const storage = memoryStorage();
		storage.map.set(key, "{oops");
		expect(await loadDraft(storage, key, EMPTY)).toBeNull();
		storage.map.set(key, JSON.stringify({ tagIds: [1], title: "Tonight" }));
		expect(await loadDraft(storage, key, EMPTY)).toEqual({
			...EMPTY,
			title: "Tonight",
		});
	});

	test("signing out forgets drafts and nothing else", async () => {
		const storage = memoryStorage();
		await saveDraft(storage, key, { ...EMPTY, title: "Tonight" });
		storage.map.set("hype.theme", "dark");
		await clearDrafts(storage);
		expect([...storage.map.keys()]).toEqual(["hype.theme"]);
	});
});
