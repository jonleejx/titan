"use client";

import type { MissionTimeMission } from "@hype/contracts/mission-times";
import { CheckIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { Suspense } from "react";

import { qualityTextColor } from "@/lib/name-color";

import { Stars } from "./mission-team";
import { useMyStarChests } from "./use-my-stars";

/** Every rarity of a chest has this one picture. */
const CHEST_IMAGE = "images/items/miscellaneous/chest.png";

/* It brings the item preview with it, so it comes after the first load. */
const Picture = dynamic(() =>
	import("@/components/items/item-picture").then((m) => m.ItemPicture)
);

function ChestPicture({ chest }: { chest: string }) {
	return (
		<span aria-hidden="true" className="size-11 shrink-0">
			<Suspense>
				<Picture
					alt=""
					className="size-11"
					item={{
						image: CHEST_IMAGE,
						itemId: null,
						name: `${chest} Chest`,
						quality: chest,
					}}
					preview={false}
					size={44}
				/>
			</Suspense>
		</span>
	);
}

/** The chest of each star count, with the ones the viewer has or still misses. */
export function MissionStarRewards({
	chests,
	mission,
}: {
	chests: readonly { chest: string; stars: number }[];
	mission: MissionTimeMission;
}) {
	const paid = useMyStarChests(mission.id);
	return (
		<ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
			{chests.map(({ chest, stars }) => (
				<li
					className="flex min-w-0 flex-col gap-2 rounded-lg bg-card px-3 py-2.5 text-sm lg:flex-row lg:items-center lg:gap-3"
					key={stars}
				>
					<ChestPicture chest={chest} />
					<span className="flex min-w-0 flex-col gap-1">
						<span className="text-muted-foreground">
							First <Stars stars={stars} />
						</span>
						<b style={{ color: qualityTextColor(chest) }}>{chest} Chest</b>
						{paid === null ? null : (
							<span className="flex items-center gap-1 text-muted-foreground text-xs">
								{paid.includes(stars) ? (
									<>
										<CheckIcon aria-hidden className="size-3.5 text-success" />
										You have it
									</>
								) : (
									"Still to get"
								)}
							</span>
						)}
					</span>
				</li>
			))}
		</ul>
	);
}
