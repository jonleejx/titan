// The pictures in the GitHub releases (#4588).
//   bun test scripts/ci/release-pictures.test.ts
import { describe, expect, test } from "bun:test";

import {
	assign,
	type Issue,
	proofOf,
	type Release,
	refsIn,
	withPictures,
} from "./release-pictures";

const HOST = "https://gist.githubusercontent.com/maker/1/raw";
const PROOF_AT = "2026-12-28T10:00:00Z";
const pic = (alt: string, file = "after.png") => `![${alt}](${HOST}/${file})`;
const issue = (body: string, change: Partial<Issue> = {}): Issue => ({
	comments: [{ author: "maker", body, createdAt: PROOF_AT }],
	done: true,
	labels: ["type:bug"],
	number: 7,
	title: "Shop: the cards are cut",
	...change,
});
const release = (n: number, at: string, issues = [7]): Release => ({
	body: "",
	id: n,
	issues,
	publishedAt: `2026-12-28T${at}:00Z`,
	tag: `plugins-v3.3.0.${n}`,
});
const maker = (login: string) => login === "maker";
const altIn = (body: string, change: Partial<Issue> = {}) =>
	proofOf(issue(body, change), maker)?.picture.alt;

describe("release pictures", () => {
	test("a commit names its issues", () => {
		expect(refsIn("fix: a thing (Refs #12)\n\nRefs #3, #4 and #12")).toEqual([
			12, 3, 4,
		]);
		expect(refsIn("prefs #5, see #6")).toEqual([]);
	});

	test("the desktop picture of the last proof is taken", () => {
		expect(
			altIn(`${pic("Shop cards, phone")}\n${pic("Shop cards, desktop")}`)
		).toBe("Shop cards, desktop");
	});

	test("only pictures for players, from people of the project", () => {
		expect(altIn(pic("Admin page of the shop"))).toBeUndefined();
		expect(altIn(pic("Shop cards", "shop-before.png"))).toBeUndefined();
		expect(altIn("![Shop cards](https://example.com/a.png)")).toBeUndefined();
		expect(altIn(pic(""))).toBeUndefined();
		expect(altIn(pic("Shop cards"), { done: false })).toBeUndefined();
		expect(
			altIn(pic("Shop cards"), { labels: ["type:security"] })
		).toBeUndefined();
		expect(proofOf(issue(pic("Shop cards")), () => false)).toBeNull();
	});

	test("a picture without words of its own has a feature's name, not a bug's", () => {
		expect(altIn(pic("Phone, dark"))).toBeUndefined();
		expect(
			altIn(pic("Phone, dark"), {
				labels: ["type:feature"],
				title: "[Site] Gift cards for a friend",
			})
		).toBe("Gift cards for a friend");
	});

	test("it goes to the newest release that was out before the proof", () => {
		const releases = [
			release(1, "07:00"),
			release(2, "09:00"),
			release(3, "09:30", []),
			release(4, "11:00"),
		];
		const found = assign(releases, [issue(pic("Shop cards"))], maker);
		expect([...found].filter(([, list]) => list.length > 0)).toEqual([
			["plugins-v3.3.0.2", [{ alt: "Shop cards", url: `${HOST}/after.png` }]],
		]);
	});

	test("the notes keep their text, and a second run changes nothing", () => {
		const notes = "## Changes\n- Shop: whole cards (b1550e9c5)";
		const picture = { alt: "Shop cards", url: `${HOST}/after.png` };
		const once = withPictures(notes, [picture]);
		expect(once).toStartWith(notes);
		expect(once).toContain(`## Pictures\n\n![Shop cards](${HOST}/after.png)`);
		expect(withPictures(once, [picture])).toBe(once);
		expect(withPictures(once, [])).toBe(notes);
	});
});
