#!/usr/bin/env bun
// Refuses a push that takes over somebody's pull request without their name
// (#6998). Work often went onto main "by hand", in our own commit: the history
// then showed us as the author, and the person got no points for it.
//
// A commit that names a pull request in its message needs `Co-authored-by` for
// the person who made it. A commit that kept its real author is fine, and so is
// a merge. When the named pull request is our own, or nothing was taken from it,
// say so in a line of its own: `Credit: <why nobody is named>`.
//
// It runs in the pre-push check (precheck.ts) and, for pushes that skip the
// hook, on GitHub (.github/workflows/undo-check.yml).
//
//   bun scripts/ci/credit.ts <main before the push> <pushed commit>
import { join } from "node:path";
import { spawn } from "bun";

const ROOT = join(import.meta.dir, "..", "..");
/** "pull request #12", "PR titantf/Bowling#6", ".../pull/12", "by hand onto main". */
const TAKEN =
	/\b(?:pull requests?|PRs?)\s+(?:[\w.-]+\/[\w.-]+)?#\d+|\/pull\/\d+|\bby hand on(?:to)? main\b/i;
const CO_AUTHOR = /^Co-authored-by:\s*\S.*<\S+@\S+>\s*$/im;
const REASON = /^Credit:\s*\S/im;
const COMMIT_END = "\u001e";
const FIELD_END = "\u001f";

export interface PushedCommit {
	author: string;
	committer: string;
	message: string;
	sha: string;
}

/** `git log` in the format of `uncreditedByPush`. */
export function parseCommits(raw: string): PushedCommit[] {
	return raw.split(COMMIT_END).flatMap((entry) => {
		const [sha, author, committer, message] = entry.trim().split(FIELD_END);
		return sha && author && committer && message
			? [{ author, committer, message, sha }]
			: [];
	});
}

/** The commits that take over a pull request and name nobody for it. */
export function findUncredited(commits: PushedCommit[]): PushedCommit[] {
	return commits.filter(
		({ author, committer, message }) =>
			author === committer &&
			TAKEN.test(message) &&
			!CO_AUTHOR.test(message) &&
			!REASON.test(message)
	);
}

/** What to tell the person who pushes. */
export function creditMessage(commits: PushedCommit[]): string {
	return [
		"These commits name a pull request, but not the person who made it:",
		...commits.map(
			({ message, sha }) => `  ${sha.slice(0, 10)} ${message.split("\n")[0]}`
		),
		"",
		"Add a last line to the message for everybody whose work is in it:",
		"  Co-authored-by: <name> <<id>+<login>@users.noreply.github.com>",
		"  (the id: gh api users/<login> --jq .id)",
		"Then put the label `landed` on the pull request and add the person to",
		"packages/contracts/src/contributors.ts (see CONTRIBUTING.md).",
		"Our own pull request, or nothing taken from it? Say so in the message:",
		"  Credit: <why nobody is named>",
	].join("\n");
}

/** The commits of a push that name a pull request but not its author. */
export async function uncreditedByPush(
	from: string,
	to: string
): Promise<PushedCommit[]> {
	// First parents only: what a merge brings in has its own authors.
	const run = spawn(
		[
			"git",
			"log",
			"--first-parent",
			"--no-merges",
			"--format=%H%x1f%ae%x1f%ce%x1f%B%x1e",
			`${from}..${to}`,
		],
		{ cwd: ROOT, stderr: "pipe" }
	);
	const [out, problem, code] = await Promise.all([
		new Response(run.stdout).text(),
		new Response(run.stderr).text(),
		run.exited,
	]);
	if (code !== 0) {
		throw new Error(`git log: ${problem.trim()}`);
	}
	return findUncredited(parseCommits(out));
}

if (import.meta.main) {
	const [from, to] = process.argv.slice(2);
	if (!(from && to)) {
		console.error("usage: bun scripts/ci/credit.ts <main before> <commit>");
		process.exit(2);
	}
	const commits = await uncreditedByPush(from, to);
	if (commits.length > 0) {
		console.error(creditMessage(commits));
		process.exit(1);
	}
	console.log("ok: everybody whose pull request was taken over is named");
}
