// Rows whose ids only an earlier read can tell, without the wait for that
// read. The ids hardly change from one request to the next, so the rows of the
// ids of last time are read at once, and only what is new is read after.
// Between requests only ids are kept, never rows, so what staff change is there
// at once (#3182), unless somebody calls `keep` on a timer: then the rows of the
// last `keep` are used (./kept-rows.ts). Only requests that start within
// SHARE_MS of each other get the rows of one read (./share-read.ts). Use it for
// ids that are the same for everybody.

import type { mongoose } from "@hype/db";

import { keptRows } from "./kept-rows";
import { shareRead } from "./share-read";

type Ids = Iterable<mongoose.Types.ObjectId | string | null | undefined>;

const sameIds = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((id, at) => id === b[at]);

/** Gives the rows of exactly these ids. */
export type Reader<T> = (ids: Ids) => Promise<T[]>;

export interface ReadAhead<T> {
	/** Reads the ids of last time and keeps their rows for the next requests. */
	keep: () => Promise<void>;
	(): Reader<T>;
}

/**
 * Call the result where the request starts: it begins the read, and gives the
 * function that asks for the rows once their ids are known.
 */
export function readAhead<T>(
	read: (ids: string[]) => PromiseLike<T[]>,
	idOf: (row: T) => string
): ReadAhead<T> {
	let last: string[] = [];
	const kept = keptRows<{ ids: ReadonlySet<string>; rows: T[] }>();
	const readLast = shareRead(read, sameIds);
	const start = (): Reader<T> => {
		const ready = kept.get();
		const guess = ready?.ids ?? new Set(last);
		const early: Promise<T[]> = Promise.resolve(
			ready?.rows ?? (guess.size > 0 ? readLast(last) : [])
		);
		// Who asks for the rows gets the error; nobody may ask for them.
		early.catch(() => undefined);
		return async (ids) => {
			const wanted = new Set(
				[...ids].flatMap((id) => (id ? [String(id)] : []))
			);
			last = [...wanted];
			if (wanted.size === 0) {
				return [];
			}
			const missing = last.filter((id) => !guess.has(id));
			const [known, added] = await Promise.all([
				early,
				missing.length > 0 ? read(missing) : [],
			]);
			return [...known.filter((row) => wanted.has(idOf(row))), ...added];
		};
	};
	const keep = () => {
		const ids = last;
		return kept.keep(async () => ({
			ids: new Set(ids),
			rows: ids.length > 0 ? await read(ids) : [],
		}));
	};
	return Object.assign(start, { keep });
}
