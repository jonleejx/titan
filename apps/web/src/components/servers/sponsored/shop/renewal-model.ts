// What the owner's panel says about the payment of a bought server
// (titantf/titan#672). Pure; shown by ./renewal-panel.tsx.
import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";

type Payment = Pick<ServerPurchase, "cancelAtPeriodEnd" | "payment">;

/** A payment that can be stopped, or taken up again. */
export const canChangeRenewal = ({ payment }: Payment): boolean =>
	payment === "paid" || payment === "overdue";

/** What happens when the paid time is over. */
export function renewalText({ cancelAtPeriodEnd, payment }: Payment): string {
	switch (payment) {
		case "ended":
			return "This server is not paid any more.";
		case "opening":
		case "unpaid":
			return "The first payment did not arrive yet.";
		case "overdue":
			return cancelAtPeriodEnd
				? "It does not renew any more."
				: "The server runs again when the payment goes through.";
		default:
			return cancelAtPeriodEnd
				? "Ends with the paid time. You pay nothing more."
				: "Renews by itself each month.";
	}
}

/** What stopping does, before it happens. */
export const stopText = ({ payment }: Payment): string =>
	payment === "overdue"
		? "The server is stopped already, because a payment did not go through. It will not renew any more."
		: "The server runs until the paid time is over. Then it is switched off. You can resume the renewal until then.";
