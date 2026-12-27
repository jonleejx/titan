// Which files of a run in one process run again on their own (test-shared.ts, #966).
import { expect, test } from "bun:test";

import { restoreEnv } from "../testing/shared-process";
import { failedFiles, lostFiles, secondRun, shardFiles } from "./test-shared";

const suite = (path: string, failures: number, inner = "") =>
	`<testsuite name="${path}" file="${path}" tests="3" assertions="9" failures="${failures}" skipped="0" time="0.1">${inner}</testsuite>`;
const report = `<?xml version="1.0"?><testsuites name="bun test" tests="9" failures="2">
${suite("src/b.test.ts", 1, suite("src/b.test.ts", 1))}
${suite("src/fine.test.ts", 0)}
${suite("src/a.routes.test.ts", 12)}
</testsuites>`;
const args = ["--shard=5/24", "src"];

test("every file with a failure once, no clean file", () => {
	expect(failedFiles(report)).toEqual([
		"src/a.routes.test.ts",
		"src/b.test.ts",
	]);
});

test("a clean run needs no second one", () => {
	expect(secondRun(0, report, args)).toBeNull();
});

test("only the failed files run again", () => {
	expect(secondRun(1, report, args)).toEqual([
		"./src/a.routes.test.ts",
		"./src/b.test.ts",
	]);
});

test("everything runs again when the run does not say what failed", () => {
	expect(secondRun(1, suite("src/fine.test.ts", 0), args)).toEqual(args);
	expect(secondRun(1, "", args)).toEqual(args);
	expect(secondRun(137, report, args)).toEqual(args);
	expect(secondRun(null, report, args)).toEqual(args);
});

test("a file that stopped while it loaded runs again too", () => {
	const named = [
		"--bail=0",
		"./src/a.routes.test.ts",
		"./src/b.test.ts",
		"./src/fine.test.ts",
		"./src/stopped.test.tsx",
	];
	expect(lostFiles(report, named)).toEqual(["src/stopped.test.tsx"]);
	const again = [
		"./src/a.routes.test.ts",
		"./src/b.test.ts",
		"./src/stopped.test.tsx",
	];
	expect(secondRun(1, report, named)).toEqual(again);
	expect(
		secondRun(1, report, named, "# Unhandled error between tests")
	).toEqual(again);
});

test("everything runs again when an error outside a test has no file", () => {
	const error = "# Unhandled error between tests\nerror: load";
	expect(secondRun(1, report, args, error)).toEqual(args);
});

test("an error outside a test runs its own file again, not the whole shard", () => {
	const error = [
		"##[group]src/fine.test.ts:",
		"# Unhandled error between tests",
		"##[endgroup]",
		"##[group]src/other.test.ts:",
	].join("\n");
	expect(secondRun(1, report, args, error)).toEqual([
		"./src/a.routes.test.ts",
		"./src/b.test.ts",
		"./src/fine.test.ts",
	]);
});

test("every file is in exactly one shard, and the slow files are apart", () => {
	const files = Array.from({ length: 50 }, (_, i) => `src/${i}.test.ts`);
	const slow = {
		"src/3.test.ts": 20,
		"src/4.test.ts": 20,
		"src/gone.test.ts": 9,
	};
	const shards = [1, 2, 3].map((i) => shardFiles(files, i, 3, slow));
	expect(shards.flat().sort()).toEqual([...files].sort());
	// 88 seconds in all, so 29 or 30 in each shard.
	expect(shards.map((s) => s.length).sort()).toEqual([10, 11, 29]);
	expect(shardFiles([...files].reverse(), 1, 3, slow)).toEqual(shards[0] ?? []);
	expect(() => shardFiles(files, 4, 3)).toThrow("no shard 4 of 3");
});

test("the environment is put back between files", () => {
	const env: Record<string, string | undefined> = {
		ADDED: "1",
		KEPT: "changed",
	};
	restoreEnv({ GONE: "back", KEPT: "yes" }, env);
	expect(env).toEqual({ GONE: "back", KEPT: "yes" });
});
