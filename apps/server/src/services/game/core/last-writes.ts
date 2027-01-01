// The last writes of one event in one trip to the database (#1459). What a
// report adds to rows that nothing in the event reads again waits here, and is
// sent together with the event's own row. Each write of a transaction is a trip
// of its own, so four of them cost one.
//
// Nothing is kept from one run to the next: the writes belong to the context of
// one run of the event's transaction. A run that fails takes them with it, and
// the next run adds them again. An event without any saves its row as before.
import { GameEventModel, mongoose } from "@hype/db";

import type { attemptRecord } from "./event-ctx";
import type { EventCtx } from "./registry";
import type { ClientSession } from "./types";

const { MongoClientBulkWriteError, MongoServerError } = mongoose.mongo;

/** One update, as `Model.updateOne` or `Model.updateMany` would send it. */
export interface LastWrite {
	filter: Record<string, unknown>;
	/** `Model.modelName`. */
	model: string;
	name: "updateMany" | "updateOne";
	update: Record<string, unknown>;
	upsert?: boolean;
}

const waiting = new WeakMap<EventCtx, LastWrite[]>();

/** Errors after which MongoDB wants the whole transaction again. */
const RUN_AGAIN_CODES: ReadonlySet<number> = new Set([
	24, // LockTimeout
	112, // WriteConflict
	246, // SnapshotUnavailable
	251, // NoSuchTransaction
]);

/**
 * The error a single write would have thrown. The driver wraps it for a bulk
 * write, without its code and labels. Without those a write conflict would not
 * run the transaction again, and would count as an internal error.
 */
export function singleWriteError(error: unknown): unknown {
	if (!(error instanceof MongoClientBulkWriteError)) {
		return error;
	}
	if (error.cause instanceof MongoServerError) {
		return error.cause;
	}
	const [first] = error.writeErrors.values();
	if (!first) {
		return error;
	}
	return new MongoServerError({
		code: first.code,
		errorLabels: RUN_AGAIN_CODES.has(first.code)
			? ["TransientTransactionError"]
			: [],
		message: first.message,
	});
}

/** Send `writes` in order, and stop at the first that fails. */
async function send(
	writes: LastWrite[],
	session: ClientSession
): Promise<void> {
	try {
		await mongoose.connection.bulkWrite(
			writes as mongoose.ConnectionBulkWriteModel[],
			{ ordered: true, session }
		);
	} catch (error) {
		throw singleWriteError(error);
	}
}

/** From here on the `writeLast` of this event wait for `saveLastWrites`. */
export function holdLastWrites(ctx: EventCtx): void {
	waiting.set(ctx, []);
}

/**
 * Save `write` at the end of the event. Only for a row that the event does not
 * read again and whose filter still matches the same rows then. Outside a game
 * event it is saved at once.
 */
export async function writeLast(
	ctx: EventCtx,
	write: LastWrite
): Promise<void> {
	const held = waiting.get(ctx);
	if (held) {
		held.push(write);
		return;
	}
	await send([write], ctx.session);
}

/** Save what waits and the event's own row. The last step of a transaction. */
export async function saveLastWrites(
	ctx: EventCtx,
	record: ReturnType<typeof attemptRecord>
): Promise<void> {
	const held = waiting.get(ctx) ?? [];
	waiting.delete(ctx);
	const filter = { _id: ctx.gameEventId };
	const update = { $set: record };
	if (held.length === 0) {
		await GameEventModel.updateOne(filter, update, { session: ctx.session });
		return;
	}
	const own: LastWrite = {
		filter,
		model: GameEventModel.modelName,
		name: "updateOne",
		update,
	};
	await send([...held, own], ctx.session);
}
