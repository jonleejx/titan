// What a save of an edited report sends, bug reports and player reports alike.
import type { BugReportSetStatus } from "@hype/contracts/bug-reports";

import { isNewAnswer } from "@/components/support/close-ticket";
import { ApiError } from "@/lib/api-client";

/**
 * The changed fields, and with a new status what the page showed: the player's
 * answers, so none is passed over unread, and that the report was open when this
 * sets another status than closed. Without that, a report a colleague closed
 * meanwhile would open again.
 */
export function withPageState<
	T extends { status?: BugReportSetStatus | undefined },
>(changed: T, started: BugReportSetStatus, seen: number | undefined) {
	if (changed.status === undefined) {
		return changed;
	}
	return changed.status === "closed" || started === "closed"
		? { ...changed, seen }
		: { ...changed, seen, wasOpen: true };
}

/** The report moved on after the page was loaded: show it as it is now. */
export const isOldPage = (error: unknown): boolean =>
	isNewAnswer(error) ||
	(error instanceof ApiError && error.code === "REPORT_CLOSED");
