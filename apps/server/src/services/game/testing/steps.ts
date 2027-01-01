// The database steps a test makes (#4611), to show that a game report reads
// and saves together, and that a page asks for nothing twice (#3182).
// A bulk write over several collections is one step, `bulkWrite.<models>`.
// Test-only; never imported by the app.
import { spyOn } from "bun:test";
import { mongoose } from "@hype/db";

const inTransaction = (args: readonly unknown[]): boolean =>
	args.some(
		(arg) =>
			typeof arg === "object" &&
			arg !== null &&
			"session" in arg &&
			Boolean(arg.session)
	);

async function record(
	run: () => Promise<unknown>,
	counts: (args: readonly unknown[]) => boolean
): Promise<string[]> {
	const steps: string[] = [];
	mongoose.set(
		"debug",
		(collection: string, method: string, ...args: unknown[]) => {
			if (counts(args)) {
				steps.push(`${collection}.${method}`);
			}
		}
	);
	// Mongoose tells its debug function nothing of these.
	const { connection } = mongoose;
	const send = connection.bulkWrite.bind(connection);
	const sendCounted = (
		writes: { model: string }[],
		options: { session?: unknown }
	) => {
		if (counts([options])) {
			steps.push(`bulkWrite.${writes.map(({ model }) => model).join("+")}`);
		}
		return send(writes as never, options as never);
	};
	const bulkWrites = spyOn(connection, "bulkWrite");
	bulkWrites.mockImplementation(sendCounted as never);
	try {
		await run();
	} finally {
		bulkWrites.mockRestore();
		mongoose.set("debug", false);
	}
	return steps;
}

/** Runs `run` and returns its steps with a session, as `<collection>.<method>`. */
export const stepsDuring = (run: () => Promise<unknown>): Promise<string[]> =>
	record(run, inTransaction);

/** `stepsDuring` with the steps outside a transaction too. */
export const allStepsDuring = (
	run: () => Promise<unknown>
): Promise<string[]> => record(run, () => true);

/** How often one step was made. */
export const timesOf = (steps: readonly string[], step: string): number =>
	steps.filter((one) => one === step).length;
