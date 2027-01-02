"use client";

import { specialEggOf } from "@hype/contracts/pets/special-eggs";
import { Skeleton } from "@hype/ui/components/skeleton";

import { QueryError } from "@/components/site/query-state";

import { HowItHatches } from "./incubator/how-it-hatches";
import { usePetOdds } from "./pet-api";
import { PetOdds } from "./pet-odds";

/**
 * What an egg can give, read from the API: before it is bought or hatched.
 * `fn` is the function of its item, which says what kind of egg it is.
 * A special egg (#5430) also says what it asks before it hatches.
 */
export function EggOdds({
	enabled = true,
	fn,
}: {
	enabled?: boolean;
	fn: string | null | undefined;
}) {
	const odds = usePetOdds(enabled, fn);
	const special = specialEggOf(fn);
	if (odds.data) {
		return (
			<div className="space-y-3">
				{special ? <HowItHatches egg={special} /> : null}
				<PetOdds odds={odds.data} />
			</div>
		);
	}
	return odds.error ? (
		<QueryError
			error={odds.error}
			onRetry={() => odds.refetch()}
			title="Couldn't load the odds"
		/>
	) : (
		<Skeleton className="h-72 w-full" />
	);
}
