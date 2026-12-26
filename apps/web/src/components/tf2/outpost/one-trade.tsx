"use client";

import { BackButton } from "@/components/site/back-link";
import { QueryError } from "@/components/site/query-state";
import { SkeletonOf } from "@/components/site/skullet";

import type { GoTo } from "./outpost-address";
import { SAMPLE_TRADE } from "./outpost-sample";
import { TradeRow } from "./trade-row";
import type { Bookmarks } from "./use-bookmarks";
import { useTrade } from "./use-trades";

/** One trade on its own, with its comments open: what a shared link shows. */
export function OneTrade({
	bookmarks,
	goTo,
	id,
	meId,
}: {
	bookmarks: Bookmarks;
	goTo: GoTo;
	id: string;
	meId: string | null;
}) {
	const trade = useTrade(id);
	return (
		<div className="space-y-4">
			<BackButton onClick={() => goTo({ show: "open", trade: "" })}>
				All trades
			</BackButton>
			<SkeletonOf
				data={trade.data}
				error={
					trade.error ? (
						<QueryError
							className="rounded-xl bg-card"
							error={trade.error}
							onRetry={() => trade.refetch()}
							title="Couldn't load this trade"
						/>
					) : undefined
				}
				label="Loading the trade"
				sample={SAMPLE_TRADE}
			>
				{(listing) => (
					<TradeRow
						bookmarks={bookmarks}
						key={listing.id}
						listing={listing}
						meId={meId}
						talking
					/>
				)}
			</SkeletonOf>
		</div>
	);
}
