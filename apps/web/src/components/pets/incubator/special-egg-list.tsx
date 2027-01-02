"use client";

import type { PetIncubatorResponse } from "@hype/contracts/pets/incubator-api";
import {
	SPECIAL_EGG_KEYS,
	SPECIAL_EGGS,
	type SpecialEggKey,
	specialEggFunction,
	specialEggImage,
} from "@hype/contracts/pets/special-eggs";
import { Button } from "@hype/ui/components/button";
import { cn } from "@hype/ui/lib/utils";
import { useState } from "react";

import { Num } from "@/components/core/num";
import { ItemPicture } from "@/components/items/item-picture";
import { qualityTextColor } from "@/lib/name-color";

import { hoursWords } from "./egg-words";
import { StartEggDialog } from "./start-egg-dialog";

/** "12 hours in the incubator", or what its contract asks. */
function asksOf(key: SpecialEggKey): string {
	const egg = SPECIAL_EGGS[key];
	return egg.kind === "incubator"
		? `${hoursWords(egg.hours)} in the incubator`
		: egg.contract.tasks.map(({ description }) => description).join(", ");
}

function EggRow({
	count,
	eggId,
	egg,
	taken,
}: {
	count: number;
	egg: SpecialEggKey;
	/** The copy to start next; null when the player has none. */
	eggId: string | null;
	taken: boolean;
}) {
	const [open, setOpen] = useState(false);
	const { name, rarity } = SPECIAL_EGGS[egg];
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
			<ItemPicture
				alt=""
				className={cn(
					"size-12 shrink-0 object-contain",
					!eggId && "opacity-50"
				)}
				item={{ image: specialEggImage(egg), name }}
				preview={false}
				size={96}
			/>
			<div className="min-w-0 flex-1">
				<p
					className="font-medium text-sm"
					style={{ color: qualityTextColor(rarity) }}
				>
					{name}
				</p>
				<p className="text-muted-foreground text-xs">
					{asksOf(egg)}
					{count > 0 ? (
						<>
							{" · "}
							<Num value={count} /> owned
						</>
					) : null}
				</p>
			</div>
			<Button
				className="max-sm:w-full"
				onClick={() => setOpen(true)}
				size="sm"
				variant={eggId ? "secondary" : "ghost"}
			>
				{eggId ? "See odds and start" : "See pets and odds"}
			</Button>
			<StartEggDialog
				egg={{ function: specialEggFunction(egg), name }}
				eggId={eggId}
				onOpenChange={setOpen}
				open={open}
				taken={taken}
			/>
		</li>
	);
}

/** Every special egg (#5430), the ones the player has first. */
export function SpecialEggList({ eggs }: { eggs: PetIncubatorResponse }) {
	const rows = SPECIAL_EGG_KEYS.map((egg) => {
		const held = eggs.waiting.find((one) => one.egg === egg);
		return {
			count: held?.count ?? 0,
			egg,
			eggId: held?.id ?? null,
			taken: eggs[SPECIAL_EGGS[egg].kind] !== null,
		};
	});
	return (
		<section aria-labelledby="special-eggs" className="space-y-2">
			<h2 className="font-semibold text-lg" id="special-eggs">
				Special eggs
			</h2>
			<p className="text-muted-foreground text-sm">
				You find them while you play on our servers, at the same moments as
				other pet eggs but less often. You can trade them until you start them.
			</p>
			<ul className="divide-y rounded-xl bg-card">
				{[
					...rows.filter(({ eggId }) => eggId),
					...rows.filter(({ eggId }) => !eggId),
				].map((row) => (
					<EggRow key={row.egg} {...row} />
				))}
			</ul>
		</section>
	);
}
