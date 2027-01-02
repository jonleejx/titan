"use client";

// The requests of the incubator (#5430). The key is below the player's pets:
// anything that changes the inventory reads the eggs again.
import type { HatchPetResponse } from "@hype/contracts/pets/api";
import type {
	PetIncubatorResponse,
	StartEggRequest,
	StartEggResponse,
	TakeEggBackResponse,
} from "@hype/contracts/pets/incubator-api";
import { useQuery } from "@tanstack/react-query";

import { withAdultCheck } from "@/components/age/adult-check";
import { useInvalidateInventory } from "@/components/inventory/hooks";
import { api } from "@/lib/api-client";
import { seenAt } from "@/lib/page-answer";
import { livePoll } from "@/lib/query-policy";
import { toast } from "@/lib/toast";

import { PETS_KEY, usePetWrite } from "../pet-api";

const PATH = "/api/pets/incubator";

/** How often a contract that runs is read again while the page is open. */
const PROGRESS_MS = 30_000;

export const useIncubator = (initial: PetIncubatorResponse | undefined) =>
	useQuery({
		initialData: initial,
		initialDataUpdatedAt: initial && seenAt(initial),
		queryFn: () => api.get<PetIncubatorResponse>(PATH),
		queryKey: [...PETS_KEY, "incubator"],
		refetchInterval: livePoll((data) =>
			data?.contract?.ready === false ? PROGRESS_MS : false
		),
	});

export function useStartEgg(onStarted: () => void) {
	const refresh = useInvalidateInventory();
	return usePetWrite<StartEggRequest, StartEggResponse>(
		"startEgg",
		(body, options) =>
			withAdultCheck(
				() => api.post<StartEggResponse>(PATH, body, options),
				"arcade"
			),
		({ egg }) => {
			toast.success(
				egg.contract
					? `${egg.contract.name} has started`
					: "Your egg is in the incubator"
			);
			onStarted();
			refresh();
		}
	);
}

export function useHatchStartedEgg(
	onHatched?: (answer: HatchPetResponse) => void
) {
	const refresh = useInvalidateInventory();
	return usePetWrite<{ id: string }, HatchPetResponse>(
		"hatchStarted",
		({ id }, options) =>
			withAdultCheck(
				() => api.post<HatchPetResponse>(`${PATH}/${id}/hatch`, {}, options),
				"arcade"
			),
		(answer) => {
			onHatched?.(answer);
			refresh();
		}
	);
}

/** Busy until the page shows the egg with the others again. */
export function useTakeEggBack() {
	const refresh = useInvalidateInventory();
	return usePetWrite<{ id: string }, TakeEggBackResponse>(
		"takeEggBack",
		({ id }, options) =>
			api.post<TakeEggBackResponse>(`${PATH}/${id}/take-back`, {}, options),
		() => {
			toast.success("Your egg is back in your inventory");
			return refresh();
		}
	);
}
