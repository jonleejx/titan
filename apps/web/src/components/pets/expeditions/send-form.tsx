"use client";

// Where, how long and who (#3612). The chance and all a trip can bring stand
// over the button, so it asks nothing again.
import type { OwnPet, PetsResponse } from "@hype/contracts/pets/api";
import {
	EXPEDITION_HOURS,
	EXPEDITION_MAX_PETS,
	type ExpeditionHours,
	type ExpeditionPlaceKey,
	expeditionPlace,
} from "@hype/contracts/pets/expeditions";
import { PET_MOOD_NAMES } from "@hype/contracts/pets/words";
import { Button } from "@hype/ui/components/button";
import { Skeleton } from "@hype/ui/components/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@hype/ui/components/toggle-group";
import { MapIcon } from "lucide-react";
import { useState } from "react";

import { useInvalidateInventory } from "@/components/inventory/hooks";
import { ItemPickerDialog } from "@/components/items/picker/item-picker";
import { QueryError } from "@/components/site/query-state";

import { useOwnPets } from "../pet-api";
import { NoPetYet, type PetChoice, petChoices } from "../pet-choice";
import { hoursText, staysHome, tripPlan } from "./expedition-words";
import { useSendPets } from "./expeditions-api";
import { MapPicker } from "./map-picker";
import { TeamSlots } from "./team-slots";
import { TripOutlook } from "./trip-outlook";

const factsOf = ({ own }: PetChoice): string =>
	[own.name, `Level ${own.level}`, PET_MOOD_NAMES[own.mood]]
		.filter(Boolean)
		.join(", ");

function HoursPicker({
	hours,
	onPick,
}: {
	hours: ExpeditionHours;
	onPick: (hours: ExpeditionHours) => void;
}) {
	return (
		<div className="space-y-2">
			<p className="font-semibold">How long</p>
			<ToggleGroup
				aria-label="How long they are away"
				className="w-full"
				onValueChange={(value) => {
					const [picked] = value as string[];
					const next = EXPEDITION_HOURS.find((one) => String(one) === picked);
					if (next) {
						onPick(next);
					}
				}}
				spacing={1}
				value={[String(hours)]}
			>
				{EXPEDITION_HOURS.map((one) => (
					<ToggleGroupItem
						aria-label={hoursText(one)}
						className="h-10 flex-1 bg-tint font-semibold tabular-nums hover:bg-tint-strong aria-pressed:bg-brand aria-pressed:text-brand-foreground"
						key={one}
						value={String(one)}
					>
						{one} h
					</ToggleGroupItem>
				))}
			</ToggleGroup>
		</div>
	);
}

/** The team in the order it was picked; a pet that left the bag is not in it. */
const teamOf = (
	choices: readonly PetChoice[],
	ids: readonly string[]
): OwnPet[] =>
	ids.flatMap((id) => choices.find((one) => one.id === id)?.own ?? []);

function Form({ petId, pets }: { petId: string | null; pets: PetsResponse }) {
	const [placeKey, setPlaceKey] = useState<ExpeditionPlaceKey>("ctf_2fort");
	const [hours, setHours] = useState<ExpeditionHours>(1);
	const now = new Date();
	const choices = petChoices(pets).map((choice) => ({
		...choice,
		blocked: staysHome(choice.own, now),
	}));
	const [ids, setIds] = useState<string[]>(() =>
		choices.some(({ blocked, id }) => id === petId && !blocked) && petId
			? [petId]
			: []
	);
	const [picking, setPicking] = useState(false);
	const send = useSendPets(() => setIds([]));
	const refresh = useInvalidateInventory();
	const place = expeditionPlace(placeKey);
	const team = teamOf(choices, ids);
	const plan = tripPlan(place, hours, team);
	const hungry = team.some(({ food }) => food < plan.need);
	const toggle = (id: string) =>
		setIds((before) => {
			if (before.includes(id)) {
				return before.filter((one) => one !== id);
			}
			return before.length < EXPEDITION_MAX_PETS ? [...before, id] : before;
		});
	return (
		<section className="space-y-5 rounded-3xl bg-card p-3 sm:p-6">
			<h2 className="font-semibold text-xl">Send your pets out</h2>
			<MapPicker onPick={setPlaceKey} picked={placeKey} />
			<HoursPicker hours={hours} onPick={setHours} />
			<TeamSlots
				foods={pets.foods}
				need={plan.need}
				onPick={() => setPicking(true)}
				place={place}
				team={team}
			/>
			<TripOutlook place={place} plan={plan} />
			<div className="space-y-2">
				<Button
					busy={send.isPending}
					className="max-sm:w-full"
					disabled={team.length === 0 || hungry}
					onClick={() =>
						send.mutate(
							{ hours, petIds: team.map(({ id }) => id), place: placeKey },
							{ onError: refresh }
						)
					}
				>
					<MapIcon />
					Send to {place.name} for {hoursText(hours)}
				</Button>
				<p className="text-muted-foreground text-xs">
					While they are away you can't wear, trade, sell, breed or release
					them. No pet is ever lost.
				</p>
			</div>
			<ItemPickerDialog
				defaultSort="given"
				footer={`${team.length} of ${EXPEDITION_MAX_PETS} picked`}
				items={choices}
				loading={false}
				meta={factsOf}
				onOpenChange={setPicking}
				onToggle={({ id }) => toggle(id)}
				open={picking}
				picked={team.map(({ id }) => id)}
				title="Pick up to three pets"
			/>
		</section>
	);
}

export function SendForm({ petId }: { petId: string | null }) {
	const pets = useOwnPets();
	if (!pets.data) {
		return pets.error ? (
			<QueryError
				error={pets.error}
				onRetry={() => pets.refetch()}
				title="Couldn't load your pets"
			/>
		) : (
			<Skeleton className="h-96 w-full" />
		);
	}
	return pets.data.pets.length > 0 || pets.data.worn ? (
		<Form petId={petId} pets={pets.data} />
	) : (
		<NoPetYet />
	);
}
