// What stays typed on the server settings after a save (titantf/titan#5302),
// and what a save sends.
import { describe, expect, test } from "bun:test";

import { unlessSaved, withoutSaved } from "./config-patch";

describe("withoutSaved", () => {
	const sent = { seedRoleId: "1", siteUrl: "https://titan.tf" };

	test("the saved fields go back to what the server stores", () => {
		expect(withoutSaved({ ...sent }, sent)).toEqual({});
	});

	test("text typed during the save stays, in another field or the same", () => {
		expect(
			withoutSaved(
				{ ...sent, fastDlBaseUrl: "https://dl", seedRoleId: "12" },
				sent
			)
		).toEqual({ fastDlBaseUrl: "https://dl", seedRoleId: "12" });
	});

	test("a field emptied during the save stays empty", () => {
		expect(withoutSaved({ ...sent, siteUrl: "" }, sent)).toEqual({
			siteUrl: "",
		});
	});

	test("a field put back to the stored text is not sent", () => {
		// A webhook is shown shortened; that text is no address to save.
		const stored = {
			seedRoleId: "1",
			seedWebhookUrl: "https://discord.com/api/webhooks/1…",
			siteUrl: "https://titan.tf",
		};
		expect(
			withoutSaved(
				{ seedRoleId: "2", seedWebhookUrl: stored.seedWebhookUrl },
				stored
			)
		).toEqual({ seedRoleId: "2" });
	});
});

describe("unlessSaved", () => {
	test("what was sent follows the stored value again", () => {
		expect(unlessSaved("20", "20")).toBeUndefined();
		expect(unlessSaved<boolean>(true, true)).toBeUndefined();
		expect(unlessSaved(undefined, "20")).toBeUndefined();
	});

	test("what changed during the save stays", () => {
		expect(unlessSaved("25", "20")).toBe("25");
		expect(unlessSaved("", "20")).toBe("");
		expect(unlessSaved<boolean>(false, true)).toBe(false);
	});
});
