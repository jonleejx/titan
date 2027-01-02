// What the staff page of bought servers works out from a purchase
// (titantf/titan#672). Pure; shown by ./bought-servers.tsx.
import {
	type ServerPurchase,
	STAFF_PURCHASE_FILTERS,
	type StaffPurchaseFilter,
} from "@hype/contracts/sponsored-server-shop";

/** In the order staff read them. */
export const FILTER_OPTIONS: readonly {
	label: string;
	value: StaffPurchaseFilter;
}[] = [
	{ label: "Current", value: "current" },
	{ label: "Needs a look", value: "problem" },
	{ label: "Ended", value: "ended" },
];

/** The filter an address asks for; the current servers when it is not one. */
export const filterOf = (text: string): StaffPurchaseFilter =>
	STAFF_PURCHASE_FILTERS.find((filter) => filter === text) ?? "current";

export const pagesOf = ({
	pageSize,
	total,
}: {
	pageSize: number;
	total: number;
}): number => Math.max(1, Math.ceil(total / pageSize));

/** The server starts only a stopped setup of a paid server again. */
export const canRetrySetup = ({
	payment,
	setup,
}: Pick<ServerPurchase, "payment" | "setup">): boolean =>
	payment === "paid" && setup === "failed";

/** A date with the words around it; `at` null: only words. */
export interface PaidLine {
	after: string;
	at: string | null;
	before: string;
}

const words = (before: string): PaidLine => ({ after: "", at: null, before });

/** Until when a server is paid and what comes then, or when it ended. */
export function paidLine({
	cancelAtPeriodEnd,
	endedAt,
	endReason,
	paidUntil,
	payment,
}: Pick<
	ServerPurchase,
	"cancelAtPeriodEnd" | "endedAt" | "endReason" | "paidUntil" | "payment"
>): PaidLine {
	if (payment === "ended") {
		return {
			after: endReason === "unpaid" ? "never paid" : "",
			at: endedAt,
			before: "Ended",
		};
	}
	if (payment === "opening" || payment === "unpaid") {
		return words("Not paid yet");
	}
	if (!paidUntil) {
		return words(payment === "overdue" ? "Not paid any more" : "Paid");
	}
	if (payment === "overdue") {
		return { after: "", at: paidUntil, before: "Was paid until" };
	}
	return {
		after: cancelAtPeriodEnd ? "then it ends" : "then it renews",
		at: paidUntil,
		before: "Paid until",
	};
}
