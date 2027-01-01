// Run by backend-outage.test.ts in a process of its own, because Bun reads
// how long it keeps an address only once. Bun remembers the given addresses
// for "localhost", as after a server that is gone now. A second later the bot
// asks the backend once (a POST, which is never repeated by itself).
//   bun old-address.ts <port> <address>...
import { BackendClient, type BackendError } from "../src/backend";
import { sleep } from "../src/backoff";
import { SECRETS } from "./env-fixtures";

// Not in Bun's types. Needs the two variables that the suite sets.
const TESTING = "bun:internal-for-testing";
const { dnsCacheSeed } = (await import(TESTING)) as {
	dnsCacheSeed: (hostname: string, addresses: string[]) => unknown;
};

const [port, ...addresses] = process.argv.slice(2);
dnsCacheSeed("localhost", addresses);
await sleep(1200);

const result = await new BackendClient({
	baseUrl: `http://localhost:${port}`,
	hmacSecret: SECRETS.BOT_HMAC_SECRET,
	timeoutMs: 2000,
	token: SECRETS.BOT_API_TOKEN,
})
	.claimPayout()
	.then(
		() => "answered",
		(error: BackendError) => {
			const cause = error.cause as { code?: unknown; name?: string };
			return cause.name === "TimeoutError" ? cause.name : String(cause.code);
		}
	);
process.stdout.write(result);
process.exit(0);
