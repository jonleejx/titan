import type { BotProduct } from "@hype/contracts/bot-exchange";
import type { BotFarmPerk } from "@hype/contracts/bot-farm-time";

import { CurrencyIcon } from "@/components/core/currency-icon";
import { formatCreditsFull, formatNumberFull } from "@/lib/format";

import { productLabel } from "./view";

/**
 * `productLabel` to look at: gems and credits as their icon and number, Titan+
 * and farm time in words. A trade always shows the exact number, never "90K", so this does
 * not use CurrencyAmount.
 */
export function ProductAmount({
	months,
	payout,
	perk,
	product,
}: {
	months: number;
	payout: number;
	/** Farm time only: which perk it is for. */
	perk?: BotFarmPerk | null;
	product: BotProduct;
}) {
	const words = productLabel(product, payout, months, perk);
	if (product === "plus" || product === "farm") {
		return words;
	}
	return (
		<span
			className="inline-flex items-center gap-[0.3em] whitespace-nowrap align-baseline tabular-nums before:-me-[0.3em] before:w-0 before:whitespace-pre before:content-['_']"
			title={words}
		>
			<CurrencyIcon className="size-[1em] scale-110" currency={product} />
			<span aria-hidden="true">
				{product === "gems"
					? formatNumberFull(payout)
					: formatCreditsFull(payout)}
			</span>
			<span className="sr-only">{words}</span>
		</span>
	);
}
