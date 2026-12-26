// `bun src/scripts/test-shared.ts [bun test args…]`: server tests in one process
// that loads the modules once (testing/shared-process.ts), about 3 times faster
// than `--isolate` (#966). Only that first run is shared: every file that failed in it
// runs again with `--isolate`, and that run decides. When the first run ends
// without naming its failed files (a crash, or a hang of 8 minutes), all of
// them run again.
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "bun";

const LIMIT_MS = 8 * 60_000;
const SUITE = /<testsuite\b[^>]*>/g;
const FILE = /\bfile="([^"]+)"/;
const FAILED = /\bfailures="[1-9]/;
const FAIL_LINE = /^\(fail\)/gm;
const TEST = ["bun", "src/scripts/test-run.ts", "bun", "test"];

/** The test files with a failure in a report of `bun test --reporter=junit`. */
export function failedFiles(report: string): string[] {
	const files = new Set<string>();
	for (const [suite] of report.matchAll(SUITE)) {
		const path = FILE.exec(suite)?.[1];
		if (path && FAILED.test(suite)) {
			files.add(path);
		}
	}
	return [...files].sort();
}

/** Arguments of the run that decides, null when the shared run was clean. */
export function secondRun(
	code: number | null,
	report: string,
	args: readonly string[]
): string[] | null {
	if (code === 0) {
		return null;
	}
	const files = code === 1 ? failedFiles(report) : [];
	return files.length > 0 ? files.map((f) => `./${f}`) : [...args];
}

async function main(args: string[]): Promise<number> {
	const out = join(tmpdir(), `test-shared-${process.pid}.xml`);
	const shared = spawn(
		[
			...TEST,
			"--timeout",
			"30000",
			"--reporter=junit",
			`--reporter-outfile=${out}`,
			...args,
		],
		{
			env: { ...process.env, HYPE_TEST_SHARED: "1" },
			stderr: "pipe",
			stdout: "pipe",
			timeout: LIMIT_MS,
		}
	);
	const [stdout, stderr, code] = await Promise.all([
		new Response(shared.stdout).text(),
		new Response(shared.stderr).text(),
		shared.exited,
	]);
	// Not "(fail)": the job lists those lines, and only the second run's count.
	console.log((stdout + stderr).replace(FAIL_LINE, "(runs again)"));
	let report = "";
	try {
		report = readFileSync(out, "utf8");
		rmSync(out);
	} catch {
		// No report: the run ended before its end.
	}
	const again = secondRun(code, report, args);
	if (!again) {
		return 0;
	}
	console.log(
		`One process: exit ${code}. Again with --isolate: ${again.join(" ")}`
	);
	const alone = spawn([...TEST, "--isolate", "--timeout", "30000", ...again], {
		stdio: ["inherit", "inherit", "inherit"],
	});
	return (await alone.exited) ?? 1;
}

if (import.meta.main) {
	process.exit(await main(process.argv.slice(2)));
}
