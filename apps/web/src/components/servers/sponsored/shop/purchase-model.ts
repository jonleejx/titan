// What a player reads about a server they bought (titantf/titan#672). Pure,
// unit-tested; shown by ./purchase-view.tsx and the lists.
import {
	PURCHASE_SETUP_LABELS,
	type PurchaseSetupState,
	type ServerPurchase,
} from "@hype/contracts/sponsored-server-shop";
import type { Route } from "next";

import type { Tone } from "@/components/admin/kit/status-pill";

export const purchaseHref = (id: string): Route =>
	`/servers/sponsored/purchases/${id}` as Route;

/** The state in one word or two, and its colour. */
export function purchaseState({
	cancelAtPeriodEnd,
	endReason,
	payment,
	setup,
}: Pick<
	ServerPurchase,
	"cancelAtPeriodEnd" | "endReason" | "payment" | "setup"
>): { label: string; tone: Tone } {
	if (payment === "ended") {
		return {
			label: endReason === "unpaid" ? "Not paid" : "Ended",
			tone: "neutral",
		};
	}
	if (payment === "overdue") {
		return { label: "Payment failed", tone: "bad" };
	}
	if (payment !== "paid") {
		return { label: "Not paid yet", tone: "wait" };
	}
	if (setup === "failed") {
		return { label: PURCHASE_SETUP_LABELS.failed, tone: "bad" };
	}
	if (setup !== "ready") {
		return { label: "Setting up", tone: "wait" };
	}
	return cancelAtPeriodEnd
		? { label: "Not renewing", tone: "neutral" }
		: { label: "Running", tone: "good" };
}

/** Its checkout is open, or about to be. */
export const isToPay = ({
	payment,
}: Pick<ServerPurchase, "payment">): boolean =>
	payment === "opening" || payment === "unpaid";

/**
 * Whether My servers lists it: until it runs. From then on the server is there
 * itself, and its panel has the cost and the renewal.
 */
export const isStillOrder = ({
	payment,
	setup,
}: Pick<ServerPurchase, "payment" | "setup">): boolean =>
	payment !== "ended" && !(payment === "paid" && setup === "ready");

const SETUP_ORDER: readonly PurchaseSetupState[] = [
	"machine",
	"installing",
	"starting",
	"ready",
];

export interface SetupStep {
	id: PurchaseSetupState;
	label: string;
	state: "done" | "next" | "now";
}

/** The setup of a paid server, step by step. */
export function setupSteps(setup: PurchaseSetupState): SetupStep[] {
	// Paid a moment ago, its setup may still say "waiting": that is step one.
	const at = Math.max(SETUP_ORDER.indexOf(setup), 0);
	const stateOf = (index: number): SetupStep["state"] => {
		if (index < at || setup === "ready") {
			return "done";
		}
		return index === at ? "now" : "next";
	};
	return SETUP_ORDER.map((id, index) => ({
		id,
		label: PURCHASE_SETUP_LABELS[id],
		state: stateOf(index),
	}));
}
