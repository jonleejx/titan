// The Hunt's numbers that its public words say (#387, #2027). Without zod: the
// menu on every page reads them (zod-free.test.ts, bundle-budget.ts).

/** This much play on our servers keeps a card. */
export const HUNT_KEEP_MINUTES = 10;

/** How long a card lies on the ground (#6859): "2 minutes", "90 seconds". */
export function secondsText(seconds: number): string {
	const minutes = seconds / 60;
	if (!Number.isInteger(minutes)) {
		return `${seconds} seconds`;
	}
	return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}
