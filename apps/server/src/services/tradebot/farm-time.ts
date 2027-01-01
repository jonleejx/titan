// The farm time side of a bot order (#1754): add it once when the items have
// arrived, take it back when Steam reverses the trade. Both run inside the
// caller's transaction, next to the payment row that is unique per offer.
import { botFarmTimeText } from "@hype/contracts/bot-farm-time";

import type { ClientSession } from "../commerce/types";
import { notify } from "../commerce/users";
import { addPerkTime, lockPerks, takePerkTime } from "../game/farm/perk-time";
import { TradebotError } from "./errors";
import { type TakenBack, tellStaffOwed } from "./exchange-credit";
import { itemsRequired, itemsText, orderTerms, payoutText } from "./products";
import type { OrderLean, PaymentLean } from "./records";

/** Add the order's fixed farm time to the player's own time left. */
export async function giveFarmTime(
	order: OrderLean,
	session: ClientSession
): Promise<void> {
	const terms = orderTerms(order);
	const { payout, perk } = terms;
	if (!(perk && Number.isSafeInteger(payout) && payout > 0)) {
		throw new TradebotError(422, "INVALID_PAYOUT", "This order pays nothing");
	}
	const row = await lockPerks(order, session);
	await addPerkTime(order, row, perk, payout, session);
	const given = itemsText(terms.give, itemsRequired(terms));
	await notify(
		{
			message: `The bot received your ${given}. You got ${payoutText(terms)}. Type !farmshop on the Idle server to use it.`,
			payload: { href: "/bank", orderId: String(order._id) },
			recipientId: order.userId,
			title: "Trade complete",
			type: "tradebot.fulfilled",
		},
		session
	);
}

/** Take the farm time back, down to 0. What was used is owed, and staff are told. */
export async function takeBackFarmTime(
	payment: PaymentLean,
	session: ClientSession
): Promise<TakenBack> {
	const payout = Math.max(0, payment.payout ?? 0);
	const taken = await takePerkTime(
		payment,
		payment.perk ?? "all",
		payout,
		session
	);
	const owed = payout - taken;
	if (owed > 0) {
		await tellStaffOwed(
			payment,
			owed,
			`${botFarmTimeText(owed)} of farm time`,
			session
		);
	}
	return { owed, taken };
}
