// The pre-push check that refuses work taken from a pull request without its
// author's name (scripts/ci/credit.ts, #6998).
import { describe, expect, test } from "bun:test";

import { creditMessage, findUncredited, parseCommits } from "../ci/credit";

const US = "us@example.com";
const SIKE =
	"Co-authored-by: Sike <374247695+jonleejx@users.noreply.github.com>";
const commit = (message: string, author = US) => ({
	author,
	committer: US,
	message,
	sha: "901ff65d00000000000000000000000000000000",
});
const refused = (message: string, author?: string) =>
	findUncredited([commit(message, author)]).length === 1;

describe("work taken from a pull request", () => {
	test.each([
		"balance(ff2): the changes of pull request #6857, by hand onto main",
		"fix: a map\n\nThe map is from PR titantf/Bowling#6.",
		"fix: a map\n\nFrom https://github.com/titantf/titan/pull/3198",
		"balance(ff2): new values, by hand on main",
	])("is refused without the author: %s", (message) => {
		expect(refused(message)).toBe(true);
		expect(refused(`${message}\n\n${SIKE}`)).toBe(false);
	});

	test("a name without an address is no credit: GitHub links only the address", () => {
		expect(refused("From PR #12\n\nCo-authored-by: Sike")).toBe(true);
	});

	test("passes with a reason, or when the commit kept its real author", () => {
		expect(refused("Undo PR #12\n\nCredit: our own pull request")).toBe(false);
		expect(refused("From PR #12", "sike@example.com")).toBe(false);
	});

	test.each([
		"fix(game): auto-upgrade after a purchase by hand\n\nRefs #6866",
		"fix(contributors): a pull request landed in our own commit gives its points",
		"chore: squash merge (#123)",
	])("leaves other commits alone: %s", (message) => {
		expect(refused(message)).toBe(false);
	});

	test("the answer names the commit and the line to add", () => {
		const answer = creditMessage([commit("From PR #12\n\nMore text")]);
		expect(answer).toContain("901ff65d00 From PR #12\n");
		expect(answer).toContain("Co-authored-by: <name>");
		expect(answer).toContain("Credit: ");
	});
});

test("the commits of a push are read one by one", () => {
	const raw = [
		"a1\u001fx@y.z\u001fx@y.z\u001fFirst\n\nBody\n\u001e",
		"b2\u001fq@y.z\u001fx@y.z\u001fSecond\n\u001e\n",
	].join("\n");
	expect(parseCommits(raw)).toEqual([
		{
			author: "x@y.z",
			committer: "x@y.z",
			message: "First\n\nBody",
			sha: "a1",
		},
		{ author: "q@y.z", committer: "x@y.z", message: "Second", sha: "b2" },
	]);
});
