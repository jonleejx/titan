"use client";

import {
	isPurchaseMoving,
	type StaffPurchaseFilter,
	type StaffServerPurchases,
} from "@hype/contracts/sponsored-server-shop";
import {
	keepPreviousData,
	queryOptions,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";

import { api, errorMessage } from "@/lib/api-client";
import { livePoll } from "@/lib/query-policy";
import { toast } from "@/lib/toast";

const PATH = "/api/servers/admin/sponsored-purchases";
const KEY = ["servers", "admin", "sponsored-purchases"] as const;
/** While one of them is being paid or set up. */
const BUSY_POLL_MS = 10_000;

export const boughtServersQuery = (filter: StaffPurchaseFilter, page: number) =>
	queryOptions({
		placeholderData: keepPreviousData,
		queryFn: () => api.get<StaffServerPurchases>(PATH, { filter, page }),
		queryKey: [...KEY, filter, page],
		refetchInterval: livePoll<StaffServerPurchases>((data) =>
			data?.items.some(isPurchaseMoving) ? BUSY_POLL_MS : false
		),
	});

/** Starts a stopped setup again from its first step. */
export function useRetrySetup() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => api.post<{ ok: true }>(`${PATH}/${id}/retry`),
		onError: (error) =>
			toast.error(errorMessage(error, "Could not start the setup again")),
		// Also after an error: it may have moved on since this list was read.
		onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
		onSuccess: () => {
			toast.success("The setup starts again in a moment");
		},
	});
}
