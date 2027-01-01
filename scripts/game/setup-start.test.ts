// The last step of game/server/setup.sh: does it start the game? Run with a systemctl that only writes down its calls.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "bun";

const setup = readFileSync(
	resolve(import.meta.dir, "../../game/server/setup.sh"),
	"utf8"
);
const step = setup.slice(
	setup.indexOf("if ! systemctl is-active -q titan-tf2.service; then"),
	setup.indexOf('say "done: titan $COMMIT')
);
let dir: string;

/** What the step says and does, one line each. `held`: staff hold the server down. */
const start = (active: boolean, held: boolean, restart: string) => {
	const r = mkdtempSync(join(dir, "r-"));
	if (held) {
		mkdirSync(join(r, "health-hold"));
	}
	const stubs = [
		"set -euo pipefail",
		'say() { echo "say $*"; }',
		"humans() { echo 0; }",
		`systemctl() { [ "$1" = is-active ] && return ${active ? 0 : 3}; echo "$1 $2"; }`,
	];
	const done = spawnSync(["bash", "-c", [...stubs, step].join("\n")], {
		env: { ...process.env, R: r, RESTART: restart },
	});
	expect(done.stderr.toString()).toBe("");
	expect(done.exitCode).toBe(0);
	return done.stdout.toString();
};

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), "setup-start-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("a setup run leaves a server down that staff hold down, and says so (#6460)", () => {
	for (const restart of ["no", "yes", "auto"]) {
		const out = start(false, true, restart);
		expect(out).toContain("say titan-tf2 stays stopped: staff hold it down");
		expect(out).not.toContain("start titan-tf2.service");
	}
});

test("a setup run starts a stopped server that nobody holds", () => {
	expect(start(false, false, "no")).toBe(
		"start titan-tf2.service\nsay started titan-tf2\n"
	);
});

test("a running server restarts when nobody is on, and not with --no-restart", () => {
	expect(start(true, false, "auto")).toContain("restart titan-tf2.service\n");
	expect(start(true, false, "no")).not.toContain("titan-tf2.service");
});
