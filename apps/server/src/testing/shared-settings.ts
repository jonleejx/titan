// Settings of a process that runs many test files (shared-process.ts), set before
// the app loads, to the values the suites that need them use.
import { join } from "node:path";

/** The webhook secret of routes/github.routes.test.ts. */
export const GITHUB_TEST_SECRET = "github-webhook-test-secret-0123456789abcdef";

/** The Discord keys of lib/link-resume.test.ts; sign-in reads them once, at its start. */
export const DISCORD_TEST_KEYS = {
	DISCORD_CLIENT_ID: "link-resume-test",
	DISCORD_CLIENT_SECRET: "link-resume-test-secret",
};

const TF2 = join(import.meta.dir, "../services/tf2");

/** What the app starts with; a suite can set another value. */
export const FIRST_SETTINGS = {
	TF2_CATALOG_DIR: join(TF2, "creations/testing/catalog"),
};

/**
 * What the app keeps from its first load, such as constants of a module. A suite
 * that needs another value fails there and runs again on its own.
 */
export async function sharedSettings(): Promise<Record<string, string>> {
	const { TOKEN_HASHES } = await import("../services/discord-bot/test-helpers");
	return {
		...DISCORD_TEST_KEYS,
		DISCORD_BOT_API_TOKEN_SHA256: TOKEN_HASHES,
		GITHUB_WEBHOOK_SECRET: GITHUB_TEST_SECRET,
	};
}
