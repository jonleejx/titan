// The rows of a read that is the same for everybody, kept in memory between
// two refreshes, so no request waits for them (#3182). Somebody has to refresh
// them on a timer: until the first `keep`, and when the refreshes fail for
// KEEP_MS, `get` has nothing and the request reads for itself. The rows are
// shared, so whoever gets them must not change them.

/** Rows older than this are not used any more. */
export const KEEP_MS = 90_000;

export interface KeptRows<T> {
	/** The kept rows, or null when there are none or they are too old. */
	get: () => T | null;
	/** Keeps the rows of this read, which starts now. */
	keep: (read: () => PromiseLike<T>) => Promise<void>;
}

export function keptRows<T>(clock: () => number = Date.now): KeptRows<T> {
	let kept: { at: number; rows: T } | null = null;
	return {
		get: () => (kept && clock() - kept.at <= KEEP_MS ? kept.rows : null),
		keep: async (read) => {
			const at = clock();
			kept = { at, rows: await read() };
		},
	};
}
