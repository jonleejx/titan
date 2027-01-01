"use client";

// The pets a player sends into a stadium (#3613): one to guard it, up to three
// to fight for it, in the order they were picked.
import {
	STADIUM,
	stadiumStats,
	stadiumStrengthPct,
} from "@hype/contracts/pets/stadiums";
import { Button } from "@hype/ui/components/button";
import { Skeleton } from "@hype/ui/components/skeleton";
import { PawPrintIcon } from "lucide-react";
import { useState } from "react";

import { ItemPickerDialog } from "@/components/items/picker/item-picker";
import { QueryError } from "@/components/site/query-state";
import { serverDate } from "@/lib/server-date";

import { useEveryOwnPet } from "../pet-api";
import {
	NoPetYet,
	type PetChoice,
	petChoices,
	pickedLine,
	togglePick,
} from "../pet-choice";
import { PetStatBars, PetStatLegend } from "../pet-stat-bars";
import { cannotFight } from "./stadium-words";

const factsOf = ({ own }: PetChoice): string =>
	[
		own.name,
		`${Math.round(own.food)}% food`,
		own.food < 100 ? `fights at ${stadiumStrengthPct(own.food)}%` : "",
	]
		.filter(Boolean)
		.join(", ");

const STRONGEST_GUARD = "the strongest guard";

export function StadiumTeam({
	busy,
	fight,
	guards = [],
	onSend,
}: {
	busy: boolean;
	/** They fight for it; else one pet goes in. */
	fight: boolean;
	/** The Strength of each pet they fight, with the food it has. */
	guards?: readonly number[];
	onSend: (petIds: string[], onDone: () => void) => void;
}) {
	const [ids, setIds] = useState<string[]>([]);
	const [picking, setPicking] = useState(false);
	const pets = useEveryOwnPet();
	if (!pets.data) {
		return pets.error ? (
			<QueryError
				error={pets.error}
				onRetry={() => pets.refetch()}
				title="Couldn't load your pets"
			/>
		) : (
			<Skeleton className="h-24 w-full" />
		);
	}
	const now = serverDate();
	const choices = petChoices(pets.data).map((choice) => ({
		...choice,
		blocked: cannotFight(choice.own, now),
	}));
	if (choices.length === 0) {
		return <NoPetYet />;
	}
	const most = fight ? STADIUM.challengePets : 1;
	// A pet that is gone, or that can't take part any more, is out of the team.
	const team = ids.flatMap(
		(id) => choices.find((one) => one.id === id && !one.blocked) ?? []
	);
	return (
		<div className="space-y-3">
			{team.length > 0 ? (
				<ol
					aria-label={fight ? "They fight in this order" : "Your pet"}
					className="space-y-3 text-sm"
				>
					{team.map((choice) => (
						<li key={choice.id}>
							<span className="font-semibold">{choice.own.speciesName}</span>{" "}
							<span className="text-muted-foreground">{factsOf(choice)}</span>
							{/* With the food it has, as the Strength of a guard is counted. */}
							<PetStatBars
								against={{
									pets: guards.map((strength) => ({ strength })),
									who: STRONGEST_GUARD,
								}}
								className="mt-1 max-w-64"
								compact
								stats={stadiumStats(choice.own.stats, choice.own.food)}
							/>
						</li>
					))}
				</ol>
			) : null}
			{team.length > 0 && guards.length > 0 ? (
				<PetStatLegend who={STRONGEST_GUARD} />
			) : null}
			<div className="flex flex-wrap gap-2">
				<Button
					className="max-sm:w-full"
					onClick={() => setPicking(true)}
					variant="outline"
				>
					<PawPrintIcon />
					{fight ? `Pick up to ${most} pets` : "Pick a pet"}
				</Button>
				<Button
					busy={busy}
					className="max-sm:w-full"
					disabled={team.length === 0}
					onClick={() =>
						onSend(
							team.map(({ id }) => id),
							() => setIds([])
						)
					}
				>
					{fight ? "Challenge" : "Put it in"}
				</Button>
			</div>
			<ItemPickerDialog
				defaultSort="given"
				footer={pickedLine(team.length, most, pets.note)}
				items={choices}
				loading={false}
				meta={factsOf}
				onOpenChange={setPicking}
				onToggle={({ id }) => setIds(togglePick(team, id, most))}
				open={picking}
				picked={team.map(({ id }) => id)}
				title={fight ? "Pick the pets that fight" : "Pick the pet that guards"}
			/>
		</div>
	);
}
