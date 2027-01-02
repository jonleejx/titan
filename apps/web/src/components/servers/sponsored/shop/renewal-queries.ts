"use client";

import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";
import {
	queryOptions,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";

import { api, errorMessage } from "@/lib/api-client";
import { toast } from "@/lib/toast";

import { sponsoredApi } from "../panel-queries";

/** `null` for a server that staff made: nobody bought it on the order page. */
interface PurchaseOfServer {
	purchase: ServerPurchase | null;
}

/** What the owner pays for this server; only its owner may read it. */
export const serverPurchaseQuery = (serverId: string) =>
	queryOptions({
		queryFn: () =>
			api.get<PurchaseOfServer>(sponsoredApi(serverId, "/purchase")),
		queryKey: ["servers", "sponsored", "renewal", serverId],
	});

/** Stops paying each month, or takes that back. */
export function useSetRenewal(serverId: string, purchaseId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (renews: boolean) =>
			api.post<ServerPurchase>(
				`/api/servers/sponsored/purchases/${purchaseId}/renewal`,
				{ renews }
			),
		onError: (error) =>
			toast.error(errorMessage(error, "Could not change the renewal")),
		// The list of bought servers and the page of this one show it too. After
		// an error somebody else may have changed it: show what is saved now.
		// Not waited for: the state of the machine is among them, and it is slow.
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: ["servers", "sponsored"] });
		},
		onSuccess: (purchase) => {
			queryClient.setQueryData(serverPurchaseQuery(serverId).queryKey, {
				purchase,
			});
			toast.success(
				purchase.cancelAtPeriodEnd
					? "The server does not renew any more"
					: "The server renews again each month"
			);
		},
	});
}
