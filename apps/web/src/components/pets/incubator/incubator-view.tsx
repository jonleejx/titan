"use client";

import type { OwnPet } from "@hype/contracts/pets/api";
import type { PetIncubatorResponse } from "@hype/contracts/pets/incubator-api";
import { Skeleton } from "@hype/ui/components/skeleton";
import { useState } from "react";

import { useIsMinor } from "@/components/age/use-minor";
import { QueryError } from "@/components/site/query-state";

import { BredPet } from "../breeding/bred-pet";
import { BredPlace, EmptyPlace, StartedPlace } from "./egg-places";
import { useIncubator } from "./incubator-api";
import { SpecialEggList } from "./special-egg-list";

interface Hatched {
	/** Undefined for a bred egg, which looks like the one of the shop. */
	eggImage?: string;
	pet: OwnPet;
}

/** Someone under 18 hatches nothing, but can take a started egg back. */
function MinorEggs({
	common,
	eggs,
}: {
	common: { now: string; onReady: () => void };
	eggs: PetIncubatorResponse;
}) {
	return (
		<div className="space-y-6">
			<p className="text-muted-foreground text-sm">
				You must be 18 or older to hatch eggs.
			</p>
			<div className="grid gap-4 empty:hidden lg:grid-cols-3">
				{eggs.incubator ? (
					<StartedPlace
						{...common}
						egg={eggs.incubator}
						title="Incubator egg"
					/>
				) : null}
				{eggs.contract ? (
					<StartedPlace {...common} egg={eggs.contract} title="Contract egg" />
				) : null}
			</div>
		</div>
	);
}

/**
 * The incubator (#5430): the eggs that take their time, each in its place, and
 * the special eggs there are. A pet that hatches takes the whole page.
 */
export function IncubatorView({
	initial,
}: {
	initial: PetIncubatorResponse | undefined;
}) {
	const minor = useIsMinor();
	const incubator = useIncubator(initial);
	const [hatched, setHatched] = useState<Hatched | null>(null);
	if (hatched) {
		return (
			<BredPet
				eggImage={hatched.eggImage}
				onDone={() => setHatched(null)}
				own={hatched.pet}
			/>
		);
	}
	const eggs = incubator.data;
	if (!eggs) {
		return incubator.error ? (
			<QueryError
				error={incubator.error}
				onRetry={() => incubator.refetch()}
				title="Couldn't load your eggs"
			/>
		) : (
			<Skeleton className="h-96 w-full" />
		);
	}
	const common = { now: eggs.now, onReady: () => incubator.refetch() };
	if (minor) {
		return <MinorEggs common={common} eggs={eggs} />;
	}
	return (
		<div className="space-y-6">
			<div className="grid gap-4 lg:grid-cols-3">
				{eggs.incubator ? (
					<StartedPlace
						{...common}
						egg={eggs.incubator}
						key={eggs.incubator.id}
						onHatched={setHatched}
						title="Incubator egg"
					/>
				) : (
					<EmptyPlace
						text="An incubator egg hatches after a while, also while you are away."
						title="Incubator egg"
					/>
				)}
				{eggs.contract ? (
					<StartedPlace
						{...common}
						egg={eggs.contract}
						key={eggs.contract.id}
						onHatched={setHatched}
						title="Contract egg"
					/>
				) : (
					<EmptyPlace
						text="A contract egg hatches when you finish its contract on our servers."
						title="Contract egg"
					/>
				)}
				<BredPlace
					{...common}
					egg={eggs.bred}
					key={eggs.bred?.id ?? "none"}
					onHatched={(pet) => setHatched({ pet })}
				/>
			</div>
			<SpecialEggList eggs={eggs} />
		</div>
	);
}
