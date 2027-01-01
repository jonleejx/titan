// For tests of a query cache: waits until everything it set off is done.

/** More than the longest chain of steps after one change, several times over. */
const TURNS = 20;

/**
 * Lets invalidations, fetches and TanStack's batched notifications finish.
 * Each of their steps is a timer without a delay that the step before starts.
 * So this counts turns of such timers instead of one wait of 20 ms: when the
 * machine stalls, that wait is over before the steps had their turn.
 */
export async function settle(): Promise<void> {
	for (let turn = 0; turn < TURNS; turn += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: one turn after another is the point
		await new Promise((resolve) => setTimeout(resolve, 1));
	}
}
