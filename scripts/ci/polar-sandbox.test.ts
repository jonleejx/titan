// The card test must never run against the live Polar account (#1566).
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { spawnSync } from "bun";

describe("polar-sandbox.ts with POLAR_SERVER=production", () => {
	for (const command of ["up", "down"]) {
		test(`${command} stops before it does anything`, () => {
			const dir = mkdtempSync(join(tmpdir(), "polar-sandbox-"));
			const out = join(dir, "env");
			try {
				const { exitCode, stderr } = spawnSync(
					[
						process.execPath,
						join(import.meta.dir, "polar-sandbox.ts"),
						command,
					],
					{
						env: {
							...process.env,
							GITHUB_ENV: out,
							// Nothing to reach or to remove, should the check be gone.
							POLAR_ACCESS_TOKEN: "",
							POLAR_E2E_ENDPOINT: "",
							POLAR_E2E_ORIGIN: "http://localhost",
							POLAR_PRODUCT_GEMS: "",
							POLAR_PRODUCT_TITAN_PLUS: "",
							POLAR_SERVER: "production",
						},
					}
				);
				expect(exitCode).not.toBe(0);
				expect(stderr.toString()).toContain("sandbox only");
				expect(existsSync(out)).toBe(false);
			} finally {
				rmSync(dir, { force: true, recursive: true });
			}
		});
	}
});
