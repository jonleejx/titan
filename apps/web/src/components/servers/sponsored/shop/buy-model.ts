// What the buy form offers for what was picked so far (titantf/titan#672).
// Pure, unit-tested; shown by ./buy-form.tsx.
import {
	type ServerShop,
	type ShopSize,
	shopPlaceName,
	shopPrice,
} from "@hype/contracts/sponsored-server-shop";
import type { PickOption } from "@hype/ui/components/option-select";

import { usd } from "@/components/support/format";

const MB_PER_GB = 1024;

export interface SizeChoice {
	/** Each month; the lowest of all places while none is picked. */
	cents: number;
	size: ShopSize;
}

/** "4 GB memory, 2 processor cores" */
export function sizeText({
	memoryMb,
	vcpu,
}: Pick<ShopSize, "memoryMb" | "vcpu">): string {
	const gb = Math.round((memoryMb / MB_PER_GB) * 10) / 10;
	return `${gb} GB memory, ${vcpu} processor ${vcpu === 1 ? "core" : "cores"}`;
}

const lowest = (cents: readonly number[]): number | null =>
	cents.length > 0 ? Math.min(...cents) : null;

/** The sizes sold in a place, or anywhere while none is picked (`""`). */
export function sizeChoices(
	{ prices, sizes }: Pick<ServerShop, "prices" | "sizes">,
	placeId: string
): SizeChoice[] {
	return sizes.flatMap((size) => {
		const cents = placeId
			? shopPrice(prices, size.id, placeId)
			: lowest(
					prices
						.filter((price) => price.sizeId === size.id)
						.map((price) => price.monthlyCents)
				);
		return cents === null ? [] : [{ cents, size }];
	});
}

/** The picked size; the first one when that is not sold in this place. */
export const pickedSize = (
	choices: readonly SizeChoice[],
	sizeId: string
): SizeChoice | undefined =>
	choices.find((choice) => choice.size.id === sizeId) ?? choices[0];

/** Every place something is sold in, with its lowest price. */
export function placeOptions({
	places,
	prices,
}: Pick<ServerShop, "places" | "prices">): PickOption[] {
	return places.flatMap((place) => {
		const from = lowest(
			prices
				.filter((price) => price.placeId === place.id)
				.map((price) => price.monthlyCents)
		);
		return from === null
			? []
			: [
					{
						label: shopPlaceName(place),
						note: `From ${usd(from)} a month`,
						value: place.id,
					},
				];
	});
}
