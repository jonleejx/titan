"use client";

import type { HuntCardView, HuntDrops } from "@hype/contracts/hunt";
import { secondsText } from "@hype/contracts/hunt-limits";
import { HandIcon } from "lucide-react";

import { ViewerDate } from "@/components/core/viewer-date";
import { PlayerCell } from "@/components/stats/player-cell";
import { useNow } from "@/hooks/use-now";

import { countdown } from "./hunt-words";

/** A card that lies where its holder died (#6859): how long still, and whose it was. */
export function GroundCard({
	ground: { by, until },
}: {
	ground: NonNullable<HuntCardView["ground"]>;
}) {
	const left = countdown(until, useNow());
	return (
		<>
			<div>
				<p className="font-semibold text-sm">On the ground</p>
				<p
					className="text-muted-foreground tabular-nums"
					suppressHydrationWarning
				>
					{left ? `${left} left to pick it up` : "Going back into play"}
				</p>
			</div>
			{by ? (
				<div>
					<p className="text-muted-foreground">Dropped by</p>
					<div className="mt-1.5 text-sm">
						<PlayerCell player={by} showLevel={false} />
					</div>
				</div>
			) : null}
		</>
	);
}

/** Before cards drop for the first time: from when, and what that means. */
export function DropsNotice({
	drops,
	over,
}: {
	drops: HuntDrops | null;
	/** This hunt is won: nothing drops in it any more. */
	over: boolean;
}) {
	if (over || !drops || drops.on) {
		return null;
	}
	return (
		<section
			aria-labelledby="hunt-drops"
			className="flex items-start gap-3 rounded-2xl bg-tint p-4 text-sm sm:p-5"
		>
			<HandIcon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
			<div className="min-w-0 space-y-1">
				<h2 className="font-semibold text-base" id="hunt-drops">
					New: cards drop when you die
				</h2>
				<p className="max-w-prose text-pretty">
					From <ViewerDate at={drops.from} format="time" />, the cards you hold
					fall to the ground when you die on a Titan server. Any player can pick
					them up for {secondsText(drops.seconds)}, you too. Then they go back
					into play.
				</p>
			</div>
		</section>
	);
}
