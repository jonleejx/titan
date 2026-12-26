// Which files of a run in one process run again on their own (test-shared.ts, #966).
import { expect, test } from "bun:test";

import { restoreEnv } from "../testing/shared-process";
import { failedFiles, secondRun } from "./test-shared";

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

test("the environment is put back between files", () => {
	const env: Record<string, string | undefined> = {
		ADDED: "1",
		KEPT: "changed",
	};
	restoreEnv({ GONE: "back", KEPT: "yes" }, env);
	expect(env).toEqual({ GONE: "back", KEPT: "yes" });
});
