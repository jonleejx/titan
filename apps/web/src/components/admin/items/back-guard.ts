/** What this needs of `window`. */
interface GuardedTab extends EventTarget {
	readonly history: Pick<History, "go">;
	readonly location: Pick<Location, "pathname">;
	/** Knows where in the history the tab is. Older browsers do not have it. */
	readonly navigation?: EventTarget & {
		readonly currentEntry: { readonly index: number } | null;
	};
}

const placeOf = (tab: GuardedTab) =>
	tab.navigation?.currentEntry?.index ?? null;

/** An entry without a state is one Next leaves the page alone on. */
const hasState = (event: Event) => "state" in event && Boolean(event.state);

/**
 * Asks before Back or Forward leaves the page that is open now. The address
 * has changed by the time a page hears of it, so the step is undone at once and
 * the router never hears of it (as the route dialog does for its drafts):
 * nothing is added to the history. `ask` gets the steps to go when the answer
 * is to leave. A step that stays on the page, such as one that closes a drawer
 * or changes the filters, goes through. Returns what ends it.
 */
export function askOnBack(
	tab: GuardedTab,
	ask: (steps: number) => void
): () => void {
	const page = tab.location.pathname;
	let place = placeOf(tab);
	let isReturning = false;

	const onPop = (event: Event) => {
		const now = placeOf(tab);
		const hasMoved = now === null || now !== place;
		if (tab.location.pathname === page || !hasMoved || !hasState(event)) {
			if (isReturning) {
				event.stopImmediatePropagation();
			}
			isReturning = false;
			place = now;
			return;
		}
		event.stopImmediatePropagation();
		isReturning = true;
		// Without a place to compare it is Back, by far the most common.
		const steps = now === null || place === null ? -1 : now - place;
		tab.history.go(-steps);
		ask(steps);
	};
	// A drawer or a dialog over the page adds an entry of its own.
	const onEntry = (event: Event) => {
		if ("navigationType" in event && event.navigationType !== "traverse") {
			place = placeOf(tab);
		}
	};

	// Before the router, which hears it on the window too.
	tab.addEventListener("popstate", onPop, true);
	tab.navigation?.addEventListener("currententrychange", onEntry);
	return () => {
		tab.removeEventListener("popstate", onPop, true);
		tab.navigation?.removeEventListener("currententrychange", onEntry);
	};
}
