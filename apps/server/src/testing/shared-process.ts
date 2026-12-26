// Many test files in one process with the modules loaded once (test-shared.ts, #966).
// `--isolate` loads the whole app again for each file, which is most of the time of
// a server shard. This keeps the files apart where they meet: at each test file's
// load the database is emptied, and environment, spies and clock are put back.
// What stays shared is state inside modules. A file that trips over it fails here and
// runs again on its own, so a red result always comes from an isolated run.
import { jest, mock } from "bun:test";
import { mongoose } from "@hype/db";
import { resetTestDatabase } from "@hype/db/testing";
import { file, plugin } from "bun";

const TEST_FILE = /\.test\.tsx?$/;

/** The environment as `before` had it, whatever a test file changed. */
export function restoreEnv(
	before: Readonly<Record<string, string | undefined>>,
	env: Record<string, string | undefined> = process.env
): void {
	for (const key of Object.keys(env)) {
		if (!(key in before)) {
			delete env[key];
		}
	}
	for (const [key, value] of Object.entries(before)) {
		if (env[key] !== value) {
			env[key] = value;
		}
	}
}

/**
 * The app keeps the client it got at its first import, so the connection stays
 * open after a file's `disconnect()`. A file that wants another database needs
 * a process of its own.
 */
export function keepConnection(sharedUrl: string): void {
	const { connection } = mongoose;
	const shared = new URL(sharedUrl).pathname.slice(1);
	const connect = mongoose.connect.bind(mongoose);
	mongoose.connect = async (uri, options) => {
		if (new URL(uri).pathname.slice(1) !== shared) {
			throw new Error("This suite's own database needs its own process");
		}
		return connection.readyState === 1 ? mongoose : await connect(uri, options);
	};
	mongoose.disconnect = async () => {
		await Promise.all(
			mongoose.connections.filter((c) => c !== connection).map((c) => c.close())
		);
	};
	connection.close = () => Promise.resolve();
}

/** Calls `clean` before each test file loads. */
export function beforeEachTestFile(clean: () => Promise<void>): void {
	plugin({
		name: "one-process",
		setup(build) {
			build.onLoad({ filter: TEST_FILE }, async ({ path }) => {
				await clean();
				return {
					contents: await file(path).text(),
					loader: path.endsWith("x") ? "tsx" : "ts",
				};
			});
		},
	});
}

/** For the preload (test-setup.ts): `settings` sets the switches every suite starts with. */
export function shareProcess(sharedUrl: string, settings: () => void): void {
	keepConnection(sharedUrl);
	const env = { ...process.env };
	beforeEachTestFile(async () => {
		mock.restore();
		jest.useRealTimers();
		restoreEnv(env);
		settings();
		if (mongoose.connection.readyState === 1) {
			await resetTestDatabase();
		}
	});
}
